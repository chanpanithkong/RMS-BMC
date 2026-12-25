"""Telegram and email alerts for staff, and order updates for customers on Telegram, Messenger and email.

Everything is queued as outbox events inside the business transaction (a rolled-back order sends nothing) and sent by
the worker with retries; results are in the delivery log. A dedupe key stops the same alert being queued twice.
All of it is off until a manager turns it on under Settings > Alerts ("alerts" settings group, per branch).

Staff destination: a Telegram chat connected with a short-lived link, and/or a list of email addresses.
Customers subscribe themselves by opening the Telegram or Messenger link on their tracking page.
"""
import base64
import hashlib
import hmac
import logging
import os
import re
import time
import uuid
from datetime import datetime, timedelta
from datetime import time as dtime
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.dependencies import Ctx
from app.core.exceptions import BusinessRuleError, NotFound
from app.integrations import facebook, telegram
from app.models import Branch, OnlineOrder, Order, OrderSubscriber, OutboxEvent, RestaurantTable, Setting
from app.services.platform import audit, get_setting
from app.utils.timeutil import business_date_for, utcnow

log = logging.getLogger("rms.alerts")
KEY = "alerts"
LINK_SECONDS = 15 * 60
SUMMARY_WINDOW = timedelta(hours=6)  # a worker that was down still sends the summary this late, not days later
MAX_EMAILS = 20
EMAIL_RX = re.compile(r"[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+")
SUMMARY_KEYS = {"daily_summary", "telegram_enabled", "telegram_chat_id", "email_enabled", "email_recipients"}


def queue(db: Session, branch_id, event_type: str, payload: dict, dedupe_key: str | None = None) -> uuid.UUID | None:
    """Returns the outbox id, or None when this dedupe key was already queued."""
    stmt = insert(OutboxEvent).values(branch_id=branch_id, event_type=event_type, topic=event_type.split(".")[0], payload=payload, dedupe_key=dedupe_key)
    if dedupe_key:
        stmt = stmt.on_conflict_do_nothing(index_elements=["dedupe_key"], index_where=OutboxEvent.dedupe_key.is_not(None))
    return db.execute(stmt.returning(OutboxEvent.id)).scalar()


# ---------------------------------------------------------------- settings
def check_settings(ctx: Ctx, changes: dict, branch_scoped: bool = True) -> None:
    """Called before the settings group is saved."""
    def bad(message: str):
        raise BusinessRuleError("VALIDATION_ERROR", message)

    for k, v in changes.items():
        if k == "summary_hour":
            if isinstance(v, bool) or not isinstance(v, int) or not 0 <= v <= 23:
                bad("The summary hour must be from 0 to 23.")
        elif k == "language":
            if v not in ("English", "Khmer"):
                bad("Choose English or Khmer.")
        elif k == "email_recipients":
            if not isinstance(v, list) or len(v) > MAX_EMAILS or any(not isinstance(e, str) or not EMAIL_RX.fullmatch(e) for e in v):
                bad("Enter up to 20 valid email addresses, separated by commas.")
        elif k in ("telegram_chat_id", "telegram_chat_title", "telegram_linked_at"):
            bad("Connect Telegram with the connection link.")  # never typed by hand: the link proves someone is in that chat
        elif not isinstance(v, bool):
            bad("This setting is either on or off.")
    # The daily summary holds sales figures: only someone who may see them can send them somewhere.
    # A restaurant-wide value can reach a branch that has the summary on, so there only an explicit "off" counts.
    current = get_setting(ctx.db, KEY, ctx.branch_id)["daily_summary"] if branch_scoped else True
    if changes.get("daily_summary", current) and SUMMARY_KEYS & set(changes):
        ctx.require("report.financial.view")


