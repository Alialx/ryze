"""Team logos and profile pictures, kept in the same Storage as uploaded media.

A stored value is either a placeholder's static path ("/avatars/a1.svg"), served by the
web app, or "storage:{key}", which only API responses turn into a short-lived signed URL.
"""

import tempfile
import uuid
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path

from fastapi import HTTPException, UploadFile
from PIL import Image as PILImage
from PIL import UnidentifiedImageError

from app.services.storage import StorageError, get_storage

MAX_IMAGE_BYTES = 2 * 1024 * 1024
MAX_IMAGE_PIXELS = 16_000_000
STORED_PREFIX = "storage:"
PLACEHOLDER_AVATARS = tuple(f"/avatars/a{n}.svg" for n in range(1, 9))
DEFAULT_AVATAR = PLACEHOLDER_AVATARS[0]


@dataclass(frozen=True)
class Image:
    data: bytes
    ext: str
    mime: str


def _sniff(data: bytes) -> tuple[str, str] | None:
    """The image type from the file's first bytes, so a renamed file can't pass as an image."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png", "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg", "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp", "image/webp"
    return None


async def read_image(upload: UploadFile) -> Image:
    """Check and decode a PNG, JPEG or WebP picture, up to 2 MB and 16 megapixels."""
    data = await upload.read(MAX_IMAGE_BYTES + 1)
    if not data:
        raise HTTPException(422, "The picture is empty")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "Pictures must be 2 MB or smaller")
    kind = _sniff(data)
    if kind is None:
        raise HTTPException(415, "Use a PNG, JPEG or WebP picture")
    ext, mime = kind
    expected_format = {"png": "PNG", "jpg": "JPEG", "webp": "WEBP"}[ext]
    try:
        with PILImage.open(BytesIO(data)) as decoded:
            if decoded.format != expected_format or getattr(decoded, "n_frames", 1) != 1:
                raise HTTPException(415, "Use a still PNG, JPEG or WebP picture")
            width, height = decoded.size
            if width < 1 or height < 1 or width * height > MAX_IMAGE_PIXELS:
                raise HTTPException(413, "Pictures must be 16 megapixels or smaller")
            decoded.load()
    except (UnidentifiedImageError, OSError, PILImage.DecompressionBombError) as error:
        raise HTTPException(422, "The picture is damaged or invalid") from error
    return Image(data, ext, mime)


def store_image(image: Image, key_prefix: str) -> str:
    """Save a checked picture under key_prefix and return the value to store in the database."""
    key = f"{key_prefix}-{uuid.uuid4().hex}.{image.ext}"
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / f"image.{image.ext}"
        path.write_bytes(image.data)
        get_storage().upload_file(path, key, image.mime)
    return f"{STORED_PREFIX}{key}"


def team_logo_prefix(team_id: uuid.UUID) -> str:
    return f"teams/{team_id}/logo"


def avatar_prefix(user_id: uuid.UUID) -> str:
    return f"avatars/{user_id}/avatar"


def check_avatar_path(path: str) -> str:
    if path not in PLACEHOLDER_AVATARS:
        raise HTTPException(422, "Choose one of the placeholder pictures")
    return path


def image_url(value: str | None) -> str | None:
    """What the browser loads: a signed URL for a stored picture, or the static path."""
    if not value or not value.startswith(STORED_PREFIX):
        return value
    return get_storage().get_url(value.removeprefix(STORED_PREFIX))


def delete_image(value: str | None) -> None:
    """Remove a replaced picture. Placeholders are static files and are left alone."""
    if not value or not value.startswith(STORED_PREFIX):
        return
    try:
        get_storage().delete(value.removeprefix(STORED_PREFIX))
    except StorageError:
        pass  # an orphaned file is harmless; the new picture is already saved
