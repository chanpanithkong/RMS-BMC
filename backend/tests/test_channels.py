"""Telegram, Facebook Page and email: staff alerts, customer order updates and the Page inbox. Telegram and Facebook are
mocked at the HTTP level; nothing real is sent."""
import hashlib
import hmac
import json
import uuid
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from sqlalchemy import text

from app.core import ratelimit
from app.core.config import get_settings
from app.integrations import facebook, telegram
from tests.helpers import line, menu, tables
from tests.test_delivery import bump_all
from tests.test_online import cart, enable, pub

TOKEN = "123456:SECRET-bot-token"
HOOK = "/api/v1/integrations/facebook/webhook"


@pytest.fixture()
def tg(monkeypatch):
    state = {"sent": [], "updates": [], "offsets": [], "fail": None}
    monkeypatch.setattr(get_settings(), "TELEGRAM_BOT_TOKEN", TOKEN)
    telegram._name.clear()

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path.startswith(f"/bot{TOKEN}/")
        method, body = request.url.path.rsplit("/", 1)[1], json.loads(request.content)
        if method == "getMe":
            return httpx.Response(200, json={"ok": True, "result": {"username": "rms_test_bot"}})
        if method == "getUpdates":
            state["offsets"].append(body.get("offset"))
            state["updates"] = [u for u in state["updates"] if u["update_id"] >= body.get("offset", 0)]
            return httpx.Response(200, json={"ok": True, "result": state["updates"]})
        if state["fail"]:
            code, answer = state["fail"](body)
            if code != 200:
                return httpx.Response(code, json=answer)
        state["sent"].append((body["chat_id"], body["text"]))
        return httpx.Response(200, json={"ok": True, "result": {"message_id": len(state["sent"])}})

    monkeypatch.setattr(telegram, "TRANSPORT", httpx.MockTransport(handler))
    ratelimit.reset()
    yield state
    telegram._name.clear()


@pytest.fixture()
def fb(monkeypatch):
    s = get_settings()
    for k, v in {"FACEBOOK_PAGE_ID": "PAGE1", "FACEBOOK_PAGE_TOKEN": "page-token", "FACEBOOK_APP_SECRET": "app-secret", "FACEBOOK_VERIFY_TOKEN": "verify-me"}.items():
        monkeypatch.setattr(s, k, v)
    state = {"sent": [], "status": 200}

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["Authorization"] == "Bearer page-token" and "page-token" not in str(request.url)
        assert request.url.params["appsecret_proof"] == hmac.new(b"app-secret", b"page-token", hashlib.sha256).hexdigest()
        if request.method == "GET":
            return httpx.Response(200, json={"first_name": "Srey", "last_name": "Pov", "id": "U1"})
        if state["status"] != 200:
            return httpx.Response(state["status"], json={"error": {"message": "outside window", "code": 10}})
        state["sent"].append(json.loads(request.content))
        return httpx.Response(200, json={"message_id": f"out-{len(state['sent'])}"})

    monkeypatch.setattr(facebook, "TRANSPORT", httpx.MockTransport(handler))
    ratelimit.reset()
    return state


@pytest.fixture()
def mails(monkeypatch):
    from app.workers import celery_app

    sent = []
    monkeypatch.setattr(celery_app.EmailSender, "send", lambda self, to, subject, body: sent.append((to, subject, body)) or "Sent")
    return sent


def outbox():
    from app.workers.celery_app import process_outbox

    return process_outbox()


def poll(tg, *texts, chat=None):
    from app.workers.celery_app import poll_telegram_updates

    start = max([u["update_id"] for u in tg["updates"]] + [int(o) for o in tg["offsets"] if o] + [100])
    tg["updates"] += [{"update_id": start + i, "message": {"text": t, "chat": chat or {"id": 77, "type": "private", "first_name": "Dara"}}} for i, t in enumerate(texts, 1)]
    return poll_telegram_updates()


def alerts_on(gm, **v):
    r = gm.put("/settings/alerts", {"value": v})
    assert r.status_code == 200, r.json()