def _save_chat(db: Session, branch_id: uuid.UUID, values: dict) -> Setting:
    row = db.scalar(select(Setting).where(Setting.key == KEY, Setting.branch_id == branch_id).with_for_update())
    if row is None:
        row = Setting(branch_id=branch_id, key=KEY, value={})
        db.add(row)
    row.value = {**(row.value or {}), **values}
    db.flush()
    return row


def status(ctx: Ctx) -> dict:
    s = get_settings()
    bot = telegram.get_bot(timeout=3)
    a = get_setting(ctx.db, KEY, ctx.branch_id)
    return {"telegram": {"configured": bot is not None, "bot_username": bot.username() if bot else None, "connected": bool(a["telegram_chat_id"]),
                         "chat_title": a["telegram_chat_title"]},
            "email": {"configured": bool(os.environ.get("SMTP_HOST"))},
            "facebook": {"configured": facebook.get_page() is not None, "webhook_ready": bool(s.FACEBOOK_VERIFY_TOKEN and s.FACEBOOK_APP_SECRET),
                         "webhook_path": "/api/v1/integrations/facebook/webhook"}}


# ---------------------------------------------------------------- connecting the staff Telegram chat
def _mac(raw: bytes) -> bytes:
    return hmac.new(get_settings().JWT_SECRET_KEY.encode(), b"telegram-link:" + raw, hashlib.sha256).digest()[:16]


def link_code(branch_id: uuid.UUID, now: int | None = None) -> str:
    raw = branch_id.bytes + (now or int(time.time())).to_bytes(5, "big")
    return "s_" + base64.urlsafe_b64encode(raw + _mac(raw)).decode().rstrip("=")  # 52 characters; Telegram allows 64


def _read_code(code: str) -> tuple[uuid.UUID, int] | None:
    try:
        data = base64.urlsafe_b64decode(code[2:] + "=" * (-len(code[2:]) % 4))
    except ValueError:
        return None
    raw, mac = data[:21], data[21:]
    if len(data) != 37 or not hmac.compare_digest(mac, _mac(raw)):
        return None
    issued = int.from_bytes(raw[16:], "big")
    return (uuid.UUID(bytes=raw[:16]), issued) if 0 <= time.time() - issued + 5 <= LINK_SECONDS + 5 else None


def telegram_link(ctx: Ctx) -> dict:
    if get_setting(ctx.db, KEY, ctx.branch_id)["daily_summary"]:
        ctx.require("report.financial.view")
    bot = telegram.get_bot(timeout=5)
    name = bot.username() if bot else None
    if not name:
        raise BusinessRuleError("TELEGRAM_UNAVAILABLE", "Telegram isn't set up, or the bot token isn't accepted.")
    code = link_code(ctx.branch_id)
    audit(ctx.db, ctx, "alerts.telegram_link", "Branch", ctx.branch_id)
    return {"group_url": f"https://t.me/{name}?startgroup={code}", "private_url": f"https://t.me/{name}?start={code}", "expires_in_seconds": LINK_SECONDS}


def telegram_disconnect(ctx: Ctx) -> None:
    row = _save_chat(ctx.db, ctx.branch_id, {"telegram_chat_id": None, "telegram_chat_title": None})
    row.updated_by = ctx.user_id
    audit(ctx.db, ctx, "alerts.telegram_disconnect", "Branch", ctx.branch_id)


def _connect_staff_chat(db: Session, chat: dict, code: str) -> str:
    expired = "This link has expired or was already used. Create a new one in RMS under Settings > Alerts."
    parsed = _read_code(code)
    branch = db.get(Branch, parsed[0]) if parsed else None
    if branch is None:
        return expired
    chat_id = str(chat["id"])
    db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": f"alerts:{branch.id}"})
    cur = get_setting(db, KEY, branch.id)
    if int(cur["telegram_linked_at"] or 0) >= parsed[1] and cur["telegram_chat_id"] != chat_id:
        return expired  # one link connects one chat
    title = str(chat.get("title") or chat.get("first_name") or "Telegram")[:120]
    _save_chat(db, branch.id, {"telegram_chat_id": chat_id, "telegram_chat_title": title, "telegram_linked_at": int(time.time())})
    audit(db, None, "alerts.telegram_connected", "Branch", branch.id, after={"chat": title}, branch_id=branch.id)
    return f"Connected. Alerts for {branch.name_en} will arrive here.\nបានភ្ជាប់។ ការជូនដំណឹងរបស់ {branch.name_km or branch.name_en} នឹងមកដល់ទីនេះ។"


