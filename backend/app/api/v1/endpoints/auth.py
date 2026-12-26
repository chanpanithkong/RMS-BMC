from typing import Annotated, Literal

from pydantic import BaseModel

from fastapi import APIRouter, Header, Request, Response
from sqlalchemy import select

from app.core.config import get_settings
from app.core.dependencies import CurrentCtx, DbSession
from app.core.exceptions import Unauthorized
from app.models import OutboxEvent, User
from app.schemas.common import Message
from app.schemas.identity import ApprovalIn, ApprovalOut, ChangePasswordIn, ForgotPasswordIn, LoginIn, MeOut, PinLoginIn, RefreshIn, ResetPasswordIn, TokenOut
from app.services import auth as svc
from app.services.platform import grant_approval

router = APIRouter(prefix="/auth", tags=["auth"])


# The web app and the waiter tablet are served from one address, so each needs its own cookie: with a shared one,
# signing in or refreshing in one app would take over or end the session of the other.
ClientApp = Annotated[Literal["web", "tablet"], Header(alias="X-Client-App")]


def _cookie_name(app: str) -> str:
    name = get_settings().REFRESH_COOKIE_NAME
    return name if app == "web" else f"{name}_{app}"


def _set_refresh_cookie(response: Response, token: str, app: str) -> None:
    s = get_settings()
    response.set_cookie(_cookie_name(app), token, httponly=True, secure=s.APP_ENV not in ("development", "test"), samesite="strict",
                        max_age=s.REFRESH_TOKEN_EXPIRE_DAYS * 86400, path="/api/v1/auth")


def _client(request: Request) -> tuple[str | None, str | None]:
    return (request.client.host if request.client else None), request.headers.get("user-agent")


@router.post("/login", response_model=TokenOut, summary="Sign in with username or email and password")
def login(body: LoginIn, request: Request, response: Response, db: DbSession, client_app: ClientApp = "web"):
    ip, ua = _client(request)
    result = svc.login(db, body.username, body.password, ip, ua)
    _set_refresh_cookie(response, result.pop("refresh_token"), client_app)
    return result


@router.post("/pin-login", response_model=TokenOut, summary="Quick user switch by username and PIN (device token optional)")
def pin_login(body: PinLoginIn, request: Request, response: Response, db: DbSession, client_app: ClientApp = "web"):
    result = svc.pin_login(db, body.device_token, body.username, body.pin, _client(request)[0])
    _set_refresh_cookie(response, result.pop("refresh_token"), client_app)
    return result


@router.post("/refresh", response_model=TokenOut, summary="Rotate the refresh token (HttpOnly cookie) and get a new access token")
def refresh(request: Request, response: Response, db: DbSession, body: RefreshIn | None = None,
            client_app: ClientApp = "web"):
    token = (body.refresh_token if body else None) or request.cookies.get(_cookie_name(client_app))
    if not token:
        raise Unauthorized("Sign in again.", code="REFRESH_MISSING")
    ip, ua = _client(request)
    result = svc.refresh(db, token, ip, ua)
    _set_refresh_cookie(response, result.pop("refresh_token"), client_app)
    return result


@router.post("/logout", response_model=Message)
def logout(ctx: CurrentCtx, response: Response, client_app: ClientApp = "web"):
    svc.logout(ctx.db, ctx.session_id, ctx.user, ctx.ip)
    response.delete_cookie(_cookie_name(client_app), path="/api/v1/auth")
    return {"message": "Signed out."}


@router.get("/me", response_model=MeOut)
def me(ctx: CurrentCtx):
    u = ctx.user
    return {"id": u.id, "username": u.username, "full_name": u.full_name, "email": u.email, "preferred_language": u.preferred_language, "roles": u.roles,
            "permissions": sorted(ctx.permissions), "limits": {k: str(v) for k, v in ctx._limits.items()}, "branches": [b for b in u.branches if b.is_active],
            "current_branch": ctx.branch, "business_date": ctx.business_date().isoformat(), "must_change_password": u.must_change_password,
            "restaurant": _restaurant_names(ctx)}


def _restaurant_names(ctx) -> dict:
    from app.models import Restaurant

    r = ctx.db.get(Restaurant, ctx.branch.restaurant_id)
    return {"name_en": r.name_en, "name_km": r.name_km} if r else {}


class LanguageIn(BaseModel):
    preferred_language: Literal["en", "km"]


@router.put("/me/language", response_model=Message, summary="Save my interface language (English or Khmer)")
def set_my_language(body: LanguageIn, ctx: CurrentCtx):
    from app.services.platform import audit

    before = ctx.user.preferred_language
    ctx.user.preferred_language = body.preferred_language
    audit(ctx.db, ctx, "user.language", "User", ctx.user_id, before={"preferred_language": before}, after={"preferred_language": body.preferred_language})
    return {"message": "Saved."}


@router.post("/password/change", response_model=Message)
def change_password(body: ChangePasswordIn, ctx: CurrentCtx):
    svc.change_password(ctx.db, ctx.user, body.current_password, body.new_password)
    return {"message": "Password changed."}


@router.post("/password/forgot", response_model=Message, summary="Always returns the same message (no account enumeration)")
def forgot_password(body: ForgotPasswordIn, db: DbSession):
    token = svc.forgot_password(db, body.email_or_username)
    if token:
        user = db.scalar(select(User).where((User.email.ilike(body.email_or_username)) | (User.username.ilike(body.email_or_username))))
        db.add(OutboxEvent(event_type="email.password_reset", topic="email", payload={"user_id": str(user.id), "email": user.email, "token": token}))
    return {"message": "If the account exists, a reset link has been sent."}


@router.post("/password/reset", response_model=Message)
def reset_password(body: ResetPasswordIn, db: DbSession):
    svc.reset_password(db, body.token, body.new_password)
    return {"message": "Password updated. Sign in with your new password."}


approvals = APIRouter(prefix="/approvals", tags=["approvals"])


@approvals.post("", response_model=ApprovalOut, status_code=201, summary="Manager approval on the requesting device; returns a single-use token")
def create_approval(body: ApprovalIn, ctx: CurrentCtx):
    a = grant_approval(ctx, body.action, body.approver_username, body.approver_secret, body.amount, body.target_id, body.reason)
    return {"approval_id": a.id, "expires_at": a.expires_at, "approver": body.approver_username}
