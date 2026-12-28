"""FR-KDS-012 (AT-KDS-04) and FR-CFG-015: kitchen printing against a fake network printer on this machine."""
import base64
import socket
import threading

import pytest
from sqlalchemy import text

from tests.helpers import line, menu, tables


class FakePrinter:
    """Listens like a real network printer: answers the paper question and keeps what it was sent."""

    def __init__(self):
        self.paper = b"\x12"
        self.jobs: list[bytes] = []
        self.sock = socket.socket()
        for port in range(9100, 9199):
            try:
                self.sock.bind(("127.0.0.1", port))
                break
            except OSError:
                continue
        self.port = self.sock.getsockname()[1]
        self.sock.listen()
        threading.Thread(target=self._serve, daemon=True).start()

    def _serve(self):
        while True:
            try:
                conn, _ = self.sock.accept()
            except OSError:
                return
            with conn:
                data = b""
                if conn.recv(3) == b"\x10\x04\x04":
                    conn.sendall(self.paper)
                while chunk := conn.recv(65536):
                    data += chunk
                if data:
                    self.jobs.append(data)

    def stop(self):
        self.sock.close()


@pytest.fixture
def printer():
    p = FakePrinter()
    yield p
    p.stop()


def work():
    from app.core.database import session_factory
    from app.services.printing import run

    with session_factory()() as db:
        return run(db)


def setup(gm, port, always=False, **extra):
    r = gm.post("/printers", {"name": "Hot kitchen", "host": "127.0.0.1", "port": port, **extra})
    assert r.status_code == 201, r.json()
    hot = next(s for s in gm.get("/kitchen/stations").json() if s["code"] == "HOT")
    assert gm.patch(f"/kitchen-stations/{hot['id']}", {"printer_id": r.json()["id"], "print_always": always}).status_code == 200
    return r.json(), hot


def send(c, m, items, **where):
    o = c.post("/orders", {"order_type": "DineIn", **(where or {"table_tag": "5"}), "items": items}, idem=True).json()
    assert c.post(f"/orders/{o['id']}/send", idem=True).status_code == 200
    return o


def jobs(u):
    return [(j["kind"], j["status"]) for j in reversed(u.get("/print-jobs").json())]


def test_prints_only_while_the_screen_is_off(api, engine, printer):
    gm, c, cook = api("gm"), api("cashier"), api("cook")
    m = menu(c)
    setup(gm, printer.port)
    assert cook.post("/kitchen/screens/seen", {"station_codes": ["HOT"]}).json() == {"fallback_seconds": 15}
    assert api("waiter").post("/kitchen/screens/seen", {"station_codes": ["HOT"]}).status_code == 403  # only real kitchen screens count
    a = send(c, m, [line(m, "RN-01", 1, ("Mild",))])
    assert work() == 0 and printer.jobs == []  # the screen is on
    with engine.begin() as conn:
        conn.execute(text("update kitchen_stations set screen_seen_at = now() - interval '16 seconds'"))
    assert work() == 1 and work() == 0  # printed once
    assert len(printer.jobs) == 1 and printer.jobs[0].startswith(b"\x1b@\x1dv0") and printer.jobs[0].endswith(b"\x1dV\x42\x00")
    # The kitchen has this on paper, so cancelling prints a slip too
    item = c.get(f"/orders/{a['id']}").json()["items"][0]
    assert api("supv").post(f"/orders/{a['id']}/items/{item['id']}/cancel", {"reason": "Changed mind"}).status_code == 200
    assert work() == 1 and jobs(gm) == [("Ticket", "Done"), ("Void", "Done")]
    ticket = next(p for p in gm.get("/printers").json())
    assert ticket["status"] == "Ready" and ticket["waiting"] == 0


