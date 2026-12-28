"""Turns a kitchen slip into printer data (ESC/POS). Text is drawn as a picture: receipt printers have no Khmer letters."""
import re
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, features

DOTS = {80: 576, 58: 384}
FONT_DIR = Path("/usr/share/fonts/truetype/noto")
_KHMER = re.compile(r"([\u1780-\u17ff\u19e0-\u19ff\u200b]+)")


@lru_cache
def _font(khmer: bool, size: int, bold: bool) -> ImageFont.FreeTypeFont:
    path = FONT_DIR / f"{'NotoSansKhmer' if khmer else 'NotoSans'}-{'Bold' if bold else 'Regular'}.ttf"
    if not path.exists():  # a developer's computer: readable, but without Khmer
        return ImageFont.load_default(size)
    return ImageFont.truetype(str(path), size, layout_engine=ImageFont.Layout.RAQM if features.check("raqm") else ImageFont.Layout.BASIC)


def _runs(text: str, size: int, bold: bool) -> list[tuple[str, ImageFont.FreeTypeFont]]:
    return [(part, _font(bool(_KHMER.fullmatch(part)), size, bold)) for part in _KHMER.split(text) if part]


def _width(text: str, size: int, bold: bool) -> float:
    return sum(f.getlength(p) for p, f in _runs(text, size, bold))


def _wrap(text: str, size: int, bold: bool, room: int) -> list[str]:
    lines, line = [], ""
    # Khmer has no spaces between words, so a long run may also break before a consonant that isn't a subscript.
    for piece in re.findall(r"\s+|[^\s\u1780-\u17ff]+|(?:[\u1780-\u17b3](?:\u17d2[\u1780-\u17b3]|[\u17b4-\u17d1\u17dd])*)|[\u1780-\u17ff]", text):
        if line and _width(line + piece, size, bold) > room:
            lines.append(line.rstrip())
            line = piece.lstrip()
        else:
            line += piece
    return [*lines, line] if line.strip() or not lines else lines


def draw(content: dict, paper: int) -> Image.Image:
    """content: {"lines": [{"text", "size"?, "bold"?, "align"?, "indent"?, "invert"?} | {"rule": true}]}"""
    width = DOTS[paper]
    canvas = Image.new("L", (width, 6000), 255)
    d = ImageDraw.Draw(canvas)
    y = 8
    for ln in content["lines"]:
        if ln.get("rule"):
            d.line((0, y + 8, width, y + 8), fill=0, width=2)
            y += 18
            continue
        size, bold, indent = ln.get("size", 26), ln.get("bold", False), ln.get("indent", 0)
        height = round(size * 1.6)  # room for Khmer signs above and below
        for text in _wrap(ln["text"], size, bold, width - indent - 8):
            if y + height > canvas.height - 40:
                break
            x = (width - _width(text, size, bold)) / 2 if ln.get("align") == "center" else indent
            ink = 255 if ln.get("invert") else 0
            if ln.get("invert"):
                d.rectangle((0, y, width, y + height), fill=0)
            for part, font in _runs(text, size, bold):
                d.text((x, y + height * 0.74), part, font=font, fill=ink, anchor="ls")
                x += font.getlength(part)
            y += height
    return canvas.crop((0, 0, width, y + 8)).point(lambda p: 255 if p > 140 else 0).convert("1")


def escpos(content: dict, paper: int, copies: int = 1) -> bytes:
    img = draw(content, paper)
    row = img.width // 8
    bits = bytes(b ^ 0xFF for b in img.tobytes())  # in a picture 1 is white; for the printer 1 is black
    out = bytearray()
    for _ in range(copies):
        out += b"\x1b@"
        for top in range(0, img.height, 240):  # small bands: cheap printers have little memory
            h = min(240, img.height - top)
            out += b"\x1dv0\x00" + row.to_bytes(2, "little") + h.to_bytes(2, "little") + bits[top * row:(top + h) * row]
        out += b"\x1bd\x04\x1dV\x42\x00"  # feed and cut
    return bytes(out)
