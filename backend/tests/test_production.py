"""FR-RCP-002 (AT-RCP-102) prepared items in recipes, and FR-RCP-012 (AT-RCP-105) batch production."""
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import text

from tests.helpers import line, menu, money
from tests.test_recipes_stock import add_ingredient, opening, refs


def recipe(u, target, lines, yield_qty="1"):
    r = u.post("/recipes", target)
    assert r.status_code == 201, r.json()
    v = u.post(f"/recipes/{r.json()['id']}/versions", {"yield_qty": yield_qty, "lines": lines})
    assert v.status_code == 201, v.json()
    assert u.post(f"/recipes/versions/{v.json()['id']}/publish", {}).status_code == 200
    return r.json()


def kitchen(api):
    """Sauce: 1000 g from 0.8 kg tomato ($2/kg) and 10 g salt ($1/kg) = $1.61. Fried rice uses 100 g."""
    gm, inv = api("gm"), api("invoff")
    units, locs, _ = refs(inv)
    dry = locs["Dry store"]
    ids = {}
    for code, name, unit in (("T-TOM", "Tomato", "kg"), ("T-SALT", "Salt", "kg"), ("T-SAUCE", "Tomato sauce", "g")):
        ids[name] = inv.post("/inventory/items", {"code": code, "name_en": name, "category": "Test", "stock_uom_id": units[unit], "default_location_id": dry}).json()["id"]
    opening(inv, dry, ids["Tomato"], "5", units["kg"], "2")
    opening(inv, dry, ids["Salt"], "1", units["kg"], "1")
    m = menu(gm)
    sauce = recipe(gm, {"ingredient_id": ids["Tomato sauce"]}, [{"ingredient_id": ids["Tomato"], "quantity": "0.8", "uom_id": units["kg"]},
                                                                {"ingredient_id": ids["Salt"], "quantity": "10", "uom_id": units["g"]}], "1000")
    rice = recipe(gm, {"variant_id": m["RN-01"]["variants"]["Regular"]}, [{"ingredient_id": ids["Tomato sauce"], "quantity": "100", "uom_id": units["g"]}])
    return gm, inv, m, units, locs, ids, sauce, rice


def stock(engine, ids):
    with engine.connect() as conn:
        q = dict(conn.execute(text("select ingredient_id::text, sum(quantity) from inventory_transactions group by 1")).all())
        b = dict(conn.execute(text("select ingredient_id::text, sum(quantity) from stock_balances group by 1")).all())
    assert all(q.get(i, 0) == b.get(i, 0) for i in ids.values())  # the balance always equals the ledger
    return {n: q.get(i, Decimal(0)) for n, i in ids.items()}


def test_cost_flows_through_and_a_batch_moves_stock(api, engine):
    gm, inv, m, units, locs, ids, sauce, rice = kitchen(api)
    assert money(gm.get(f"/recipes/{sauce['id']}/cost").json()["batch_cost"]) == Decimal("1.61")
    assert money(gm.get(f"/recipes/{rice['id']}/cost").json()["cost_per_portion"]) == Decimal("0.16")  # never made yet: from the sauce recipe
    body = {"recipe_id": sauce["id"], "batches": "2", "quantity": "1900", "expiry_date": str(date.today() + timedelta(days=1)), "note": "Boiled down a little"}
    r = inv.post("/inventory/production", body, idem="batch-1")
    assert r.status_code == 201, r.json()
    b = r.json()
    assert inv.post("/inventory/production", body, idem="batch-1").json()["id"] == b["id"]
    assert money(b["expected_quantity"]) == 2000 and money(b["total_cost"]) == Decimal("3.22")
    assert stock(engine, ids) == {"Tomato": Decimal("3.4"), "Salt": Decimal("0.98"), "Tomato sauce": Decimal("1900")}
    assert any(x["batch_no"] == b["batch_no"] for x in inv.get("/inventory/expiring").json())
    # No money appears or disappears when stock becomes a prepared item
    with engine.connect() as conn:
        assert abs(conn.execute(text("select sum(total_cost) from inventory_transactions where source_type='Production'")).scalar()) < Decimal("0.01")
        txn = conn.execute(text("select id::text from inventory_transactions where source_type='Production' limit 1")).scalar()
    assert inv.post(f"/inventory/transactions/{txn}/reverse", {"reason": "Mistake"}).json()["error"]["code"] == "UNDO_BATCH"
    assert inv.post(f"/inventory/production/{b['id']}/undo", {"reason": "Wrong recipe"}).json()["undone"] is True
    assert stock(engine, ids) == {"Tomato": Decimal("5"), "Salt": Decimal("1"), "Tomato sauce": Decimal("0")}
    assert inv.post(f"/inventory/production/{b['id']}/undo", {"reason": "Wrong recipe"}).json()["error"]["code"] == "ALREADY_REVERSED"