# ---------------------------------------------------------------- staff alerts
def _staff(db: Session, branch_id: uuid.UUID, kind: str, en: str, km: str, dedupe: str | None = None, test: bool = False) -> int:
    """One message to the staff chat and one to each email address. The first line is the email subject."""
    s = get_setting(db, KEY, branch_id)
    if not test and not s.get(kind):
        return 0
    body = km if s["language"] == "Khmer" else en
    n = 0
    if s["telegram_enabled"] and s["telegram_chat_id"]:
        n += queue(db, branch_id, "telegram.message", {"chat_id": s["telegram_chat_id"], "text": body, "purpose": kind, "staff": True},
                   f"{dedupe}:tg" if dedupe else None) is not None
    if s["email_enabled"]:
        for addr in s["email_recipients"]:
            n += queue(db, branch_id, "email.alert", {"email": addr, "subject": body.splitlines()[0], "body": body, "purpose": kind},
                       f"{dedupe}:{hashlib.sha256(addr.lower().encode()).hexdigest()[:16]}" if dedupe else None) is not None
    return n


def send_test(ctx: Ctx) -> dict:
    n = _staff(ctx.db, ctx.branch_id, "test", f"RMS test message – {ctx.branch.name_en}\nAlerts are working.",
               f"សារសាកល្បង RMS – {ctx.branch.name_km or ctx.branch.name_en}\nការជូនដំណឹងដំណើរការល្អ។", test=True)
    if not n:
        raise BusinessRuleError("NO_ALERT_CHANNEL", "Turn on Telegram or email and add where alerts go first.")
    audit(ctx.db, ctx, "alerts.test", "Branch", ctx.branch_id, after={"queued": n})
    return {"queued": n}


def _site() -> str:
    return get_settings().FRONTEND_URL.split(",")[0].rstrip("/")


def new_online_order(db: Session, branch: Branch, order: Order, oo: OnlineOrder) -> None:
    waiting = oo.payment_status == "Pending"
    total = f"{order.grand_total:.2f} {order.currency}"
    _staff(db, branch.id, "new_order",
           f"New online order {order.order_no}\n{branch.name_en}: {oo.fulfilment}, {total}" + ("\nWaiting for online payment" if waiting else "") + f"\n{_site()}/orders/{order.id}",
           f"ការកុម្ម៉ង់អនឡាញថ្មី {order.order_no}\n{branch.name_km or branch.name_en}៖ {'ដឹកជញ្ជូន' if oo.fulfilment == 'Delivery' else 'មកយក'}, {total}"
           + ("\nកំពុងរង់ចាំការទូទាត់អនឡាញ" if waiting else "") + f"\n{_site()}/orders/{order.id}", f"order:{order.id}:new")


def qr_items(db: Session, branch: Branch, order: Order, table: RestaurantTable, confirm: bool) -> None:
    _staff(db, branch.id, "new_order",
           f"QR order {order.order_no}, table {table.table_code}\n{branch.name_en}: " + ("new items to confirm" if confirm else "new items sent to the kitchen") + f"\n{_site()}/orders/{order.id}",
           f"ការកុម្ម៉ង់ QR {order.order_no} តុ {table.table_code}\n{branch.name_km or branch.name_en}៖ " + ("មានមុខម្ហូបថ្មីត្រូវបញ្ជាក់" if confirm else "មុខម្ហូបថ្មីបានបញ្ជូនទៅផ្ទះបាយ")
           + f"\n{_site()}/orders/{order.id}")


