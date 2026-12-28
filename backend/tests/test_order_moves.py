"""FR-ORD-011 / FR-POS-011 (AT-ORD-106, AT-POS-106): split orders, merge orders and move items, before any payment."""
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal

from sqlalchemy import text

from tests.helpers import line, menu, money, tables
from tests.test_combos import make_combo, pick
from tests.test_recipes_stock import fried_rice_recipe


def order(u, items, table=None, **extra):
    r = u.post("/orders", {"order_type": "DineIn", **({"table_id": table} if table else {"table_tag": "7"}), "items": items, **extra}, idem=True)
    assert r.status_code == 201, r.json()
    return r.json()


def by_name(o):
    return {i["item_name_en_snapshot"]: i for i in o["items"] if i["item_status"] != "Cancelled"}


def test_split_part_of_a_line_to_a_new_order_on_the_same_table(api):
    c, s, cook = api("cashier"), api("supv"), api("cook")
    m, t = menu(c), tables(c)
    o = order(c, [line(m, "RN-01", 3, ("Mild",)), line(m, "DR-03", 2)], t["A1"]["id"], guest_count=2)
    assert c.post(f"/orders/{o['id']}/send", idem=True).status_code == 200
    body = {"items": [{"order_item_id": by_name(o)["Fried Rice"]["id"], "quantity": "1"}, {"order_item_id": by_name(o)["Bottled Water"]["id"]}]}
    assert c.post(f"/orders/{o['id']}/move-items", body, idem=True).status_code == 403  # a cashier can't move items
    r = s.post(f"/orders/{o['id']}/move-items", body, idem="split-1")
    assert r.status_code == 200, r.json()
    again = s.post(f"/orders/{o['id']}/move-items", body, idem="split-1")  # a double tap moves nothing twice
    assert again.json()["target"]["id"] == r.json()["target"]["id"]
    src, tgt = r.json()["source"], r.json()["target"]
    assert {k: money(v["quantity"]) for k, v in by_name(src).items()} == {"Fried Rice": 2}
    assert {k: money(v["quantity"]) for k, v in by_name(tgt).items()} == {"Fried Rice": 1, "Bottled Water": 2}
    assert tgt["table_code"] == "A1" and tgt["order_status"] == "Open" and tgt["server_user_id"] == o["server_user_id"]
    assert [x["name_snapshot"] for x in by_name(tgt)["Fried Rice"]["modifiers"]] == ["Mild"]
    assert money(src["totals"]["gross"]) + money(tgt["totals"]["gross"]) == money(o["totals"]["gross"])
    assert abs(money(src["totals"]["grand_total"]) + money(tgt["totals"]["grand_total"]) - money(o["totals"]["grand_total"])) <= Decimal("0.02")
    # The kitchen sees two tickets, each under its own order number and with its own quantity
    station = by_name(o)["Fried Rice"]["station_code"]
    seen = {x["order_id"]: [(i["name_en"], money(i["quantity"])) for i in x["items"]] for x in cook.get(f"/kitchen/stations/{station}/open-tickets").json()}
    assert seen[src["id"]] == [("Fried Rice", 2)] and seen[tgt["id"]] == [("Fried Rice", 1)]
    # The kitchen can finish the moved part, and the right order becomes ready
    ticket = next(x for x in cook.get(f"/kitchen/stations/{station}/open-tickets").json() if x["order_id"] == tgt["id"])
    assert cook.post(f"/kitchen/tickets/{ticket.get('id') or ticket['ticket_id']}/bump").status_code == 200
    assert c.get(f"/orders/{tgt['id']}").json()["kitchen_status"] == "Ready" and c.get(f"/orders/{src['id']}").json()["kitchen_status"] == "InProgress"


def test_merge_two_tables(api):
    c, s = api("cashier"), api("supv")
    m, t = menu(c), tables(c)
    a = order(c, [line(m, "DR-03", 2)], t["A1"]["id"], guest_count=2)
    b = order(c, [line(m, "RN-01", 1, ("Mild",))], t["A2"]["id"], guest_count=3)
    assert c.post(f"/orders/{b['id']}/send", idem=True).status_code == 200
    r = s.post(f"/orders/{a['id']}/merge", {"from_order_id": b["id"]})
    assert r.status_code == 200, r.json()
    src, tgt = r.json()["source"], r.json()["target"]
    assert tgt["id"] == a["id"] and set(by_name(tgt)) == {"Bottled Water", "Fried Rice"} and tgt["guest_count"] == 5 and tgt["order_status"] == "Open"
    assert src["order_status"] == "Cancelled" and src["cancel_reason"] == f"Merged into order {a['order_no']}" and money(src["totals"]["grand_total"]) == 0
    now = tables(c)
    assert now["A2"]["service_state"] == "Cleaning" and now["A1"]["service_state"] == "Ordering" and now["A1"]["guest_count"] == 5
    # A merged order isn't a cancelled sale
    assert api("gm").get("/reports/RPT-01").json()["summary"]["orders"]["cancelled"] == 0
    assert s.post(f"/orders/{a['id']}/merge", {"from_order_id": b["id"]}).json()["error"]["code"] == "ORDER_CLOSED"
    assert s.post(f"/orders/{a['id']}/merge", {"from_order_id": a["id"]}).json()["error"]["code"] == "SAME_ORDER"


