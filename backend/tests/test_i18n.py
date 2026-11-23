"""Khmer server messages: Accept-Language km translates errors, English stays the default, every message has a translation."""
from tests.helpers import line, menu


def test_errors_follow_the_requested_language(api):
    c = api("cashier")
    m = menu(c)
    o = c.post("/orders", {"order_type": "Takeaway", "pickup_name": "K", "items": [line(m, "DR-03")]}, idem=True).json()
    en = c.post(f"/orders/{o['id']}/send", idem=True).json()["error"]
    km = c.post(f"/orders/{o['id']}/send", idem=True, headers={"Accept-Language": "km-KH,km;q=0.9"}).json()["error"]
    assert en["code"] == km["code"] == "PAYMENT_REQUIRED_FIRST"
    assert en["message"] == "Takeaway orders are paid before they go to the kitchen."
    assert km["message"] == "ការកុម្ម៉ង់ ខ្ចប់យកទៅ ត្រូវបង់ប្រាក់ មុនពេលបញ្ជូនទៅផ្ទះបាយ។"
    assert c.get("/orders/00000000-0000-0000-0000-000000000000", headers={"Accept-Language": "km"}).json()["error"]["message"] == "រកមិនឃើញការកុម្ម៉ង់ទេ។"
    assert api("waiter").get("/settings/orders", headers={"Accept-Language": "km"}).json()["error"]["message"].startswith("តួនាទីរបស់អ្នក")


def test_save_my_language(api):
    c = api("cashier")
    assert c.get("/auth/me").json()["preferred_language"] == "en"
    assert c.put("/auth/me/language", {"preferred_language": "km"}).status_code == 200
    assert c.get("/auth/me").json()["preferred_language"] == "km"
    assert c.put("/auth/me/language", {"preferred_language": "fr"}).status_code == 422


def test_every_server_message_has_a_khmer_translation():
    from app.i18n.km import MESSAGES
    from scripts.i18n_messages import collect

    missing = sorted(m for m in collect() if m not in MESSAGES)
    assert not missing, "Add Khmer for: " + " | ".join(missing[:10])