def order_ready(db: Session, order: Order, item_count: int) -> None:
    """Once per order; again only when more items were added and those are ready too."""
    branch = db.get(Branch, order.branch_id)
    if order.table_id:
        code = db.get(RestaurantTable, order.table_id).table_code
        en, km = f"table {code}", f"តុ {code}"
    else:
        en = km = order.pickup_name or order.order_type
    _staff(db, order.branch_id, "order_ready", f"Order {order.order_no} is ready\n{branch.name_en}: {en}", f"ការកុម្ម៉ង់ {order.order_no} រួចរាល់\n{branch.name_km or branch.name_en}៖ {km}",
           f"order:{order.id}:ready:{item_count}")


def low_stock(ctx: Ctx, ingredient, on_hand: Decimal) -> None:
    unit = ingredient.stock_uom.code
    _staff(ctx.db, ctx.branch_id, "low_stock",
           f"Low stock: {ingredient.name_en}\n{ctx.branch.name_en}: {on_hand.normalize():f} {unit} left, reorder at {ingredient.reorder_level.normalize():f} {unit}",
           f"ស្តុកជិតអស់៖ {ingredient.name_km or ingredient.name_en}\n{ctx.branch.name_km or ctx.branch.name_en}៖ នៅសល់ {on_hand.normalize():f} {unit} កម្រិតបញ្ជាទិញ {ingredient.reorder_level.normalize():f} {unit}")


def summaries_due(db: Session, now: datetime | None = None) -> int:
    """Worker, every few minutes: the sales summary of each business day, once, at the hour the branch chose.
    An hour up to the day-end time belongs to the night after, so 2 = 02:00, when that business day is nearly over."""
    from app.services import reports
    from app.services.online import system_ctx

    now = now or utcnow()
    n = 0
    for b in db.scalars(select(Branch).where(Branch.is_active)).all():
        s = get_setting(db, KEY, b.id)
        if not s["daily_summary"] or not ((s["telegram_enabled"] and s["telegram_chat_id"]) or (s["email_enabled"] and s["email_recipients"])):
            continue
        at = dtime(int(s["summary_hour"]))
        today = business_date_for(now, b.timezone, b.day_end_time)
        for day in (today - timedelta(days=1), today):
            due = datetime.combine(day + timedelta(days=1 if at <= b.day_end_time else 0), at, ZoneInfo(b.timezone))
            if not due <= now < due + SUMMARY_WINDOW:
                continue
            ctx = system_ctx(db, b)
            f = reports.sales(ctx, day, day)
            o = reports.order_counts(ctx, day, day, f["net_sales"])
            low = reports.stock(ctx)["low_stock_count"]
            top = reports.top_items(ctx, day, day, 3)["by_quantity"]
            best = ", ".join(f"{x['item']} × {x['quantity'].normalize():f}" for x in top) or "–"
            pays = reports.payments_by_method(ctx, day, day)
            by = "\n".join(f"  {p['method']} ({p['currency']}): {p['net_collected_base']:.2f} USD" for p in pays) or "  –"
            n += _staff(db, b.id, "daily_summary",
                        f"Daily sales {day:%d/%m/%Y} – {b.name_en}\nNet sales: {f['net_sales']:.2f} USD\nOrders completed: {o['completed']}, cancelled: {o['cancelled']}, still open: {o['open']}\n"
                        f"Discounts: {f['discounts']:.2f} USD, refunds: {f['refunds']:.2f} USD\nPayments:\n{by}\nBest sellers: {best}\nLow-stock items: {low}",
                        f"ការលក់ប្រចាំថ្ងៃ {day:%d/%m/%Y} – {b.name_km or b.name_en}\nការលក់សុទ្ធ៖ {f['net_sales']:.2f} USD\nការកុម្ម៉ង់បានបញ្ចប់៖ {o['completed']} បានលុបចោល៖ {o['cancelled']} កំពុងបើក៖ {o['open']}\n"
                        f"បញ្ចុះតម្លៃ៖ {f['discounts']:.2f} USD សងប្រាក់វិញ៖ {f['refunds']:.2f} USD\nការទូទាត់៖\n{by}\nលក់ដាច់ជាងគេ៖ {best}\nមុខទំនិញជិតអស់ស្តុក៖ {low}",
                        f"summary:{b.id}:{day}")
    db.flush()
    return n


