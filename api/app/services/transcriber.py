"""Speech-to-text. The stub returns a timed transcript; Step 9 adds Parakeet and Deepgram."""

from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path

from app.config import get_settings


@dataclass
class Segment:
    start: float  # seconds
    end: float
    text: str


class Transcriber(ABC):
    @abstractmethod
    def transcribe(self, audio: Path, duration_seconds: float | None) -> list[Segment]:
        """Turn 16 kHz mono audio into timed segments."""


# Misspellings on purpose ("ori", "void grubs", "barron"): the glossary stage corrects them.
STUB_LINES = (
    "Okay draft looked fine, we got ori into their mid lane.",
    "Early game we lost vision on the top side before void grubs.",
    "Jungle went for the invade without wards and we gave first blood.",
    "Bot prio was ours but nobody rotated for the first drake.",
    "Mid game the TP flank worked, keep doing that.",
    "Late game we threw barron because comms got messy. Call it earlier.",
)


class StubTranscriber(Transcriber):
    def transcribe(self, audio: Path, duration_seconds: float | None) -> list[Segment]:
        # Spread the lines over the recording, or over 30 minutes when its length is unknown.
        total = duration_seconds or 1800
        step = total / len(STUB_LINES)
        return [
            Segment(start=round(n * step, 1), end=round((n + 1) * step, 1), text=line)
            for n, line in enumerate(STUB_LINES)
        ]


def get_transcriber() -> Transcriber:
    if get_settings().use_stubs:
        return StubTranscriber()
    raise NotImplementedError("Real speech-to-text arrives in Step 9. Set USE_STUBS=true.")
