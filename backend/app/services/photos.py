"""Menu item photos (FR-POS-001, FR-ONL-001). Every upload is decoded and re-encoded: turned upright, shrunk and saved as a
small WebP without metadata (phones store the GPS position in photos). Files live in uploads/menu under a random name, so a
changed photo gets a new address and browsers can cache photos for good.
"""
import re
import uuid
from pathlib import Path
from typing import BinaryIO

from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.exceptions import BusinessRuleError

PHOTO_DIR = Path(__file__).resolve().parents[2] / "uploads" / "menu"
URL_PREFIX = "/api/v1/media/menu/"
NAME = re.compile(r"[0-9a-f]{32}\.webp")
MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 50_000_000  # a small file can unpack into a huge picture
SIZE = 800  # longest side in pixels


def save(source: BinaryIO) -> str:
    """Store the photo and return its address (relative to the API origin)."""
    source.seek(0, 2)
    if source.tell() > MAX_BYTES:
        raise BusinessRuleError("FILE_TOO_LARGE", "The photo is larger than 10 MB.")
    source.seek(0)
    try:
        with Image.open(source, formats=("JPEG", "PNG", "WEBP")) as img:
            if img.width * img.height > MAX_PIXELS:
                raise BusinessRuleError("FILE_TOO_LARGE", "The photo has too many pixels. Use a smaller one.")
            img.draft("RGB", (SIZE * 2, SIZE * 2))  # JPEG only: decode large camera photos at a reduced size
            photo = ImageOps.exif_transpose(img).convert("RGBA")
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError, Image.DecompressionBombError):
        raise BusinessRuleError("FILE_TYPE", "Choose a JPG, PNG or WebP photo.") from None
    photo.thumbnail((SIZE, SIZE))
    flat = Image.new("RGB", photo.size, "white")
    flat.paste(photo, mask=photo.getchannel("A"))
    name = f"{uuid.uuid4().hex}.webp"
    PHOTO_DIR.mkdir(parents=True, exist_ok=True)
    flat.save(PHOTO_DIR / name, "WEBP", quality=80)
    return URL_PREFIX + name


def path_of(name: str) -> Path | None:
    """The stored file, or None. Only names this module generates are accepted, so no other file can be reached."""
    path = PHOTO_DIR / name
    return path if NAME.fullmatch(name) and path.is_file() else None


def remove(url: str | None) -> None:
    """Delete a replaced photo. Links to pictures hosted elsewhere are left alone."""
    if url and url.startswith(URL_PREFIX) and (path := path_of(url.removeprefix(URL_PREFIX))):
        path.unlink(missing_ok=True)
