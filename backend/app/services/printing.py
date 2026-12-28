"""Kitchen printing (FR-KDS-012, FR-CFG-015): network printers, and USB printers through ops/print_agent.py.

A station prints every ticket (print_always), or only while its screen is offline. Jobs are rows, so nothing is lost
while a printer is off; the worker sends them and tells kitchen managers when a printer stops working.
"""
import hashlib
import ipaddress
import logging
import secrets
import socket
import uuid
from datetime import timedelta

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.dependencies import Ctx
from app.core.exceptions import BusinessRuleError, NotFound
from app.models import Branch, KitchenStation, KitchenTicket, KitchenTicketItem, Order, OrderItem, Printer, PrintJob, RestaurantTable
from app.services.platform import get_setting, notify_permission
from app.utils.timeutil import utcnow

log = logging.getLogger("rms.printing")
MAX_ATTEMPTS = 20  # about ten minutes, long enough to change the paper
OLD = timedelta(hours=2)  # older tickets are not worth printing any more
SENT_STATES = ("Sent", "InPreparation")
VOID, MOVED = "បោះបង់ / CANCELLED", "ប្តូរតុ / MOVED TO"


class PrinterError(Exception):
    pass


def check_address(host: str | None, port: int) -> str:
    """Printers are on the restaurant's own network; the server must not be pointed at anything else."""
    try:
        ip = ipaddress.ip_address((host or "").strip())
    except ValueError:
        raise BusinessRuleError("PRINTER_ADDRESS", "Enter the printer's IP address, for example 192.168.1.50.") from None
    if not ip.is_private or ip.is_link_local or ip.is_unspecified:
        raise BusinessRuleError("PRINTER_ADDRESS", "The printer must be on your own network.")
    if not 9100 <= port <= 9199:
        raise BusinessRuleError("PRINTER_ADDRESS", "Receipt printers use port 9100 to 9199.")
    return str(ip)


# ---------------------------------------------------------------- what is printed
def _where(db: Session, order: Order) -> str:
    if order.table_id:
        return f"តុ / Table {db.get(RestaurantTable, order.table_id).table_code}"
    if order.table_tag:
        return f"តុ / Table {order.table_tag}"
    kind = {"Takeaway": "ខ្ចប់ / Takeaway", "Delivery": "ដឹកជញ្ជូន / Delivery"}.get(order.order_type, order.order_type)
    return f"{kind} {order.pickup_name or order.customer_name or ''}".strip()


def slip(db: Session, order: Order, station: str, rows: list[tuple[OrderItem, object]], heading: str | None = None, ticket_no: int | None = None) -> dict:
    import zoneinfo

    branch = db.get(Branch, order.branch_id)
    now = utcnow().astimezone(zoneinfo.ZoneInfo(branch.timezone))
    lines: list[dict] = []
    if heading:
        lines.append({"text": heading, "size": 40, "bold": True, "align": "center", "invert": True})
    lines += [{"text": _where(db, order), "size": 44, "bold": True}, {"text": f"#{order.order_no}" + (f" · {station}-{ticket_no}" if ticket_no else f" · {station}"), "size": 28},
              {"text": now.strftime("%d/%m/%Y %H:%M"), "size": 24}, {"rule": True}]
    for item, quantity in rows:
        variant = f" ({item.variant_name_snapshot})" if item.variant_name_snapshot not in (None, "", "Regular") else ""
        lines.append({"text": f"{quantity.normalize():f} × {item.item_name_km_snapshot or item.item_name_en_snapshot}{variant}", "size": 36, "bold": True})
        if item.item_name_km_snapshot:
            lines.append({"text": item.item_name_en_snapshot, "size": 26, "indent": 40})
        lines += [{"text": f"+ {m.name_snapshot}", "size": 28, "indent": 40} for m in item.modifiers]
        if item.note:
            lines.append({"text": f"{'!! ' if item.is_allergy else ''}{item.note}", "size": 30, "bold": True, "indent": 40, "invert": bool(item.is_allergy)})
    if order.note:
        lines += [{"rule": True}, {"text": order.note, "size": 28}]
    return {"lines": lines}


