"""Facebook Page inbox: customer messages arrive by webhook, staff answer from RMS.

Facebook only allows answers within 24 hours of the customer's last message (or of opening a link into the chat).
The Page belongs to the whole restaurant, so its inbox is shared by every branch.
"""
import logging
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.dependencies import Ctx
from app.core.exceptions import Conflict, NotFound
from app.integrations import facebook
from app.models import Branch, OutboxEvent, PageConversation, PageMessage, User
from app.services import alerts
from app.services.platform import audit, notify_users, users_with_permission
from app.utils.timeutil import utcnow

log = logging.getLogger("rms.inbox")
WINDOW = timedelta(hours=24)
PERMISSION = "inbox.use"


def can_reply(c: PageConversation) -> bool:
    return c.last_inbound_at is not None and utcnow() < c.last_inbound_at + WINDOW


# ---------------------------------------------------------------- webhook
def receive(db: Session, payload: dict) -> int:
    """Stores the events of one webhook call. Each event stands alone, so one odd event can't lose the others."""
    if not isinstance(payload, dict) or payload.get("object") != "page":
        return 0
    page_id = get_settings().FACEBOOK_PAGE_ID.strip()
    n = 0
    for entry in payload.get("entry") or []:
        if page_id and str(entry.get("id")) != page_id:
            continue
        for ev in entry.get("messaging") or []:
            try:
                with db.begin_nested():
                    n += _event(db, ev)
            except Exception:  # noqa: BLE001
                log.exception("facebook event could not be stored")
    return n


def _event(db: Session, ev: dict) -> int:
    msg, postback = ev.get("message") or {}, ev.get("postback") or {}
    referral = ev.get("referral") or postback.get("referral") or msg.get("referral") or {}
    psid = str((ev.get("sender") or {}).get("id") or "")
    if not psid or msg.get("is_echo") or not (msg or postback or referral):
        return 0  # echoes are our own messages; reads and deliveries aren't used
    now = utcnow()
    at = min(datetime.fromtimestamp(int(ev.get("timestamp") or now.timestamp() * 1000) / 1000, timezone.utc), now)
    created = db.execute(insert(PageConversation).values(psid=psid).on_conflict_do_nothing(index_elements=["psid"]).returning(PageConversation.id)).scalar()
    conv = db.scalar(select(PageConversation).where(PageConversation.psid == psid).with_for_update())
    text = str(msg.get("text") or postback.get("title") or "").replace("\x00", "").strip()
    kinds = [str(a.get("type") or "file")[:20] for a in msg.get("attachments") or []]
    if text or kinds:
        mid = str(msg.get("mid") or postback.get("mid") or "")[:255] or None
        stored = db.execute(insert(PageMessage).values(conversation_id=conv.id, direction="In", text=text or None, attachments=kinds, mid=mid, created_at=at)
                            .on_conflict_do_nothing(index_elements=["mid"]).returning(PageMessage.id)).scalar()
        if stored is None:
            return 0  # Facebook repeats a call it thinks failed
        conv.unread_count += 1
        conv.last_text = (text or f"[{kinds[0]}]")[:200]
        conv.last_message_at = max(conv.last_message_at, at)
        if conv.unread_count == 1:
            _notify(db, conv)
    conv.last_inbound_at = max(conv.last_inbound_at or at, at)
    if created:
        alerts.queue(db, None, "messenger.profile", {"conversation_id": str(conv.id)})
    db.flush()
    ref = str(referral.get("ref") or "")
    if ref.startswith("o_"):
        answer = alerts.subscribe(db, "Messenger", psid, ref)
        _send(db, conv, answer, "reply", None, None, None, reply=True)
    return 1


def _notify(db: Session, conv: PageConversation) -> None:
    """In-app notice when a chat goes from read to unread, not for every line someone types."""
    people = {u for b in db.scalars(select(Branch.id).where(Branch.is_active)) for u in users_with_permission(db, b, PERMISSION)}
    notify_users(db, list(people), None, "Message", f"New Facebook message from {conv.name or 'a customer'}", conv.last_text or "", f"/inbox?c={conv.id}")