def test_sales_use_the_batch_first_then_its_ingredients(api, engine):
    gm, inv, m, units, locs, ids, sauce, rice = kitchen(api)
    c = api("cashier")
    assert inv.post("/inventory/production", {"recipe_id": sauce["id"], "quantity": "150", "batches": "0.15"}, idem=True).status_code == 201
    after_batch = stock(engine, ids)
    o = c.post("/orders", {"order_type": "DineIn", "table_tag": "1", "items": [line(m, "RN-01", 2, ("Mild",))]}, idem=True).json()
    assert c.post(f"/orders/{o['id']}/send", idem=True).status_code == 200
    # 200 g needed: 150 g from stock and 50 g made from 0.04 kg tomato and 0.5 g salt
    now = stock(engine, ids)
    assert now["Tomato sauce"] == 0 and after_batch["Tomato"] - now["Tomato"] == Decimal("0.04") and after_batch["Salt"] - now["Salt"] == Decimal("0.0005")
    assert api("supv").post(f"/orders/{o['id']}/items/{o['items'][0]['id']}/cancel", {"reason": "Changed mind"}).status_code == 200
    assert stock(engine, ids) == after_batch


def test_production_rules(api):
    gm, inv, m, units, locs, ids, sauce, rice = kitchen(api)
    code = lambda r: r.json()["error"]["code"]  # noqa: E731
    make = lambda u, **kw: u.post("/inventory/production", {"recipe_id": sauce["id"], **kw}, idem=True)  # noqa: E731
    assert code(make(inv, batches="50")) == "INSUFFICIENT_STOCK"
    assert make(api("waiter")).status_code == 403 and make(api("kmgr")).status_code == 201
    assert code(inv.post("/inventory/production", {"recipe_id": rice["id"]}, idem=True)) == "NOT_PREPARED_ITEM"
    # Tomato made from sauce, which is made from tomato
    r = gm.post("/recipes", {"ingredient_id": ids["Tomato"]}).json()
    assert code(gm.post(f"/recipes/{r['id']}/versions", {"lines": [{"ingredient_id": ids["Tomato sauce"], "quantity": "1", "uom_id": units["g"]}]})) == "RECIPE_LOOP"
    assert code(gm.post(f"/recipes/{sauce['id']}/versions", {"lines": [{"ingredient_id": ids["Tomato sauce"], "quantity": "1", "uom_id": units["g"]}]})) == "RECIPE_LOOP"
    assert code(gm.post("/recipes", {"ingredient_id": ids["Tomato"], "variant_id": m["RN-02"]["variants"]["Regular"]})) == "RECIPE_TARGET"
    # Sauce that is already used can't be un-made
    b = inv.get("/inventory/production").json()[0]
    inv_doc = inv.post("/inventory/documents", {"doc_type": "Issue", "location_id": locs["Dry store"], "reason": "Staff meal",
                                                "lines": [{"ingredient_id": ids["Tomato sauce"], "quantity": "500", "uom_id": units["g"]}]}).json()
    assert inv.post(f"/inventory/documents/{inv_doc['id']}/post").json()["status"] == "Posted"
    assert code(inv.post(f"/inventory/production/{b['id']}/undo", {"reason": "Too late"})) == "INSUFFICIENT_STOCK"