def _queue(db: Session, printer: Printer, kind: str, title: str, content: dict, ticket_id: uuid.UUID | None = None) -> PrintJob:
    job = PrintJob(branch_id=printer.branch_id, printer_id=printer.id, ticket_id=ticket_id, kind=kind, title=title[:120], content=content, status="Queued", attempts=0)
    db.add(job)
    db.flush()
    return job


def _printer(db: Session, branch_id: uuid.UUID, station_code: str | None) -> Printer | None:
    s = db.scalar(select(KitchenStation).where(KitchenStation.branch_id == branch_id, KitchenStation.code == station_code)) if station_code else None
    p = db.get(Printer, s.printer_id) if s and s.printer_id else None
    return p if p and p.is_active else None


def print_ticket(db: Session, ticket: KitchenTicket, kind: str = "Ticket") -> PrintJob | None:
    printer = _printer(db, ticket.branch_id, ticket.station_code)
    if printer is None:
        return None
    order = db.get(Order, ticket.order_id)
    rows = [(i, i.quantity) for i in (db.get(OrderItem, ti.order_item_id) for ti in ticket.items) if i.item_status != "Cancelled"]
    ticket.printed_at = utcnow()
    if not rows:
        return None
    heading = "បោះពុម្ពឡើងវិញ / REPRINT" if kind == "Reprint" else "បន្ថែម / ADDED" if ticket.ticket_type == "Addition" else None
    return _queue(db, printer, kind, f"{order.order_no} · {ticket.station_code}", slip(db, order, ticket.station_code, rows, heading, ticket.ticket_no), ticket.id)


def on_change(ctx: Ctx, order: Order, items: list[OrderItem], kind: str, heading: str) -> None:
    """The kitchen works from paper for these items, so it needs paper about the change too (a cancelled or moved item)."""
    db = ctx.db
    by_station: dict[str, list[OrderItem]] = {}
    for i in items:
        printed = i.station_code and db.scalar(select(KitchenTicket.id).join(KitchenTicketItem, KitchenTicketItem.ticket_id == KitchenTicket.id)
                                               .where(KitchenTicketItem.order_item_id == i.id, KitchenTicket.printed_at.is_not(None)).limit(1))
        if printed:
            by_station.setdefault(i.station_code, []).append(i)
    for code, group in by_station.items():
        if printer := _printer(db, ctx.branch_id, code):
            _queue(db, printer, kind, f"{order.order_no} · {code}", slip(db, order, code, [(i, i.quantity) for i in group], heading))


def screen_offline(station: KitchenStation, limit: int) -> bool:
    return station.screen_seen_at is None or utcnow() - station.screen_seen_at > timedelta(seconds=limit)


def queue_due(db: Session) -> int:
    """Tickets the kitchen can't see: the station prints always, or its screen has been silent for too long (AT-KDS-04)."""
    n = 0
    stations = db.scalars(select(KitchenStation).join(Printer, Printer.id == KitchenStation.printer_id).where(KitchenStation.is_active, Printer.is_active)).all()
    for s in stations:
        if not s.print_always and not screen_offline(s, int(get_setting(db, "kitchen", s.branch_id).get("printer_fallback_seconds", 15))):
            continue
        open_items = select(KitchenTicketItem.ticket_id).join(OrderItem, OrderItem.id == KitchenTicketItem.order_item_id).where(OrderItem.item_status.in_(SENT_STATES))
        for t in db.scalars(select(KitchenTicket).where(KitchenTicket.branch_id == s.branch_id, KitchenTicket.station_code == s.code, KitchenTicket.printed_at.is_(None),
                                                       KitchenTicket.bumped_at.is_(None), KitchenTicket.ticket_type.in_(("New", "Addition")), KitchenTicket.created_at > utcnow() - OLD,
                                                       KitchenTicket.id.in_(open_items)).order_by(KitchenTicket.created_at).with_for_update(skip_locked=True)).all():
            n += print_ticket(db, t) is not None
    db.flush()
    return n