# ---------------------------------------------------------------- sending
def _send(db: Session, conv: PageConversation, text: str, purpose: str, branch_id, user_id, dedupe: str | None, reply: bool) -> PageMessage | None:
    outbox_id = alerts.queue(db, branch_id, "messenger.message", {"psid": conv.psid, "text": text, "purpose": purpose, "reply": reply}, dedupe)
    if outbox_id is None:
        return None
    m = PageMessage(conversation_id=conv.id, direction="Out", text=text, attachments=[], outbox_id=outbox_id, sent_by=user_id, created_at=utcnow())
    db.add(m)
    conv.last_text, conv.last_message_at = text[:200], utcnow()
    db.flush()
    return m


def send_update(db: Session, psid: str, branch_id, text: str, purpose: str, dedupe: str) -> None:
    """An order update. Skipped once Facebook's 24 hours are over; the tracking page still shows the status."""
    conv = db.scalar(select(PageConversation).where(PageConversation.psid == psid).with_for_update())
    if conv is not None and can_reply(conv):
        _send(db, conv, text, purpose, branch_id, None, dedupe, reply=False)


def deliver(db: Session, event: OutboxEvent) -> str:
    page = facebook.get_page()
    if page is None:
        return "Logged"
    p = event.payload
    mid = page.send(p["psid"], p["text"], bool(p.get("reply")))
    m = db.scalar(select(PageMessage).where(PageMessage.outbox_id == event.id))
    if m is not None:
        m.mid = mid
    return "Sent"


def fetch_name(db: Session, event: OutboxEvent) -> None:
    """Best effort: Facebook only gives names to apps approved for it, so a refusal isn't an error to retry."""
    page = facebook.get_page()
    conv = db.get(PageConversation, uuid.UUID(event.payload["conversation_id"]))
    if page is None or conv is None:
        return
    try:
        conv.name = (page.name(conv.psid) or "")[:160] or None
    except facebook.FacebookError as e:
        log.info("facebook name not available: %s", e)


# ---------------------------------------------------------------- staff side
def _get(ctx: Ctx, conversation_id: uuid.UUID, lock: bool = False) -> PageConversation:
    c = ctx.db.get(PageConversation, conversation_id, with_for_update=lock or None)
    if c is None:
        raise NotFound("Conversation")
    return c


def _out(c: PageConversation) -> dict:
    return {"id": c.id, "name": c.name, "last_text": c.last_text, "last_message_at": c.last_message_at, "unread_count": c.unread_count, "can_reply": can_reply(c),
            "reply_until": c.last_inbound_at + WINDOW if c.last_inbound_at else None}


def conversations(ctx: Ctx) -> list[dict]:
    return [_out(c) for c in ctx.db.scalars(select(PageConversation).where(PageConversation.last_text.is_not(None)).order_by(PageConversation.last_message_at.desc()).limit(200))]


def thread(ctx: Ctx, conversation_id: uuid.UUID) -> dict:
    from app.services.messages import email_status
    from app.workers.celery_app import MAX_ATTEMPTS

    c = _get(ctx, conversation_id)
    rows = ctx.db.execute(select(PageMessage, OutboxEvent, User.full_name).outerjoin(OutboxEvent, OutboxEvent.id == PageMessage.outbox_id)
                          .outerjoin(User, User.id == PageMessage.sent_by).where(PageMessage.conversation_id == c.id)
                          .order_by(PageMessage.created_at.desc(), PageMessage.id.desc()).limit(200)).all()
    return {**_out(c), "messages": [{"id": m.id, "direction": m.direction, "text": m.text, "attachments": m.attachments, "created_at": m.created_at, "sent_by": name,
                                     "status": email_status(e, MAX_ATTEMPTS) if e else None} for m, e, name in reversed(rows)]}


def mark_read(ctx: Ctx, conversation_id: uuid.UUID) -> None:
    _get(ctx, conversation_id, lock=True).unread_count = 0


def reply(ctx: Ctx, conversation_id: uuid.UUID, text: str) -> dict:
    c = _get(ctx, conversation_id, lock=True)
    if not can_reply(c):
        raise Conflict("MESSAGE_WINDOW_CLOSED", "Facebook only allows a reply within 24 hours of the customer's last message.")
    m = _send(ctx.db, c, text, "staff_reply", ctx.branch_id, ctx.user_id, None, reply=True)
    c.unread_count = 0
    audit(ctx.db, ctx, "inbox.reply", "PageConversation", c.id, after={"message_id": m.id})
    return thread(ctx, conversation_id)
