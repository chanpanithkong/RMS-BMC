"""Server messages in the client's language (Accept-Language: km → Khmer; anything else → English).

Messages are matched against templates (app/i18n/km.py): exact text first, then templates with numbered
placeholders {0}, {1}… whose values are carried over into the Khmer text. Unknown messages stay in English.
"""
import re
from functools import lru_cache

from app.i18n.km import MESSAGES, VALUES


def wants_khmer(accept_language: str | None) -> bool:
    return bool(accept_language) and accept_language.strip().lower().startswith("km")


@lru_cache(maxsize=1)
def _patterns() -> list[tuple[re.Pattern, str]]:
    out = []
    for en, km in MESSAGES.items():
        if "{" not in en.replace("{{", "").replace("}}", ""):
            continue
        parts = re.split(r"(\{\d+\})", en)
        rx = "".join(f"(?P<p{p[1:-1]}>.+?)" if re.fullmatch(r"\{\d+\}", p) else re.escape(p.replace("{{", "{").replace("}}", "}")) for p in parts)
        out.append((re.compile(f"^{rx}$", re.S), km))
    # Longer, more specific templates first
    return sorted(out, key=lambda x: -len(x[0].pattern))


def translate(message: str, accept_language: str | None) -> str:
    if not wants_khmer(accept_language) or not message:
        return message
    exact = MESSAGES.get(message)
    if exact is not None and "{" not in message:
        return exact
    for rx, km in _patterns():
        m = rx.match(message)
        if m:
            values = {k[1:]: VALUES.get(v, v) for k, v in m.groupdict().items()}
            return re.sub(r"\{(\d+)\}", lambda g: values.get(g.group(1), g.group(0)), km)
    return message