def connect(gm, tg, chat=None):
    code = gm.post("/alerts/telegram-link").json()["group_url"].split("startgroup=")[1]
    assert len(code) <= 64
    chat = chat or {"id": -500, "type": "group", "title": "Managers"}
    assert poll(tg, f"/start@rms_test_bot {code}", chat=chat) == 1
    return code


def event(psid="U1", mid=None, body=None, at=None, page="PAGE1", **kw):
    ev = {"sender": {"id": psid}, "recipient": {"id": page}, "timestamp": int((at or datetime.now(timezone.utc)).timestamp() * 1000), **kw}
    if body is not None:
        ev["message"] = {"mid": mid or str(uuid.uuid4()), "text": body}
    return {"object": "page", "entry": [{"id": page, "time": 1, "messaging": [ev]}]}


def hook(client, payload, secret="app-secret"):
    raw = json.dumps(payload).encode()
    return client.post(HOOK, content=raw, headers={"X-Hub-Signature-256": "sha256=" + hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()})


def order(client, m, **kw):
    return pub(client, "POST", "/branches/RVS/orders", cart(m, **kw), key=str(uuid.uuid4())).json()


# ---------------------------------------------------------------- staff alerts
def test_nothing_is_sent_until_alerts_are_on(api, client, engine, tg):
    enable(api("gm"))
    order(client, menu(api("cashier")))
    with engine.connect() as c:
        assert c.execute(text("select count(*) from outbox_events")).scalar() == 0


def test_staff_alerts_for_new_and_ready_orders(api, client, tg, mails):
    gm, c, cook = api("gm"), api("cashier"), api("cook")
    m = menu(c)
    enable(gm)
    connect(gm, tg)
    alerts_on(gm, telegram_enabled=True, email_enabled=True, email_recipients=["boss@example.com"])
    outbox()
    assert "Connected" in tg["sent"][-1][1]
    tg["sent"].clear()
    o = order(client, m)
    outbox()
    assert [x[0] for x in tg["sent"]] == ["-500"] and tg["sent"][0][1].startswith(f"New online order {o['order_no']}")
    assert mails[-1][0] == "boss@example.com" and mails[-1][1] == f"New online order {o['order_no']}"
    oo = next(x for x in c.get("/online-orders").json() if x["order_no"] == o["order_no"])
    c.post(f"/online-orders/{oo['id']}/accept")
    bump_all(cook, str(o["order_id"]))
    item = c.get(f"/orders/{o['order_id']}").json()["items"][0]["id"]
    assert api("kmgr").post(f"/kitchen/items/{item}/status", {"status": "InPreparation"}).status_code == 200
    bump_all(cook, str(o["order_id"]))  # recalled and ready again: still one alert
    outbox()
    assert [t for _, t in tg["sent"] if t.startswith(f"Order {o['order_no']} is ready")] and len(tg["sent"]) == 2 and len(mails) == 2


def test_qr_order_alert_in_khmer(api, client, tg):
    gm, c = api("gm"), api("cashier")
    m = menu(c)
    gm.put("/settings/qr", {"value": {"enabled": True}})
    connect(gm, tg)
    alerts_on(gm, telegram_enabled=True, language="Khmer")
    t = tables(c)["A1"]
    raw = gm.post(f"/tables/{t['id']}/qr-code").json()
    token = raw.get("token") or raw["url"].rsplit("/", 1)[1]
    r = pub(client, "POST", f"/qr/{token}/orders", {"items": [line(m, "MN-02", 1)]}, key=str(uuid.uuid4()))
    assert r.status_code in (200, 201), r.json()
    outbox()
    assert "A1" in tg["sent"][-1][1] and "ការកុម្ម៉ង់ QR" in tg["sent"][-1][1]


