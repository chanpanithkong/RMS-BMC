"""httpx logs every request address at INFO. Some providers put secrets in the address (the Telegram bot token, the
PlasGate private key), so those lines are switched off in the API and the worker."""
import logging


def quiet_http_logs() -> None:
    for name in ("httpx", "httpcore"):
        logging.getLogger(name).setLevel(logging.WARNING)
