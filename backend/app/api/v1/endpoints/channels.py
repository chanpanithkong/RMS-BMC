"""Telegram and Facebook: the Facebook webhook, the Page inbox and the alert channels."""
import hmac
import json
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, Request
from fastapi.responses import PlainTextResponse
from pydantic import Field, field_validator

from app.core.config import get_settings
from app.core.dependencies import Ctx, DbSession, require
from app.core.exceptions import AppError, Forbidden
from app.core.ratelimit import limit
from app.integrations.facebook import signature_ok
from app.schemas.common import Strict
from app.services import alerts, inbox

webhook = APIRouter(prefix="/integrations/facebook", tags=["Facebook webhook"])
router = APIRouter(tags=["channels"])
Inbox = Annotated[Ctx, Depends(require("inbox.use"))]
View = Annotated[Ctx, Depends(require("settings.view"))]
Manage = Annotated[Ctx, Depends(require("settings.manage"))]


# ---------------------------------------------------------------- called by Facebook
@webhook.get("/webhook", dependencies=[Depends(limit("facebook-verify", 30))], response_class=PlainTextResponse,
             summary="Facebook checks the address once: answers hub.challenge when the verify token matches")
def verify(mode: Annotated[str, Query(alias="hub.mode")] = "", token: Annotated[str, Query(alias="hub.verify_token")] = "",
           challenge: Annotated[str, Query(alias="hub.challenge", max_length=200)] = ""):
    expected = get_settings().FACEBOOK_VERIFY_TOKEN.strip()
    if mode != "subscribe" or not expected or not hmac.compare_digest(token.encode(), expected.encode()):
        raise Forbidden("The webhook verify token doesn't match.", code="VERIFY_TOKEN_INVALID")
    return PlainTextResponse(challenge)


async def _signed_body(request: Request, x_hub_signature_256: Annotated[str | None, Header()] = None) -> dict:
    body = await request.body()
    if not signature_ok(get_settings().FACEBOOK_APP_SECRET.strip(), body, x_hub_signature_256):
        raise Forbidden("The webhook signature is invalid.", code="SIGNATURE_INVALID")
    try:
        return json.loads(body)
    except ValueError:
        raise AppError("VALIDATION_ERROR", "The webhook body isn't valid JSON.", 400) from None


@webhook.post("/webhook", dependencies=[Depends(limit("facebook", 1200))], summary="Messages sent to the Facebook Page (signed with the app secret)")
def receive(db: DbSession, payload: Annotated[dict, Depends(_signed_body)]):
    return {"stored": inbox.receive(db, payload)}


# ---------------------------------------------------------------- Page inbox
class ReplyIn(Strict):
    text: str = Field(min_length=1, max_length=2000)

    @field_validator("text")
    @classmethod
    def _text(cls, v: str) -> str:
        v = v.replace("\x00", "").strip()
        if not v:
            raise ValueError("Write a message")
        return v


@router.get("/inbox/conversations", summary="Facebook Page chats, newest first (shared by all branches)")
def conversations(ctx: Inbox):
    return inbox.conversations(ctx)


@router.get("/inbox/conversations/{conversation_id}")
def thread(conversation_id: uuid.UUID, ctx: Inbox):
    return inbox.thread(ctx, conversation_id)


@router.post("/inbox/conversations/{conversation_id}/read", status_code=204)
def mark_read(conversation_id: uuid.UUID, ctx: Inbox):
    inbox.mark_read(ctx, conversation_id)


@router.post("/inbox/conversations/{conversation_id}/reply", summary="Answer within 24 hours of the customer's last message")
def reply(conversation_id: uuid.UUID, body: ReplyIn, ctx: Inbox):
    return inbox.reply(ctx, conversation_id, body.text)


# ---------------------------------------------------------------- alert channels
@router.get("/alerts/status", summary="Which channels are set up on the server, and the connected Telegram chat. Never returns keys")
def status(ctx: View):
    return alerts.status(ctx)


@router.post("/alerts/telegram-link", summary="Links that connect a Telegram group or private chat to this branch's alerts (15 minutes)")
def telegram_link(ctx: Manage):
    return alerts.telegram_link(ctx)


@router.post("/alerts/telegram-disconnect", status_code=204)
def telegram_disconnect(ctx: Manage):
    alerts.telegram_disconnect(ctx)


@router.post("/alerts/test", summary="Queue a test message to every staff channel that is on")
def test(ctx: Manage):
    return alerts.send_test(ctx)