def test_low_stock_alert(api, tg):
    gm, inv = api("gm"), api("invoff")
    connect(gm, tg)
    alerts_on(gm, telegram_enabled=True)
    units = {u["code"]: u["id"] for u in inv.get("/inventory/units").json()}
    locs = {x["name"]: x["id"] for x in inv.get("/inventory/locations").json()}
    item = next(i for i in inv.get("/inventory/items").json() if i["code"] == "ING-001")
    level = float(item["reorder_level"])

    def doc(kind, qty, **kw):
        d = inv.post("/inventory/documents", {"doc_type": kind, "location_id": locs["Dry store"], "reason": "test",
                                              "lines": [{"ingredient_id": item["id"], "quantity": str(qty), "uom_id": units["kg"], **kw}]}).json()
        assert inv.post(f"/inventory/documents/{d['id']}/post").status_code == 200

    doc("Opening", level + 5, unit_cost="0.01")
    outbox()
    n = len(tg["sent"])
    doc("Issue", 6)
    outbox()
    assert len(tg["sent"]) == n + 1 and tg["sent"][-1][1].startswith("Low stock: ")


def test_daily_summary_once_per_business_day(api, tg, mails, engine):
    from app.core.database import session_factory
    from app.services.alerts import summaries_due

    gm = api("gm")
    connect(gm, tg)
    alerts_on(gm, telegram_enabled=True, email_enabled=True, email_recipients=["a@example.com"], summary_hour=22)

    def run(h, d=2):
        with session_factory()() as db:
            n = summaries_due(db, datetime(2026, 12, d, h, 10, tzinfo=timezone(timedelta(hours=7))))
            db.commit()
            return n

    assert run(21) == 0 and run(22) == 2 and run(23) == 0 and run(1, 3) == 0
    assert run(5, 3) == 0  # too late for the 2nd, too early for the 3rd
    outbox()
    assert "Daily sales 02/12/2026" in tg["sent"][-1][1] and "Net sales: 0.00 USD" in mails[-1][2]
    alerts_on(gm, summary_hour=2)  # 02:00 belongs to the night after the business day
    assert run(2, 6) == 2
    outbox()
    assert "05/12/2026" in tg["sent"][-1][1]


# ---------------------------------------------------------------- connecting Telegram, permissions
def test_link_works_once_and_expires(api, tg, engine):
    from app.services.alerts import link_code

    gm = api("gm")
    code = connect(gm, tg)
    assert gm.get("/alerts/status").json()["telegram"] == {"configured": True, "bot_username": "rms_test_bot", "connected": True, "chat_title": "Managers"}
    poll(tg, f"/start {code}", chat={"id": 999, "type": "private", "first_name": "Stranger"})
    outbox()
    assert "expired" in tg["sent"][-1][1] and gm.get("/alerts/status").json()["telegram"]["chat_title"] == "Managers"
    bid = uuid.UUID(gm.get("/auth/me").json()["branches"][0]["id"])
    old = link_code(bid, int(datetime.now().timestamp()) - 3600)
    for bad in (old, code[:-3] + "AAA", "s_x"):
        poll(tg, f"/start {bad}", chat={"id": 999, "type": "private"})
    assert gm.get("/alerts/status").json()["telegram"]["chat_title"] == "Managers"
    assert tg["offsets"][-1] and tg["updates"] == []  # confirmed to Telegram
    assert gm.post("/alerts/telegram-disconnect").status_code == 204
    assert gm.get("/alerts/status").json()["telegram"]["connected"] is False
    assert gm.post("/alerts/test").json()["error"]["code"] == "NO_ALERT_CHANNEL"


def test_who_may_change_alerts(api, tg):
    gm, admin = api("gm"), api("admin")
    assert api("cashier").put("/settings/alerts", {"value": {"telegram_enabled": True}}).status_code == 403
    # The administrator has no access to sales figures, so can't route the daily summary anywhere
    for scoped in (True, False):
        assert admin.put("/settings/alerts", {"value": {"email_enabled": True, "email_recipients": ["x@example.com"]}, "branch_scoped": scoped}).status_code == 403
    assert admin.post("/alerts/telegram-link").status_code == 403
    assert admin.put("/settings/alerts", {"value": {"daily_summary": False, "email_enabled": True}}).status_code == 200
    for bad in ({"telegram_chat_id": "1"}, {"summary_hour": 24}, {"email_recipients": ["no"]}, {"email_recipients": ["a@b.co\nBcc: c@d.co"]}, {"language": "fr"}, {"new_order": "yes"}):
        assert gm.put("/settings/alerts", {"value": bad}).json()["error"]["code"] == "VALIDATION_ERROR", bad


