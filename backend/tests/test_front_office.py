"""The tablet's door and delivery screens: one-step seating (FR-RSV-007, FR-RSV-008), riders and money to hand in (FR-DLV-004, FR-DLV-005)."""
from tests.helpers import line, menu, money, tables
from tests.test_customers_reservations import tomorrow_at
from tests.test_delivery import bump_all, delivery_order, zone


def code(r):
    return r.json()["error"]["code"]


def test_waiting_party_is_seated_once_with_an_order(api):
    w, s = api("waiter"), api("supv")
    t = tables(w)
    wid = w.post("/waitlist", {"party_name": "Kimly", "party_size": 2, "phone": "012 345 678"}).json()["id"]
    other = w.post("/waitlist", {"party_name": "Big party", "party_size": 6}).json()["id"]
    assert api("cook").post(f"/waitlist/{wid}/seat-at", {"table_ids": [t["A1"]["id"]]}).status_code == 403
    r = w.post(f"/waitlist/{wid}/seat-at", {"table_ids": [t["A1"]["id"]]})
    assert r.status_code == 200, r.json()
    o = w.get(f"/orders/{r.json()['order_id']}").json()
    assert o["table_code"] == "A1" and o["customer_name"] == "Kimly" and tables(w)["A1"]["guest_count"] == 2
    # the second tap is refused and seats nobody
    assert code(s.post(f"/waitlist/{wid}/seat-at", {"table_ids": [t["A2"]["id"]]})) == "INVALID_STATUS_TRANSITION"
    assert tables(w)["A2"]["service_state"] == "Available"
    # a refused table leaves the party on the list
    assert code(w.post(f"/waitlist/{other}/seat-at", {"table_ids": [t["A2"]["id"]]})) == "TABLE_TOO_SMALL"
    assert code(w.post(f"/waitlist/{other}/seat-at", {"table_ids": [t["A1"]["id"], t["A4"]["id"]]})) == "TABLE_NOT_AVAILABLE"
    assert [x["party_name"] for x in w.get("/waitlist").json()] == ["Big party"]
    assert w.post(f"/waitlist/{other}/seat-at", {"table_ids": [t["A4"]["id"], t["B1"]["id"]]}).status_code == 200
    assert {tables(w)[k]["service_state"] for k in ("A4", "B1")} == {"Seated"}


def test_waiting_party_and_a_table_reserved_soon(api, engine):
    from sqlalchemy import text

    s = api("supv")
    t = tables(s)
    r = s.post("/reservations", {"guest_name": "Soon", "reserved_at": tomorrow_at(12).isoformat(), "party_size": 2, "table_ids": [t["A3"]["id"]]}).json()
    with engine.begin() as conn:
        conn.execute(text("update table_reservations set reserved_at = now() + interval '30 minutes' where id = :i"), {"i": r["id"]})
    wid = s.post("/waitlist", {"party_name": "Walk-in", "party_size": 2}).json()["id"]
    assert code(s.post(f"/waitlist/{wid}/seat-at", {"table_ids": [t["A3"]["id"]]})) == "TABLE_RESERVED_SOON"
    assert s.post(f"/waitlist/{wid}/seat-at", {"table_ids": [t["A3"]["id"]], "override_reservation": True}).status_code == 200


def test_reservation_seated_at_another_table(api, engine):
    from sqlalchemy import text

    w = api("waiter")
    t = tables(w)
    r = w.post("/reservations", {"guest_name": "Sophea", "reserved_at": tomorrow_at(12).isoformat(), "party_size": 2, "table_ids": [t["A1"]["id"]]}).json()
    none = w.post("/reservations", {"guest_name": "No table", "reserved_at": tomorrow_at(12).isoformat(), "party_size": 2}).json()
    with engine.begin() as conn:
        conn.execute(text("update restaurant_tables set service_state = 'Reserved' where id = :i"), {"i": t["A1"]["id"]})
    assert code(w.post(f"/reservations/{none['id']}/seat")) == "TABLE_REQUIRED"
    assert w.post(f"/reservations/{r['id']}/seat", {"table_ids": [t["B1"]["id"]]}).json()["status"] == "Seated"
    now = tables(w)
    assert now["B1"]["service_state"] == "Seated" and now["A1"]["service_state"] == "Available"  # the held table is free again
    assert w.post(f"/reservations/{none['id']}/seat", {"table_ids": [t["A1"]["id"]]}).status_code == 200


def test_riders_and_money_to_hand_in(api):
    gm, c, cook, rider = api("gm"), api("cashier"), api("cook"), api("rider")
    m = menu(c)
    o = delivery_order(c, m, zone(gm), line(m, "MN-02", 1)).json()
    names = c.get("/riders").json()  # a cashier has no access to the user list, but must be able to choose a rider
    assert [(x["name"], x["active"]) for x in names] == [("Rider", 0)]
    assert api("waiter").get("/riders").status_code == 403 and rider.get("/riders").status_code == 403
    d = c.get("/deliveries").json()[0]
    assert c.post(f"/deliveries/{d['id']}/assign", {"rider_id": names[0]["id"]}).json()["rider_name"] == "Rider"
    assert c.get("/riders").json()[0]["active"] == 1
    c.post(f"/orders/{o['id']}/send", idem=True)
    bump_all(cook, o["id"])
    rider.post(f"/deliveries/{d['id']}/out")
    assert rider.post(f"/deliveries/{d['id']}/delivered", {}).status_code == 200
    assert code(rider.post(f"/deliveries/{d['id']}/delivered", {})) == "DELIVERY_STATUS_INVALID"
    assert c.get("/deliveries").json() == []
    [due] = c.get("/deliveries", params={"with_unpaid": True}).json()
    assert due["status"] == "Delivered" and money(due["amount_due"]) > 0
    bill = c.post(f"/orders/{o['id']}/bills", {"mode": "single"}).json()[0]
    c.post("/payments", {"bill_id": bill["id"], "method": "KHQR", "currency": "USD", "reference": "KQ-1"}, idem=True)
    assert c.get("/deliveries", params={"with_unpaid": True}).json() == []