# ---------------------------------------------------------------- customer order updates
def customer_text(branch: Branch, order: Order, kind: str, reason: str | None = None) -> str:
    """Customers get both languages: RMS doesn't know which one they read."""
    no, en, km = order.order_no, branch.name_en, branch.name_km or branch.name_en
    a, b = {
        "accepted": (f"order {no} is accepted and being prepared.", f"ការកុម្ម៉ង់ {no} ត្រូវបានទទួលយក ហើយកំពុងរៀបចំ។"),
        "rejected": (f"sorry, order {no} couldn't be accepted. {reason or ''}".strip(), f"សូមអភ័យទោស យើងមិនអាចទទួលការកុម្ម៉ង់ {no} បានទេ។"),
        "ready": (f"order {no} is ready for pickup.", f"ការកុម្ម៉ង់ {no} រួចរាល់ហើយ សូមមកយក។"),
        "out_for_delivery": (f"order {no} is on its way.", f"ការកុម្ម៉ង់ {no} កំពុងដឹកជញ្ជូន។"),
    }[kind]
    return f"{en}: {a}\n{km}៖ {b}"


def order_update(db: Session, order: Order, kind: str, link: str | None = None, reason: str | None = None) -> None:
    """Every customer channel for one step of an online order: SMS, email, Telegram and Messenger (each if turned on)."""
    from app.services import inbox, sms

    sms.order_update(db, order, kind, link, reason)
    if order.channel != "Online" or kind == "received":  # nobody can have subscribed yet; the confirmation email is separate
        return
    s = get_setting(db, KEY, order.branch_id)
    branch = db.get(Branch, order.branch_id)
    body = customer_text(branch, order, kind, reason)
    if kind in ("ready", "out_for_delivery") and s["customer_email"]:
        addr = db.scalar(select(OnlineOrder.customer_email).where(OnlineOrder.order_id == order.id))
        if addr:
            queue(db, order.branch_id, "email.alert", {"email": addr, "subject": f"Order {order.order_no} – {branch.name_en}", "body": body, "purpose": f"order.{kind}"},
                  f"order:{order.id}:{kind}:email")
    for sub in db.scalars(select(OrderSubscriber).where(OrderSubscriber.order_id == order.id)).all():
        key = f"order:{order.id}:{kind}:{sub.id}"
        if sub.channel == "Telegram" and s["customer_telegram"]:
            queue(db, order.branch_id, "telegram.message", {"chat_id": sub.address, "text": body, "purpose": f"order.{kind}"}, key)
        elif sub.channel == "Messenger" and s["customer_messenger"]:
            inbox.send_update(db, sub.address, order.branch_id, body, f"order.{kind}", key)


def subscribe_links(db: Session, order: Order, token: str) -> dict:
    """Links shown on the tracking page. The code is the tracking token the customer already holds."""
    out = {"telegram": None, "messenger": None}
    if order.channel != "Online" or order.order_status in ("Completed", "Cancelled"):
        return out
    s = get_setting(db, KEY, order.branch_id)
    if s["customer_telegram"]:
        bot = telegram.get_bot(timeout=3)
        name = bot.username() if bot else None
        out["telegram"] = f"https://t.me/{name}?start=o_{token}" if name else None
    if s["customer_messenger"] and facebook.get_page():
        out["messenger"] = f"https://m.me/{get_settings().FACEBOOK_PAGE_ID.strip()}?ref=o_{token}"
    return out