def test_failures_hide_the_token_and_can_be_retried(api, tg, engine, caplog):
    gm = api("gm")
    connect(gm, tg)
    alerts_on(gm, telegram_enabled=True)
    outbox()
    gm.post("/alerts/test")
    tg["fail"] = lambda b: (403, {"ok": False, "description": "Forbidden: bot was kicked"})
    with engine.begin() as c:
        c.execute(text("update outbox_events set attempts = 7 where processed_at is null"))
    outbox()
    row = next(r for r in gm.get("/message-log?channel=Telegram").json() if r["status"] == "Failed")
    assert "bot was kicked" in row["last_error"] and row["to"] == "Staff chat" and row["purpose"] == "Test message"
    assert TOKEN not in caplog.text and TOKEN not in json.dumps(gm.get("/message-log").json())
    tg["fail"] = None
    assert gm.post(f"/message-log/Email/{row['id']}/retry").status_code == 404
    assert gm.post(f"/message-log/Telegram/{row['id']}/retry").status_code == 200
    outbox()
    assert "test message" in tg["sent"][-1][1]


def test_group_that_became_a_supergroup(api, tg):
    gm = api("gm")
    connect(gm, tg)
    alerts_on(gm, telegram_enabled=True)
    outbox()
    tg["fail"] = lambda b: (400, {"ok": False, "description": "upgraded", "parameters": {"migrate_to_chat_id": -100500}}) if b["chat_id"] == "-500" else (200, None)
    for _ in range(2):
        gm.post("/alerts/test")
        assert outbox() == 1 and tg["sent"][-1][0] == "-100500"


# ---------------------------------------------------------------- customers
def test_customer_follows_an_order_on_telegram_and_email(api, client, tg, mails):
    gm, c, cook = api("gm"), api("cashier"), api("cook")
    m = menu(c)
    enable(gm)
    o = order(client, m, email="sokha@example.com")
    assert pub(client, "GET", f"/track/{o['tracking_token']}").json()["updates"] == {"telegram": None, "messenger": None}
    alerts_on(gm, customer_telegram=True, customer_email=True)
    url = pub(client, "GET", f"/track/{o['tracking_token']}").json()["updates"]["telegram"]
    code = url.split("?start=")[1]
    assert url.startswith("https://t.me/rms_test_bot?start=o_") and len(code) <= 64
    assert poll(tg, f"/start {code}", "/start o_wrong", "hello", "/start") == 3
    outbox()
    assert o["order_no"] in tg["sent"][0][1] and "expired" in tg["sent"][1][1]
    tg["sent"].clear()
    mails.clear()
    oo = next(x for x in c.get("/online-orders").json() if x["order_no"] == o["order_no"])
    c.post(f"/online-orders/{oo['id']}/accept")
    bump_all(cook, str(o["order_id"]))
    outbox()
    assert [x[0] for x in tg["sent"]] == ["77", "77"] and "accepted" in tg["sent"][0][1] and "ready for pickup" in tg["sent"][1][1] and "រួចរាល់" in tg["sent"][1][1]
    assert [x[0] for x in mails] == ["sokha@example.com"] and "ready for pickup" in mails[0][2]


def test_customer_follows_an_order_on_messenger(api, client, fb):
    gm, c = api("gm"), api("cashier")
    m = menu(c)
    enable(gm)
    alerts_on(gm, customer_messenger=True)
    o = order(client, m)
    url = pub(client, "GET", f"/track/{o['tracking_token']}").json()["updates"]["messenger"]
    ref = url.split("?ref=")[1]
    assert url.startswith("https://m.me/PAGE1?ref=o_")
    assert hook(client, event(postback={"title": "Get Started", "payload": "GET_STARTED", "referral": {"ref": ref, "source": "SHORTLINK"}})).json() == {"stored": 1}
    outbox()
    assert o["order_no"] in fb["sent"][-1]["message"]["text"]
    oo = next(x for x in c.get("/online-orders").json() if x["order_no"] == o["order_no"])
    c.post(f"/online-orders/{oo['id']}/accept")
    outbox()
    assert "accepted" in fb["sent"][-1]["message"]["text"] and fb["sent"][-1]["messaging_type"] == "UPDATE" and fb["sent"][-1]["recipient"] == {"id": "U1"}