def test_move_to_a_free_table_or_another_order(api):
    c, s = api("cashier"), api("supv")
    m, t = menu(c), tables(c)
    a = order(c, [line(m, "DR-03", 2), line(m, "RN-01", 1, ("Mild",))], t["A1"]["id"])
    water = {"items": [{"order_item_id": by_name(a)["Bottled Water"]["id"]}]}
    r = s.post(f"/orders/{a['id']}/move-items", {**water, "table_id": t["A3"]["id"]}, idem=True)
    assert r.status_code == 200, r.json()
    new = r.json()["target"]
    assert new["table_code"] == "A3" and new["order_status"] == "Draft" and tables(c)["A3"]["service_state"] != "Available"
    back = {"items": [{"order_item_id": by_name(new)["Bottled Water"]["id"]}]}
    busy = s.post(f"/orders/{a['id']}/move-items", {"items": [{"order_item_id": by_name(a)["Fried Rice"]["id"]}], "table_id": t["A3"]["id"]}, idem=True)
    assert busy.json()["error"]["code"] in ("TABLE_NOT_AVAILABLE", "NOTHING_LEFT")
    r = s.post(f"/orders/{new['id']}/move-items", {**back, "target_order_id": a["id"]}, idem=True)  # the last item: the empty order closes
    assert r.json()["source"]["order_status"] == "Cancelled" and tables(c)["A3"]["service_state"] == "Cleaning"
    assert money(r.json()["target"]["totals"]["grand_total"]) == money(a["totals"]["grand_total"])
    everything = {"items": [{"order_item_id": i["id"]} for i in r.json()["target"]["items"]]}
    assert s.post(f"/orders/{a['id']}/move-items", everything, idem=True).json()["error"]["code"] == "NOTHING_LEFT"


def test_table_stays_in_use_until_every_order_on_it_is_done(api):
    c, s = api("cashier"), api("supv")
    m, t = menu(c), tables(c)
    a = order(c, [line(m, "DR-03", 2), line(m, "RN-01", 1, ("Mild",))], t["A1"]["id"])
    b = s.post(f"/orders/{a['id']}/move-items", {"items": [{"order_item_id": by_name(a)["Bottled Water"]["id"]}]}, idem=True).json()["target"]
    assert s.post(f"/orders/{b['id']}/cancel", {"reason": "Guest left"}).status_code == 200
    assert tables(c)["A1"]["service_state"] != "Cleaning" and tables(c)["A1"]["open_order_id"] == a["id"]
    assert s.post(f"/orders/{a['id']}/cancel", {"reason": "Guest left"}).status_code == 200
    assert tables(c)["A1"]["service_state"] == "Cleaning"


