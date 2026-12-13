"""Reading text from images, such as notebook photos. Step 9 adds a vision model and Tesseract."""

from abc import ABC, abstractmethod
from pathlib import Path

from app.config import get_settings


class OCR(ABC):
    @abstractmethod
    def read(self, image: Path) -> str:
        """Return the text in the image."""


class StubOCR(OCR):
    def read(self, image: Path) -> str:
        return (
            "Notebook page. Wards before grubs at 5:30. "
            "Mid needs to rotate bot after first back. "
            "Keep comms short in fights."
        )


def get_ocr() -> OCR:
    if get_settings().use_stubs:
        return StubOCR()
    raise NotImplementedError("Real OCR arrives in Step 9. Set USE_STUBS=true.")
