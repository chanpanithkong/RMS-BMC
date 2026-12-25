"""Facebook Page messages (Messenger Platform): webhook signature, Send API and sender name.

https://developers.facebook.com/documentation/business-messaging/messenger-platform/webhooks
The access token travels in the Authorization header, never in the address.
"""
import hashlib
import hmac

import httpx

TRANSPORT: httpx.BaseTransport | None = None  # tests inject httpx.MockTransport
GRAPH = "https://graph.facebook.com"
WEBHOOK_FIELDS = "messages,messaging_postbacks,messaging_referrals"


class FacebookError(Exception):
    pass


def signature_ok(app_secret: str, body: bytes, header: str | None) -> bool:
    """X-Hub-Signature-256: 'sha256=' + HMAC-SHA256 of the raw body with the app secret."""
    if not app_secret or not header:
        return False
    expected = "sha256=" + hmac.new(app_secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected.encode(), header.strip().encode())


class FacebookPage:
    def __init__(self, page_id: str, token: str, app_secret: str, version: str, timeout: float = 10.0):
        self.page_id, self._token, self._secret, self.version, self.timeout = page_id, token, app_secret, version, timeout

    def _call(self, method: str, path: str, params: dict | None = None, body: dict | None = None) -> dict:
        proof = hmac.new(self._secret.encode(), self._token.encode(), hashlib.sha256).hexdigest()
        try:
            with httpx.Client(timeout=self.timeout, transport=TRANSPORT) as c:
                r = c.request(method, f"{GRAPH}/{self.version}/{path}", params={**(params or {}), "appsecret_proof": proof}, json=body,
                              headers={"Authorization": f"Bearer {self._token}"})
        except httpx.HTTPError as e:
            raise FacebookError(f"Facebook didn't answer: {type(e).__name__}") from None
        try:
            data = r.json()
        except ValueError:
            data = {}
        data = data if isinstance(data, dict) else {}
        if not 200 <= r.status_code < 300 or "error" in data:
            err = data.get("error") if isinstance(data.get("error"), dict) else {}
            raise FacebookError(f"Facebook returned HTTP {r.status_code}: {str(err.get('message') or '')[:200]} (code {err.get('code')})")
        return data

    def send(self, psid: str, text: str, reply: bool) -> str | None:
        """RESPONSE answers a message, UPDATE is an order update. Both only inside the 24-hour window."""
        data = self._call("POST", f"{self.page_id}/messages", body={"recipient": {"id": psid}, "messaging_type": "RESPONSE" if reply else "UPDATE",
                                                                    "message": {"text": text[:2000]}})
        return data.get("message_id")

    def name(self, psid: str) -> str | None:
        d = self._call("GET", psid, params={"fields": "first_name,last_name"})
        return " ".join(x for x in (d.get("first_name"), d.get("last_name")) if x) or None

    def setup(self) -> None:
        """Subscribe the app to the Page's messages and add the Get Started button (needed for links into new chats)."""
        self._call("POST", f"{self.page_id}/subscribed_apps", params={"subscribed_fields": WEBHOOK_FIELDS})
        self._call("POST", "me/messenger_profile", body={"get_started": {"payload": "GET_STARTED"}})


def get_page() -> FacebookPage | None:
    from app.core.config import get_settings

    s = get_settings()
    if s.FACEBOOK_PAGE_ID and s.FACEBOOK_PAGE_TOKEN and s.FACEBOOK_APP_SECRET:
        return FacebookPage(s.FACEBOOK_PAGE_ID.strip(), s.FACEBOOK_PAGE_TOKEN.strip(), s.FACEBOOK_APP_SECRET.strip(), s.FACEBOOK_GRAPH_VERSION.strip())
    return None