def subscribe(db: Session, channel: str, address: str, ref: str) -> str:
    """Handles 'o_<tracking token>' from Telegram or Messenger and returns the answer to send."""
    from app.services.online import _by_token, tracking_status

    try:
        order, oo, _ = _by_token(db, ref[2:])
    except NotFound:
        order = None
    if order is None or order.channel != "Online" or not get_setting(db, KEY, order.branch_id)["customer_telegram" if channel == "Telegram" else "customer_messenger"]:
        return "This order link has expired or isn't valid.\nតំណការកុម្ម៉ង់នេះផុតកំណត់ ឬមិនត្រឹមត្រូវ។"
    db.execute(insert(OrderSubscriber).values(order_id=order.id, channel=channel, address=address).on_conflict_do_nothing())
    state = tracking_status(db, order, oo)
    return (f"We'll send updates about order {order.order_no} here. Status now: {state}.\n"
            f"យើងនឹងផ្ញើព័ត៌មានអំពីការកុម្ម៉ង់ {order.order_no} មកទីនេះ។")


# ---------------------------------------------------------------- Telegram messages to the bot
def handle_telegram(db: Session, update: dict) -> str | None:
    """'/start <code>' or '/start@bot <code>' (what Telegram sends after a link is opened). Everything else is ignored."""
    msg = update.get("message") or {}
    chat = msg.get("chat") or {}
    m = re.match(r"^/start(?:@\w+)?(?:\s+([\w-]{1,64}))?\s*$", str(msg.get("text") or ""))
    if not m or "id" not in chat:
        return None
    code, private = m[1] or "", chat.get("type") == "private"
    if code.startswith("s_"):
        return _connect_staff_chat(db, chat, code)
    if code.startswith("o_") and private:
        return subscribe(db, "Telegram", str(chat["id"]), code)
    return "Open the Telegram link on your order page to get updates here.\nបើកតំណ Telegram នៅលើទំព័រការកុម្ម៉ង់របស់អ្នក ដើម្បីទទួលព័ត៌មាននៅទីនេះ។" if private else None


def poll_telegram(db: Session) -> int:
    """Read what people sent the bot. Safe to repeat: updates are only confirmed after they were saved."""
    bot = telegram.get_bot()
    if bot is None:
        return 0
    n, offset = 0, None
    for _ in range(20):
        if not db.scalar(text("SELECT pg_try_advisory_xact_lock(hashtext('rms_telegram_poll'))")):
            break  # another worker is reading; Telegram allows one reader at a time
        batch = bot.updates(offset)
        if not batch:
            break
        for u in batch:
            try:
                with db.begin_nested():
                    answer = handle_telegram(db, u)
                    if answer:
                        queue(db, None, "telegram.message", {"chat_id": str(u["message"]["chat"]["id"]), "text": answer, "purpose": "reply"}, f"tg-update:{u['update_id']}")
                        n += 1
            except Exception:  # noqa: BLE001 - one odd message must not block the rest
                log.exception("telegram update %s failed", u.get("update_id"))
        db.commit()
        offset = max(int(u["update_id"]) for u in batch) + 1
    return n


def deliver_telegram(db: Session, event: OutboxEvent) -> str:
    bot = telegram.get_bot()
    p = event.payload
    if bot is None:
        return "Logged"
    try:
        bot.send(p["chat_id"], p["text"])
    except telegram.TelegramError as e:
        if not e.migrate_to:
            raise
        # The group became a supergroup: keep the new id for this and every later alert.
        old = p["chat_id"]
        for row in db.scalars(select(Setting).where(Setting.key == KEY)):
            if (row.value or {}).get("telegram_chat_id") == old:
                row.value = {**row.value, "telegram_chat_id": e.migrate_to}
        event.payload = {**p, "chat_id": e.migrate_to}
        bot.send(e.migrate_to, p["text"])
    return "Sent"
