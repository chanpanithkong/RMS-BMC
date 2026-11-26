"""PIN sign-in: username and PIN, no registered device needed; wrong PINs share the password lockout."""
from tests.conftest import PASSWORD

URL = "/api/v1/auth/pin-login"


def test_pin_signs_in_without_a_device(client):
    r = client.post(URL, json={"username": "cashier", "pin": "2468"})
    assert r.status_code == 200, r.text
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {r.json()['access_token']}"}).json()
    assert me["username"] == "cashier"


def test_wrong_pin_is_generic_and_user_without_pin_is_refused(client):
    for body in ({"username": "cashier", "pin": "0000"}, {"username": "ghost", "pin": "1234"}, {"username": "admin", "pin": "1234"}):
        r = client.post(URL, json=body)
        assert r.status_code == 401 and r.json()["error"]["code"] == "INVALID_PIN"


def test_wrong_pins_lock_the_account_for_password_too(client):
    for _ in range(5):
        assert client.post(URL, json={"username": "waiter", "pin": "0000"}).status_code == 401
    assert client.post(URL, json={"username": "waiter", "pin": "8642"}).json()["error"]["code"] == "ACCOUNT_LOCKED"
    assert client.post("/api/v1/auth/login", json={"username": "waiter", "password": PASSWORD}).status_code == 423


def test_optional_device_token_is_still_checked(client, api):
    token = api("owner").post("/devices", {"name": "Front POS", "kind": "POS"}).json()["device_token"]
    assert client.post(URL, json={"device_token": token, "username": "cashier", "pin": "2468"}).status_code == 200
    r = client.post(URL, json={"device_token": "not-a-real-device-token", "username": "cashier", "pin": "2468"})
    assert r.status_code == 401 and r.json()["error"]["code"] == "DEVICE_NOT_ALLOWED"