def test_what_cannot_be_moved(api):
    c, s = api("cashier"), api("supv")
    m = menu(c)
    a, b = order(c, [line(m, "DR-03", 2), line(m, "RN-01", 1, ("Mild",))]), order(c, [line(m, "DR-03", 1)])
    item = by_name(a)["Bottled Water"]["id"]
    move = lambda q=None, **kw: s.post(f"/orders/{a['id']}/move-items", {"items": [{"order_item_id": item, **({"quantity": q} if q else {})}], **kw}, idem=True).json()["error"]["code"]  # noqa: E731
    assert move("5") == "QUANTITY_TOO_HIGH"
    away = c.post("/orders", {"order_type": "Takeaway", "pickup_name": "V", "items": [line(m, "DR-03", 1)]}, idem=True).json()
    assert move(target_order_id=away["id"]) == "ORDER_TYPE_DIFFERENT"
    d = s.post(f"/orders/{a['id']}/discounts", {"kind": "Percent", "value": "5", "reason": "Regular guest"}).json()
    assert move(target_order_id=b["id"]) == "ORDER_DISCOUNT_APPLIED"
    s.delete(f"/orders/{a['id']}/discounts/{d['discounts'][0]['id']}")
    s.post(f"/orders/{a['id']}/discounts", {"order_item_id": item, "kind": "Percent", "value": "5", "reason": "Regular guest"})
    assert move("1", target_order_id=b["id"]) == "ITEM_DISCOUNT_APPLIED"
    r = s.post(f"/orders/{a['id']}/move-items", {"items": [{"order_item_id": item}], "target_order_id": b["id"]}, idem=True).json()  # a whole line keeps its discount
    assert money(r["target"]["totals"]["discount_total"]) == Decimal("0.10") and money(r["source"]["totals"]["discount_total"]) == 0
    # Once money was taken, nothing moves in or out
    bill = c.post(f"/orders/{b['id']}/bills", {"mode": "single"}).json()
    c.post("/cashier-sessions", {"opening_floats": [{"currency": "USD", "amount": "50"}]})
    paid = c.post("/payments", {"bill_id": bill[0]["id"], "method": "KHQR", "currency": "USD", "amount_tendered": "1.00", "reference": "X1"}, idem=True)
    assert paid.status_code in (200, 201), paid.json()
    assert s.post(f"/orders/{a['id']}/merge", {"from_order_id": b["id"]}).json()["error"]["code"] == "ORDER_PARTLY_PAID"


def test_split_combo_and_waiter_scope(api):
    combo = make_combo(api("gm"))
    c, s, w = api("cashier"), api("supv"), api("waiter")
    o = order(c, [{"variant_id": combo["variant"], "quantity": "2", "combo": pick(combo, "Beef Lok Lak", "Draft Beer")}])
    c.post(f"/orders/{o['id']}/send", idem=True)
    head = next(i for i in o["items"] if i["parent_item_id"] is None)
    kid = next(i for i in o["items"] if i["parent_item_id"])
    assert s.post(f"/orders/{o['id']}/move-items", {"items": [{"order_item_id": kid["id"]}]}, idem=True).json()["error"]["code"] == "COMBO_PART"
    # The second set is the last thing on the order, so keep one behind
    r = s.post(f"/orders/{o['id']}/move-items", {"items": [{"order_item_id": head["id"], "quantity": "1"}]}, idem=True)
    assert r.status_code == 200, r.json()
    tgt = r.json()["target"]
    h = next(i for i in tgt["items"] if i["parent_item_id"] is None)
    assert len([i for i in tgt["items"] if i["parent_item_id"] == h["id"]]) == 2 and money(tgt["totals"]["gross"]) == Decimal("12.00")
    assert w.post(f"/orders/{o['id']}/move-items", {"items": [{"order_item_id": head["id"]}]}, idem=True).status_code in (403, 404)


def test_stock_goes_back_by_share_after_a_split(api, engine):
    c, s = api("cashier"), api("supv")
    m = menu(c)
    fried_rice_recipe(api("gm"), api("invoff"), m)
    o = order(c, [line(m, "RN-01", 3, ("Mild",))])
    c.post(f"/orders/{o['id']}/send", idem=True)
    r = s.post(f"/orders/{o['id']}/move-items", {"items": [{"order_item_id": o["items"][0]["id"], "quantity": "1"}]}, idem=True).json()

    def back():
        with engine.connect() as conn:
            return conn.execute(text("select coalesce(sum(quantity),0) from inventory_transactions where txn_type='SALE_REVERSAL'")).scalar()

    one = r["target"]
    assert s.post(f"/orders/{one['id']}/items/{one['items'][0]['id']}/cancel", {"reason": "Changed mind"}).status_code == 200
    assert abs(back() - Decimal("0.2611")) <= Decimal("0.0002")  # a third of 0.7833
    s.post(f"/orders/{o['id']}/items/{o['items'][0]['id']}/cancel", {"reason": "Changed mind"})
    assert abs(back() - Decimal("0.7833")) <= Decimal("0.0002")


def test_merging_both_ways_at_once_keeps_every_item(api):
    c, s = api("cashier"), api("supv")
    m = menu(c)
    a, b = order(c, [line(m, "DR-03", 2)]), order(c, [line(m, "RN-01", 1, ("Mild",))])
    with ThreadPoolExecutor(2) as pool:
        codes = sorted(pool.map(lambda x: s.post(f"/orders/{x[0]}/merge", {"from_order_id": x[1]}).status_code, [(a["id"], b["id"]), (b["id"], a["id"])]))
    assert codes == [200, 409]
    live = [i for o in (a, b) for i in c.get(f"/orders/{o['id']}").json()["items"]]
    assert len(live) == 2
