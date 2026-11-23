"""Role review against SRS §4.3: each role reaches the screens its menu shows, and nothing more."""
from datetime import date

from tests.helpers import money


def test_grants_follow_the_srs_matrix(api):
    # Kitchen manager views suppliers (purchasing and suppliers: V C request); accountant views employees (V)
    assert api("kmgr").get("/suppliers").status_code == 200
    assert api("acct").get("/employees").status_code == 200
    # Still no stock view for cooks, and no supplier view for cooks
    assert api("cook").get("/inventory/balances").status_code == 403
    assert api("cook").get("/suppliers").status_code == 403


def test_cook_records_wastage_without_seeing_stock(api):
    cook, invoff = api("cook"), api("invoff")
    units = {u["code"]: u["id"] for u in cook.get("/inventory/units").json()}
    locs = {x["name"]: x["id"] for x in cook.get("/inventory/locations").json()}
    items = {i["code"]: i for i in cook.get("/inventory/items").json()}
    assert "default_location_id" in items["ING-001"] and "unit_cost" not in items["ING-001"]  # master data only
    # An inventory officer's adjustment is invisible to the cook
    other = invoff.post("/inventory/documents", {"doc_type": "Adjustment", "location_id": locs["Dry store"], "reason": "Recount",
                                                 "lines": [{"ingredient_id": items["ING-001"]["id"], "quantity": "1", "uom_id": units["kg"]}]}).json()
    op = invoff.post("/inventory/documents", {"doc_type": "Opening", "location_id": locs["Dry store"],
                                              "lines": [{"ingredient_id": items["ING-001"]["id"], "quantity": "10", "uom_id": units["kg"], "unit_cost": "1.40"}]}).json()
    assert invoff.post(f"/inventory/documents/{op['id']}/post").json()["status"] == "Posted"
    # Wastage: create and post
    d = cook.post("/inventory/documents", {"doc_type": "Wastage", "location_id": locs["Dry store"], "reason": "Dropped tray",
                                           "lines": [{"ingredient_id": items["ING-001"]["id"], "quantity": "0.5", "uom_id": units["kg"]}]})
    assert d.status_code == 201, d.json()
    posted = cook.post(f"/inventory/documents/{d.json()['id']}/post").json()
    assert posted["status"] in ("Posted", "PendingApproval")
    mine = cook.get("/inventory/documents").json()
    assert [x["id"] for x in mine] == [d.json()["id"]]
    assert cook.get(f"/inventory/documents/{other['id']}").status_code == 404
    assert cook.post(f"/inventory/documents/{other['id']}/post").status_code == 404
    # Other document types still need inventory.manage
    r = cook.post("/inventory/documents", {"doc_type": "Issue", "location_id": locs["Dry store"], "reason": "x",
                                           "lines": [{"ingredient_id": items["ING-001"]["id"], "quantity": "1", "uom_id": units["kg"]}]})
    assert r.status_code == 403
    # Roles with neither stock view nor wastage get nothing
    assert api("waiter").get("/inventory/items").status_code == 403


def test_kitchen_manager_configures_stations(api):
    body = {"code": "GRILL", "name": "Grill", "warn_minutes": 8, "critical_minutes": 15}
    assert api("kmgr").post("/kitchen-stations", body).status_code == 201
    assert api("cook").post("/kitchen-stations", {**body, "code": "WOK"}).status_code == 403
    assert api("kmgr").get("/settings/orders").status_code == 403  # stations only, not other settings


def test_my_work_and_self_clock_in(api, seeded):
    gm, cashier, cook = api("gm"), api("cashier"), api("cook")
    assert cook.get("/me/work").json()["employee"] is None
    assert cook.post("/me/clock-in").json()["error"]["code"] == "NO_EMPLOYEE_RECORD"
    e = gm.post("/employees", {"employee_code": "E-200", "name_en": "Dara Kim", "start_date": "2026-01-02", "user_id": str(seeded["users"]["cashier"])}).json()
    today = date.today().isoformat()
    assert gm.post("/shift-schedules", {"employee_id": e["id"], "shift_date": today, "start_time": "08:00", "end_time": "16:00"}).status_code == 201
    w = cashier.get("/me/work").json()
    assert w["employee"]["code"] == "E-200" and len(w["shifts"]) == 1 and w["clocked_in_at"] is None
    assert cashier.post("/me/clock-in").status_code == 200
    assert cashier.post("/me/clock-in").json()["error"]["code"] == "ALREADY_CLOCKED_IN"
    assert cashier.get("/me/work").json()["clocked_in_at"]
    out = cashier.post("/me/clock-out").json()
    assert out["clock_out"]
    w = cashier.get("/me/work").json()
    assert w["clocked_in_at"] is None and len(w["attendance"]) == 1 and money(w["attendance"][0]["hours"]) >= 0
    assert cashier.get("/employees").status_code == 403  # still only their own records
