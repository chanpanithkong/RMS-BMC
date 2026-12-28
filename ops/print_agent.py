"""Print agent: prints kitchen tickets on a USB printer connected to this computer. Needs only Python 3.9 or newer.

1. In the system: Settings > Stations & printers > add a printer connected by USB, then "New agent key".
2. On the computer with the printer, put the key in a file named print_agent.key next to this script.
3. Start it (Windows: use the printer's name from Windows Settings; Linux: use its device):

     python print_agent.py --server http://192.168.1.10:8080 --printer "EPSON TM-T82"
     python3 print_agent.py --server http://192.168.1.10:8080 --printer /dev/usb/lp0
"""
from __future__ import annotations

import argparse
import base64
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path


def print_windows(name: str, data: bytes) -> None:
    import ctypes
    from ctypes import wintypes

    class DocInfo(ctypes.Structure):
        _fields_ = [("pDocName", wintypes.LPWSTR), ("pOutputFile", wintypes.LPWSTR), ("pDatatype", wintypes.LPWSTR)]

    spool = ctypes.WinDLL("winspool.drv", use_last_error=True)
    spool.OpenPrinterW.argtypes = [wintypes.LPWSTR, ctypes.POINTER(wintypes.HANDLE), ctypes.c_void_p]
    spool.StartDocPrinterW.argtypes = [wintypes.HANDLE, wintypes.DWORD, ctypes.POINTER(DocInfo)]
    spool.WritePrinter.argtypes = [wintypes.HANDLE, ctypes.c_char_p, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD)]
    for f in ("StartPagePrinter", "EndPagePrinter", "EndDocPrinter", "ClosePrinter"):
        getattr(spool, f).argtypes = [wintypes.HANDLE]
    handle = wintypes.HANDLE()
    if not spool.OpenPrinterW(name, ctypes.byref(handle), None):
        raise OSError(f"Windows has no printer named {name}.")
    try:
        doc = DocInfo("Kitchen ticket", None, "RAW")
        written = wintypes.DWORD()
        if not spool.StartDocPrinterW(handle, 1, ctypes.byref(doc)):
            raise OSError("The printer refused the ticket.")
        spool.StartPagePrinter(handle)
        ok = spool.WritePrinter(handle, data, len(data), ctypes.byref(written))
        spool.EndPagePrinter(handle)
        spool.EndDocPrinter(handle)
        if not ok or written.value != len(data):
            raise OSError("The ticket was not printed completely.")
    finally:
        spool.ClosePrinter(handle)


def print_device(path: str, data: bytes) -> None:
    with open(path, "wb") as f:
        f.write(data)


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--server", required=True)
    a.add_argument("--printer", required=True)
    a.add_argument("--key-file", default=str(Path(__file__).with_name("print_agent.key")))
    args = a.parse_args()
    key = Path(args.key_file).read_text(encoding="utf-8-sig").strip()
    send = print_windows if sys.platform == "win32" else print_device

    def call(method: str, path: str, body: dict | None = None):
        r = urllib.request.Request(args.server.rstrip("/") + "/api/v1/print-agent" + path, method=method, headers={"X-Print-Key": key, "Content-Type": "application/json"},
                                   data=None if body is None else json.dumps(body).encode())
        with urllib.request.urlopen(r, timeout=15) as resp:
            return json.load(resp)

    print("Print agent is running. Press Ctrl+C to stop.", flush=True)
    printed: set[str] = set()  # printed, but the server hasn't confirmed it yet: never print these twice
    while True:
        try:
            for job in call("GET", "/jobs"):
                error = None
                if job["id"] not in printed:
                    try:
                        send(args.printer, base64.b64decode(job["data"]))
                        printed.add(job["id"])
                        print(time.strftime("%H:%M:%S"), "printed", flush=True)
                    except OSError as e:
                        error = str(e)
                        print(time.strftime("%H:%M:%S"), error, flush=True)
                call("POST", f"/jobs/{job['id']}", {"error": error})
                if error:
                    break
        except urllib.error.HTTPError as e:
            print("The server refused the key. Make a new one in Settings > Stations & printers." if e.code == 404 else f"Server error {e.code}.", flush=True)
            time.sleep(10)
        except OSError:
            print("Can't reach the server, trying again.", flush=True)
            time.sleep(5)
        time.sleep(2)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