def test_always_print_additions_moves_and_reprint(api, printer):
    gm, c, s, cook = api("gm"), api("cashier"), api("supv"), api("cook")
    m, t = menu(c), tables(c)
    setup(gm, printer.port, always=True)
    cook.post("/kitchen/screens/seen", {"station_codes": ["HOT"]})
    o = send(c, m, [line(m, "RN-01", 2, ("Mild",))], table_id=t["A1"]["id"])
    assert work() == 1
    assert s.post(f"/orders/{o['id']}/transfer", {"table_id": t["A2"]["id"]}).status_code == 200
    ticket = cook.get("/kitchen/stations/HOT/open-tickets").json()[0]
    assert cook.post(f"/kitchen/tickets/{ticket['ticket_id']}/print").status_code == 202
    assert work() == 2 and jobs(gm) == [("Ticket", "Done"), ("Move", "Done"), ("Reprint", "Done")]


def test_printer_off_or_out_of_paper_keeps_the_tickets(api, engine, printer):
    gm, c, k = api("gm"), api("cashier"), api("kmgr")
    m = menu(c)
    p, _ = setup(gm, printer.port, always=True)
    printer.paper = b"\x72"  # paper has run out
    send(c, m, [line(m, "RN-01", 1, ("Mild",))])
    send(c, m, [line(m, "RN-01", 1, ("Mild",))])
    soon = "update print_jobs set next_attempt_at = now() - interval '1 second'"
    for _ in range(3):
        assert work() == 0
        with engine.begin() as conn:
            conn.execute(text(soon))
    now = gm.get("/printers").json()[0]
    assert now["status"] == "Problem" and now["last_error"] == "The printer is out of paper." and now["waiting"] == 2
    told = [n for n in k.get("/notifications").json()["data"] if "Printer" in n["title"]]
    assert len(told) == 1  # one alert for the outage, not one per try
    printer.paper = b"\x12"
    assert work() == 2 and len(printer.jobs) == 2 and gm.get("/printers").json()[0]["status"] == "Ready"


def test_test_page_address_rules_and_permissions(api, printer):
    gm = api("gm")
    p, _ = setup(gm, printer.port, copies=2, paper_width=58)
    assert gm.post(f"/printers/{p['id']}/test").status_code == 202
    assert work() == 1 and printer.jobs[0].count(b"\x1b@") == 2
    for host, port in (("8.8.8.8", 9100), ("redis", 9100), ("169.254.169.254", 9100), ("192.168.1.5", 6379)):
        assert gm.post("/printers", {"name": f"x{host}", "host": host, "port": port}).json()["error"]["code"] == "PRINTER_ADDRESS"
    assert gm.post("/printers", {"name": "Hot kitchen", "host": "192.168.1.5"}).json()["error"]["code"] == "PRINTER_EXISTS"
    assert api("cook").post("/printers", {"name": "y", "host": "192.168.1.5"}).status_code == 403


def test_usb_printer_through_the_agent(api, client):
    gm, c = api("gm"), api("cashier")
    m = menu(c)
    p, hot = setup(gm, 9100, always=True, connection="Agent")
    key = gm.post(f"/printers/{p['id']}/agent-key").json()["key"]
    send(c, m, [line(m, "RN-01", 1, ("Mild",))])
    assert work() == 0  # the server queues it; the agent fetches it
    head = {"X-Print-Key": key}
    assert client.get("/api/v1/print-agent/jobs", headers={"X-Print-Key": "wrong"}).status_code == 404
    got = client.get("/api/v1/print-agent/jobs", headers=head).json()
    assert len(got) == 1 and base64.b64decode(got[0]["data"]).startswith(b"\x1b@")
    assert client.post(f"/api/v1/print-agent/jobs/{got[0]['id']}", json={"error": None}, headers=head).json() == {"status": "Done"}
    assert client.get("/api/v1/print-agent/jobs", headers=head).json() == [] and gm.get("/printers").json()[0]["status"] == "Ready"
    new = gm.post(f"/printers/{p['id']}/agent-key").json()["key"]
    assert client.get("/api/v1/print-agent/jobs", headers=head).status_code == 404 and new != key
