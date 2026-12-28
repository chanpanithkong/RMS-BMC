"""Printers, print jobs and the print agent (FR-CFG-015, FR-KDS-012)."""
import base64
import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel, Field
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import Ctx, require, require_any
from app.core.exceptions import BusinessRuleError, Conflict, NotFound
from app.models import KitchenStation, KitchenTicket, Printer, PrintJob
from app.schemas.common import Strict
from app.services import printing as svc
from app.services.platform import audit, get_setting
from app.utils.timeutil import utcnow

router = APIRouter(tags=["printing"])
KView = Annotated[Ctx, Depends(require("kitchen.view"))]
Manage = Annotated[Ctx, Depends(require_any("settings.manage", "kitchen.manage"))]
TEST = {"lines": [{"text": "តេស្តបោះពុម្ព / Test print", "size": 40, "bold": True, "align": "center"}, {"rule": True},
                  {"text": "2 × បាយឆាសាច់គោ", "size": 36, "bold": True}, {"text": "Beef fried rice", "size": 26, "indent": 40},
                  {"text": "+ ហឹរតិច / Mild", "size": 28, "indent": 40}, {"rule": True}, {"text": "0123456789  $ ៛", "size": 28}]}


class PrinterIn(Strict):
    name: str = Field(min_length=1, max_length=60)
    connection: Literal["Network", "Agent"] = "Network"
    host: str | None = Field(None, max_length=45)
    port: int = 9100
    paper_width: Literal[58, 80] = 80
    copies: int = Field(1, ge=1, le=5)
    is_active: bool = True


class PrinterOut(BaseModel):
    id: uuid.UUID
    name: str
    connection: str
    host: str | None
    port: int
    paper_width: int
    copies: int
    is_active: bool
    status: Literal["Ready", "Problem", "Not tested", "Off"]
    last_ok_at: datetime | None
    last_seen_at: datetime | None
    last_error: str | None
    waiting: int
    has_agent_key: bool


def _out(ctx: Ctx, p: Printer) -> dict:
    waiting = ctx.db.scalar(select(func.count()).select_from(PrintJob).where(PrintJob.printer_id == p.id, PrintJob.status == "Queued"))
    silent = p.connection == "Agent" and (p.last_seen_at is None or (utcnow() - p.last_seen_at).total_seconds() > 30)
    status = "Off" if not p.is_active else "Problem" if p.last_error or (silent and p.agent_key_hash) else "Ready" if p.last_ok_at else "Not tested"
    error = p.last_error or ("The print agent isn't running." if status == "Problem" else None)
    return {**{k: getattr(p, k) for k in ("id", "name", "connection", "host", "port", "paper_width", "copies", "is_active", "last_ok_at", "last_seen_at")},
            "status": status, "last_error": error, "waiting": waiting, "has_agent_key": bool(p.agent_key_hash)}


def _get(ctx: Ctx, printer_id: uuid.UUID) -> Printer:
    p = ctx.db.get(Printer, printer_id)
    if p is None or p.branch_id != ctx.branch_id:
        raise NotFound("Printer")
    return p


def _values(ctx: Ctx, body: PrinterIn, own: uuid.UUID | None = None) -> dict:
    data = body.model_dump()
    data["host"] = svc.check_address(body.host, body.port) if body.connection == "Network" else None
    if ctx.db.scalar(select(Printer.id).where(Printer.branch_id == ctx.branch_id, Printer.name == body.name, Printer.id != own if own else True)):
        raise Conflict("PRINTER_EXISTS", "A printer with this name already exists.")
    return data


@router.get("/printers", response_model=list[PrinterOut])
def printers(ctx: KView):
    return [_out(ctx, p) for p in ctx.db.scalars(select(Printer).where(Printer.branch_id == ctx.branch_id).order_by(Printer.name))]


@router.post("/printers", response_model=PrinterOut, status_code=201)
def add_printer(body: PrinterIn, ctx: Manage):
    p = Printer(branch_id=ctx.branch_id, **_values(ctx, body))
    ctx.db.add(p)
    ctx.db.flush()
    audit(ctx.db, ctx, "settings.printer", "Printer", p.id, after=body.model_dump())
    return _out(ctx, p)


@router.put("/printers/{printer_id}", response_model=PrinterOut)
def change_printer(printer_id: uuid.UUID, body: PrinterIn, ctx: Manage):
    p = _get(ctx, printer_id)
    data = _values(ctx, body, p.id)
    before = {k: getattr(p, k) for k in data}
    for k, v in data.items():
        setattr(p, k, v)
    p.last_error = None
    if p.connection == "Network":
        p.agent_key_hash = None
    ctx.db.flush()
    audit(ctx.db, ctx, "settings.printer", "Printer", p.id, before=before, after=data)
    return _out(ctx, p)


@router.post("/printers/{printer_id}/test", status_code=202, summary="Print a test page with Khmer text")
def test_printer(printer_id: uuid.UUID, ctx: Manage):
    p = _get(ctx, printer_id)
    if not p.is_active:
        raise Conflict("PRINTER_OFF", "This printer is switched off.")
    job = PrintJob(branch_id=p.branch_id, printer_id=p.id, kind="Test", title="Test print", content=TEST, status="Queued", attempts=0)
    ctx.db.add(job)
    ctx.db.flush()
    return {"id": job.id, "status": job.status}


