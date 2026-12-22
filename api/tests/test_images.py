"""Image uploads are decoded and bounded before they reach storage."""

import asyncio
from io import BytesIO

import pytest
from fastapi import HTTPException
from PIL import Image as PILImage
from starlette.datastructures import UploadFile

from app.services.images import MAX_IMAGE_PIXELS, read_image


def png(size: tuple[int, int]) -> bytes:
    output = BytesIO()
    PILImage.new("RGB", size, (90, 85, 237)).save(output, format="PNG")
    return output.getvalue()


def uploaded(data: bytes) -> UploadFile:
    return UploadFile(filename="avatar.png", file=BytesIO(data))


def test_read_image_accepts_a_fully_decoded_png() -> None:
    image = asyncio.run(read_image(uploaded(png((2, 2)))))
    assert (image.ext, image.mime, image.data[:8]) == ("png", "image/png", b"\x89PNG\r\n\x1a\n")


def test_read_image_rejects_truncated_png() -> None:
    with pytest.raises(HTTPException) as caught:
        asyncio.run(read_image(uploaded(b"\x89PNG\r\n\x1a\n" + b"\x00" * 64)))
    assert caught.value.status_code == 422


def test_read_image_rejects_images_over_the_pixel_limit() -> None:
    side = int(MAX_IMAGE_PIXELS**0.5) + 1
    with pytest.raises(HTTPException) as caught:
        asyncio.run(read_image(uploaded(png((side, side)))))
    assert caught.value.status_code == 413