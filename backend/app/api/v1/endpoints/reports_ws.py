"""Dashboard, reports and the real-time WebSocket."""
import uuid
from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Response, WebSocket, WebSocketDisconnect
from pydantic import BaseModel

from app.core.database import session_factory
from app.core.dependencies import Ctx, authenticate, load_permissions, require
from app.core.exceptions import AppError
from app.core.realtime import hub
from app.services import report_files
from app.services import reports as svc
from app.services.platform import audit

router = APIRouter(tags=["reports"])


class ReportFilters(BaseModel):
    """Optional filters (FR-RPT-022); each report uses the ones that apply to it."""

    user_id: uuid.UUID | None = None
    customer_id: uuid.UUID | None = None
    supplier_id: uuid.UUID | None = None
    station_code: str | None = None
    category: str | None = None
ws_router = APIRouter(tags=["realtime"])


@router.get("/dashboard", summary="Widgets permitted for your role; financial values need report.financial.view (FR-DASH-001)")
def dashboard(ctx: Annotated[Ctx, Depends(require("dashboard.view"))], date_from: date | None = None, date_to: date | None = None,
              trend: Literal["day", "week", "month"] = "day"):
    return svc.dashboard(ctx, date_from, date_to, trend)


@router.get("/reports", summary="Report catalogue filtered by permission")
def catalogue(ctx: Annotated[Ctx, Depends(require("notifications.view"))]):
    return svc.catalogue(ctx)


@router.get("/reports/{report_id}")
def run(report_id: str, ctx: Annotated[Ctx, Depends(require("notifications.view"))], filters: Annotated[ReportFilters, Depends()], date_from: date | None = None,
        date_to: date | None = None):
    return svc.run(ctx, report_id, date_from, date_to, filters.model_dump())


@router.get("/reports/{report_id}/export", summary="Download as CSV, Excel or PDF (audited); lang=km gives Khmer headings (FR-RPT-023)")
def export(report_id: str, ctx: Annotated[Ctx, Depends(require("report.export"))], filters: Annotated[ReportFilters, Depends()],
           format: Literal["csv", "xlsx", "pdf"] = "csv", lang: Literal["en", "km"] = "en", date_from: date | None = None, date_to: date | None = None):
    data = svc.run(ctx, report_id, date_from, date_to, filters.model_dump())
    content = report_files.render(ctx.db, data, format, lang, ctx.branch)
    audit(ctx.db, ctx, "report.export", "Report", None, after={"report": report_id, "format": format, "from": data["from"], "to": data["to"], "rows": len(data["rows"])})  # FR-RPT-024
    return Response(content, media_type=report_files.MEDIA[format], headers={"Content-Disposition": f'attachment; filename="{report_id}-{data["from"]}-{data["to"]}.{format}"'})


@ws_router.websocket("/ws")
async def websocket(ws: WebSocket, token: str):
    """Connect with ?token=<access token>. Send {"action":"subscribe","topic":"station:<branch_id>:HOT"}.

    Topics: branch:<branch_id>, tables:<branch_id>, station:<branch_id>:<code>, user:<your user id>.
    """
    db = session_factory()()
    try:
        user, _ = authenticate(db, token)
        perms, _ = load_permissions(db, user)
        branches = {str(b.id) for b in user.branches}
        uid = str(user.id)
    except AppError:
        db.close()
        await ws.close(code=4401)
        return
    db.close()
    await ws.accept()
    allowed_prefix = {"branch": "orders.view", "tables": "tables.view", "station": "kitchen.view"}
    try:
        while True:
            msg = await ws.receive_json()
            topic = str(msg.get("topic", ""))
            kind, _, rest = topic.partition(":")
            ok = (kind == "user" and rest == uid) or (kind in allowed_prefix and rest.split(":")[0] in branches and allowed_prefix[kind] in perms)
            if msg.get("action") == "subscribe" and ok:
                hub.subscribe(ws, topic)
                await ws.send_json({"type": "subscribed", "topic": topic})
            else:
                await ws.send_json({"type": "error", "code": "TOPIC_FORBIDDEN", "topic": topic})
    except WebSocketDisconnect:
        pass
    finally:
        hub.unsubscribe_all(ws)


_ = uuid