@router.post("/printers/{printer_id}/agent-key", summary="A new key for the print agent; shown once, the old key stops working")
def agent_key(printer_id: uuid.UUID, ctx: Manage):
    p = _get(ctx, printer_id)
    if p.connection != "Agent":
        raise Conflict("NOT_AN_AGENT", "Only printers connected by USB need a print agent.")
    key = svc.new_agent_key(p)
    audit(ctx.db, ctx, "settings.printer_key", "Printer", p.id)
    return {"key": key}


class StationPatch(Strict):
    name: str | None = Field(None, min_length=1, max_length=60)
    warn_minutes: int | None = Field(None, ge=1, le=120)
    critical_minutes: int | None = Field(None, ge=2, le=240)
    is_active: bool | None = None
    printer_id: uuid.UUID | None = None
    print_always: bool | None = None


@router.patch("/kitchen-stations/{station_id}", summary="Change a station: times, printer, and when it prints")
def change_station(station_id: uuid.UUID, body: StationPatch, ctx: Manage):
    s = ctx.db.get(KitchenStation, station_id)
    if s is None or s.branch_id != ctx.branch_id:
        raise NotFound("Station")
    data = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None or k == "printer_id"}
    if data.get("printer_id"):
        _get(ctx, data["printer_id"])
    if data.get("critical_minutes", s.critical_minutes) <= data.get("warn_minutes", s.warn_minutes):
        raise BusinessRuleError("VALIDATION_ERROR", "Critical must be later than warning.")
    before = {k: getattr(s, k) for k in data}
    for k, v in data.items():
        setattr(s, k, v)
    ctx.db.flush()
    audit(ctx.db, ctx, "settings.station", "KitchenStation", s.id, before=before, after=data)
    return {"id": s.id, "code": s.code}


class ScreensIn(Strict):
    station_codes: list[str] = Field(min_length=1, max_length=30)


@router.post("/kitchen/screens/seen", summary="A kitchen screen reports every few seconds that it is on; when it stops, tickets go to the printer")
def screens_seen(body: ScreensIn, ctx: Annotated[Ctx, Depends(require("kitchen.operate"))]):
    ctx.db.execute(update(KitchenStation).where(KitchenStation.branch_id == ctx.branch_id, KitchenStation.code.in_(body.station_codes))
                   .values(screen_seen_at=utcnow(), updated_at=KitchenStation.updated_at).execution_options(synchronize_session=False))
    return {"fallback_seconds": int(get_setting(ctx.db, "kitchen", ctx.branch_id).get("printer_fallback_seconds", 15))}


@router.post("/kitchen/tickets/{ticket_id}/print", status_code=202, summary="Print a ticket again")
def reprint(ticket_id: uuid.UUID, ctx: KView):
    t = ctx.db.get(KitchenTicket, ticket_id)
    if t is None or t.branch_id != ctx.branch_id:
        raise NotFound("Ticket")
    job = svc.print_ticket(ctx.db, t, "Reprint" if t.printed_at else "Ticket")
    if job is None:
        raise Conflict("NO_PRINTER", "This station has no printer, or the ticket has no items left.")
    audit(ctx.db, ctx, "kitchen.ticket_print", "KitchenTicket", t.id)
    return {"id": job.id, "status": job.status}


@router.get("/print-jobs", summary="The latest print jobs")
def jobs(ctx: KView):
    rows = ctx.db.execute(select(PrintJob, Printer.name).join(Printer, Printer.id == PrintJob.printer_id).where(PrintJob.branch_id == ctx.branch_id)
                          .order_by(PrintJob.created_at.desc()).limit(100)).all()
    return [{"id": j.id, "title": j.title, "kind": j.kind, "printer": name, "status": j.status, "attempts": j.attempts, "error": j.error, "created_at": j.created_at,
             "done_at": j.done_at} for j, name in rows]


@router.post("/print-jobs/{job_id}/retry", summary="Try a failed job again")
def retry(job_id: uuid.UUID, ctx: Manage):
    j = ctx.db.get(PrintJob, job_id)
    if j is None or j.branch_id != ctx.branch_id:
        raise NotFound("Print job")
    if j.status != "Failed":
        raise Conflict("NOT_FAILED", "Only failed jobs can be tried again.")
    j.status, j.attempts, j.next_attempt_at = "Queued", 0, utcnow()
    return {"id": j.id, "status": j.status}


# ---------------------------------------------------------------- the agent signs in with its printer's key, not as a user
AgentKey = Annotated[str, Header(alias="X-Print-Key", max_length=100)]


class AgentResult(Strict):
    error: str | None = Field(None, max_length=500)


@router.get("/print-agent/jobs", summary="Waiting jobs for a USB printer, ready to send to it")
def agent_jobs(db: Annotated[Session, Depends(get_db)], key: AgentKey = ""):
    from app.services.print_layout import escpos

    p = svc.agent_printer(db, key)
    return [{"id": j.id, "data": base64.b64encode(escpos(j.content, p.paper_width, p.copies)).decode()} for j in svc.agent_jobs(db, p)]


@router.post("/print-agent/jobs/{job_id}", summary="The agent reports whether the job was printed")
def agent_result(job_id: uuid.UUID, body: AgentResult, db: Annotated[Session, Depends(get_db)], key: AgentKey = ""):
    p = svc.agent_printer(db, key)
    j = db.get(PrintJob, job_id)
    if j is None or j.printer_id != p.id:
        raise NotFound("Print job")
    if j.status == "Queued":
        svc.finish(db, j, body.error)
    return {"status": j.status}