# ---------------------------------------------------------------- Facebook webhook and inbox
def test_webhook_verification_and_signature(client, fb, monkeypatch):
    q = {"hub.mode": "subscribe", "hub.verify_token": "verify-me", "hub.challenge": "12345"}
    r = client.get(HOOK, params=q)
    assert r.status_code == 200 and r.text == "12345"
    assert client.get(HOOK, params={**q, "hub.verify_token": "wrong"}).status_code == 403
    assert hook(client, event(body="hi"), secret="wrong").json()["error"]["code"] == "SIGNATURE_INVALID"
    assert client.post(HOOK, json=event(body="hi")).status_code == 403
    monkeypatch.setattr(get_settings(), "FACEBOOK_VERIFY_TOKEN", "")
    monkeypatch.setattr(get_settings(), "FACEBOOK_APP_SECRET", "")
    assert client.get(HOOK, params={**q, "hub.verify_token": ""}).status_code == 403  # not set up: always refused
    assert hook(client, event(body="hi"), secret="").status_code == 403


def test_inbox_receive_reply_and_window(api, client, fb, engine):
    c = api("cashier")
    first = event(mid="m1", body="Are you open today?")
    assert hook(client, first).json() == {"stored": 1}
    assert hook(client, first).json() == {"stored": 0}  # Facebook repeats calls
    hook(client, event(mid="m2", body="Hello?"))
    hook(client, event(page="OTHER", body="not ours"))
    hook(client, event(message={"mid": "e1", "is_echo": True, "text": "our own"}))
    hook(client, {"object": "page", "entry": [{"id": "PAGE1", "messaging": [{"sender": {"id": "U2"}, "timestamp": "bad", "message": {"mid": "x", "text": "odd"}},
                                                                            event("U3", "m3", None, message={"mid": "m3", "attachments": [{"type": "image"}]})["entry"][0]["messaging"][0]]}]})
    outbox()
    rows = {r["id"]: r for r in c.get("/inbox/conversations").json()}
    assert len(rows) == 2
    conv = next(r for r in rows.values() if r["last_text"] == "Hello?")
    assert conv["unread_count"] == 2 and conv["name"] == "Srey Pov" and conv["can_reply"]
    notes = [n for n in c.get("/notifications").json()["data"] if n["kind"] == "Message"]
    assert len(notes) == 2  # one per chat, not one per message
    assert c.post(f"/inbox/conversations/{conv['id']}/reply", {"text": "  "}).status_code == 422
    r = c.post(f"/inbox/conversations/{conv['id']}/reply", {"text": "Yes, until 22:00"}).json()
    assert r["messages"][-1]["status"] == "Queued" and r["messages"][-1]["sent_by"] and r["unread_count"] == 0
    outbox()
    assert fb["sent"][-1] == {"recipient": {"id": "U1"}, "messaging_type": "RESPONSE", "message": {"text": "Yes, until 22:00"}}
    assert [(x["direction"], x["text"]) for x in c.get(f"/inbox/conversations/{conv['id']}").json()["messages"]] == [("In", "Are you open today?"), ("In", "Hello?"), ("Out", "Yes, until 22:00")]
    fb["status"] = 400
    c.post(f"/inbox/conversations/{conv['id']}/reply", {"text": "again"})
    outbox()
    assert c.get(f"/inbox/conversations/{conv['id']}").json()["messages"][-1]["status"] == "Retrying"
    with engine.begin() as conn:
        conn.execute(text("update page_conversations set last_inbound_at = now() - interval '25 hours'"))
    assert c.post(f"/inbox/conversations/{conv['id']}/reply", {"text": "late"}).json()["error"]["code"] == "MESSAGE_WINDOW_CLOSED"


def test_inbox_permissions(api, client, fb):
    hook(client, event(body="hi"))
    for role in ("waiter", "cook", "auditor", "acct"):
        assert api(role).get("/inbox/conversations").status_code == 403
    for role in ("owner", "gm", "supv", "cashier"):
        assert api(role).get("/inbox/conversations").status_code == 200
