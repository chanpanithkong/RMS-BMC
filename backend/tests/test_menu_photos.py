"""Menu item photos (FR-POS-001): upload, replace, remove, public serving and what is refused."""
from io import BytesIO

import pytest
from PIL import Image

from app.services import photos


@pytest.fixture(autouse=True)
def photo_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(photos, "PHOTO_DIR", tmp_path / "menu")
    return tmp_path / "menu"


def picture(fmt="JPEG", size=(1600, 1200), mode="RGB", **save) -> bytes:
    out = BytesIO()
    Image.new(mode, size, "red").save(out, fmt, **save)
    return out.getvalue()


def _item(c):
    return next(i for i in c.get("/menu-items").json()["data"] if i["code"] == "RN-01")


def _send(c, item, data, name="dish.jpg", kind="image/jpeg"):
    return c.post(f"/menu-items/{item['id']}/photo", files={"file": (name, data, kind)})


def test_upload_replace_and_remove(api, client, photo_dir):
    gm = api("gm")
    item = _item(gm)
    assert item["image_url"] is None
    exif = Image.Exif()
    exif[0x0112] = 6  # taken with the phone on its side
    exif[0x010F] = "PhoneMaker"
    first = _send(gm, item, picture(exif=exif))
    assert first.status_code == 200, first.text
    url = first.json()["image_url"]

    shown = client.get(url)  # no sign-in: customers see it on the online menu
    assert shown.status_code == 200 and shown.headers["content-type"] == "image/webp" and "immutable" in shown.headers["cache-control"]
    with Image.open(BytesIO(shown.content)) as img:
        assert img.size == (600, 800) and not img.getexif()  # shrunk, upright, no metadata
    assert api("waiter").get(f"/menu-items/{item['id']}").json()["image_url"] == url

    second = _send(gm, item, picture("PNG", (300, 200), "RGBA"), "dish.png", "image/png").json()["image_url"]
    assert second != url and client.get(url).status_code == 404 and client.get(second).status_code == 200

    gone = gm.delete(f"/menu-items/{item['id']}/photo")
    assert gone.status_code == 200 and gone.json()["image_url"] is None and list(photo_dir.iterdir()) == []


def test_only_menu_managers_change_photos(api):
    item = _item(api("gm"))
    for user in ("cashier", "waiter", "kmgr"):
        assert _send(api(user), item, picture()).status_code == 403
        assert api(user).delete(f"/menu-items/{item['id']}/photo").status_code == 403


def test_bad_files_are_refused_and_keep_the_current_photo(api, client, monkeypatch):
    gm = api("gm")
    item = _item(gm)
    url = _send(gm, item, picture()).json()["image_url"]
    for data in (b"<script>alert(1)</script>", b"", picture()[:400], picture("GIF", mode="P")):
        r = _send(gm, item, data)
        assert r.status_code == 422 and r.json()["error"]["code"] == "FILE_TYPE", r.text
    monkeypatch.setattr(photos, "MAX_PIXELS", 1000)
    assert _send(gm, item, picture()).json()["error"]["code"] == "FILE_TOO_LARGE"
    monkeypatch.setattr(photos, "MAX_BYTES", 10)
    assert _send(gm, item, picture()).json()["error"]["code"] == "FILE_TOO_LARGE"
    assert _item(gm)["image_url"] == url and client.get(url).status_code == 200


def test_only_photo_files_can_be_read(client, photo_dir):
    photo_dir.mkdir(parents=True)
    (photo_dir.parent / "receipt.pdf").write_bytes(b"private")
    (photo_dir / "other.webp").write_bytes(b"private")
    for name in ("..%2Freceipt.pdf", "..%5Creceipt.pdf", "other.webp", "0" * 32 + ".webp"):
        assert client.get(f"/api/v1/media/menu/{name}").status_code == 404
