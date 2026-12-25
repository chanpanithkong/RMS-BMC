"""Telegram Bot API (https://core.telegram.org/bots/api): sending text and reading what people send the bot.

RMS reads updates with getUpdates (the worker polls), so Telegram needs no public address. The bot token is part of
the request address, so addresses and httpx errors are never logged or stored (see also app/core/logs.py).
"""
import time

import httpx

TRANSPORT: httpx.BaseTransport | None = None  # tests inject httpx.MockTransport
API = "https://api.telegram.org"
_name: dict[str, tuple[float, str | None]] = {}  # token -> (checked at, bot username)


class TelegramError(Exception):
    def __init__(self, message: str, migrate_to: str | None = None):
        super().__init__(message)
        self.migrate_to = migrate_to  # a group that became a supergroup has a new chat id


class TelegramBot:
    def __init__(self, token: str, timeout: float = 10.0):
        self._token, self.timeout = token, timeout

    def _call(self, method: str, body: dict | None = None):
        try:
            with httpx.Client(timeout=self.timeout, transport=TRANSPORT) as c:
                r = c.post(f"{API}/bot{self._token}/{method}", json=body or {})
        except httpx.HTTPError as e:
            raise TelegramError(f"Telegram didn't answer: {type(e).__name__}") from None
        try:
            data = r.json()
        except ValueError:
            data = {}
        if not isinstance(data, dict) or not data.get("ok"):
            data = data if isinstance(data, dict) else {}
            moved = (data.get("parameters") or {}).get("migrate_to_chat_id")
            raise TelegramError(f"Telegram returned HTTP {r.status_code}: {str(data.get('description') or '')[:200]}", str(moved) if moved else None)
        return data.get("result")

    def send(self, chat_id: str, text: str) -> str:
        res = self._call("sendMessage", {"chat_id": chat_id, "text": text[:4096], "link_preview_options": {"is_disabled": True}})
        return str((res or {}).get("message_id", ""))

    def updates(self, offset: int | None = None) -> list[dict]:
        """Asking with offset n confirms every update before n, so Telegram doesn't send those again."""
        return self._call("getUpdates", {"timeout": 0, "allowed_updates": ["message"], **({"offset": offset} if offset is not None else {})}) or []

    def username(self) -> str | None:
        """The bot's @name for links. Remembered; a failure is retried after a minute."""
        at, name = _name.get(self._token, (0.0, None))
        if name or time.monotonic() - at < 60 and at:
            return name
        try:
            name = (self._call("getMe") or {}).get("username")
        except TelegramError:
            name = None
        _name[self._token] = (time.monotonic(), name)
        return name


def get_bot(timeout: float = 10.0) -> TelegramBot | None:
    from app.core.config import get_settings

    token = get_settings().TELEGRAM_BOT_TOKEN.strip()
    return TelegramBot(token, timeout) if token else None