# ---------------------------------------------------------------- sending
def send_raw(host: str, port: int, data: bytes, timeout: float = 5) -> None:
    try:
        with socket.create_connection((host, port), timeout=timeout) as s:
            s.sendall(b"\x10\x04\x04")  # ask about the paper; printers that don't answer are simply used
            s.settimeout(1)
            try:
                status = s.recv(1)
            except TimeoutError:
                status = b""
            if status and status[0] & 0x60:
                raise PrinterError("The printer is out of paper.")
            s.settimeout(timeout)
            s.sendall(data)
    except OSError as e:
        raise PrinterError("The printer doesn't answer. Check that it is on and connected.") from e


def finish(db: Session, job: PrintJob, error: str | None) -> None:
    printer = db.get(Printer, job.printer_id)
    if error is None:
        job.status, job.done_at, job.error = "Done", utcnow(), None
        printer.last_ok_at, printer.last_error = utcnow(), None
        return
    job.attempts += 1
    job.error = error[:500]
    if job.kind == "Test" or job.attempts >= MAX_ATTEMPTS:
        job.status = "Failed"
    job.next_attempt_at = utcnow() + timedelta(seconds=min(5 * job.attempts, 40))
    if printer.last_error is None and job.kind != "Test":  # one alert per outage, not one per ticket
        notify_permission(db, printer.branch_id, "kitchen.manage", "Kitchen", f"Printer {printer.name} isn't working", f"{job.error} Kitchen tickets are waiting.", "/settings?tab=stations")
    printer.last_error = job.error


def deliver_due(db: Session) -> int:
    """Send waiting jobs to network printers, oldest first. One failure stops that printer until its next turn."""
    from app.services.print_layout import escpos

    n = 0
    for p in db.scalars(select(Printer).where(Printer.connection == "Network", Printer.is_active)).all():
        while job := db.scalar(select(PrintJob).where(PrintJob.printer_id == p.id, PrintJob.status == "Queued").order_by(PrintJob.created_at, PrintJob.id).limit(1).with_for_update(skip_locked=True)):
            if job.next_attempt_at > utcnow():
                break
            error = None
            try:
                send_raw(p.host, p.port, escpos(job.content, p.paper_width, p.copies))
            except PrinterError as e:
                error = str(e)
            finish(db, job, error)
            db.commit()
            if error:
                break
            n += 1
    return n


def run(db: Session) -> int:
    """One worker turn. The lock keeps two turns from printing the same ticket twice."""
    with db.get_bind().connect() as lock:  # its own connection: the session gives its connection back at every commit
        if not lock.scalar(text("select pg_try_advisory_xact_lock(727001)")):
            return 0
        queue_due(db)
        db.commit()
        return deliver_due(db)


# ---------------------------------------------------------------- print agent (USB)
def new_agent_key(printer: Printer) -> str:
    key = secrets.token_urlsafe(32)
    printer.agent_key_hash = hashlib.sha256(key.encode()).hexdigest()
    return key


def agent_printer(db: Session, key: str) -> Printer:
    p = db.scalar(select(Printer).where(Printer.agent_key_hash == hashlib.sha256(key.encode()).hexdigest(), Printer.connection == "Agent", Printer.is_active)) if key else None
    if p is None:
        raise NotFound("Printer")
    p.last_seen_at = utcnow()
    return p


def agent_jobs(db: Session, printer: Printer) -> list[PrintJob]:
    return list(db.scalars(select(PrintJob).where(PrintJob.printer_id == printer.id, PrintJob.status == "Queued", PrintJob.next_attempt_at <= utcnow())
                           .order_by(PrintJob.created_at, PrintJob.id).limit(5)))
