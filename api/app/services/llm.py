"""Turning text into insight cards and tagging them. Step 9 adds a real model through OpenRouter."""

import re
import uuid
from abc import ABC, abstractmethod
from dataclasses import dataclass, field

from app.config import get_settings
from app.models import TOPICS


@dataclass
class Card:
    text: str
    summary: str
    vod_seconds: int | None = None


@dataclass
class Tags:
    player_ids: list[uuid.UUID] = field(default_factory=list)
    opponent_id: uuid.UUID | None = None
    phase: str | None = None
    topic: str | None = None


@dataclass
class TagContext:
    """What the model may tag with: the team's players and opponents by name."""

    players: dict[str, uuid.UUID]  # in-game name -> id
    opponents: dict[str, uuid.UUID]  # name -> id
    is_vod: bool


class LLM(ABC):
    @abstractmethod
    def split_into_cards(self, text: str, segments: list[dict] | None) -> list[Card]:
        """Split a transcript or document into self-contained insight cards."""

    @abstractmethod
    def tag(self, card: Card, context: TagContext) -> Tags:
        """Pick the players, opponent, game phase and topic a card is about."""


def phase_at(seconds: int | None) -> str | None:
    """The game phase at a VOD time: early before 14:00, mid until 25:00, then late."""
    if seconds is None:
        return None
    if seconds < 14 * 60:
        return "early"
    if seconds < 25 * 60:
        return "mid"
    return "late"


class StubLLM(LLM):
    """Three cards, taken from the start, middle and end of the text, with simple tags."""

    CARD_COUNT = 3

    def split_into_cards(self, text: str, segments: list[dict] | None) -> list[Card]:
        if segments:
            picks = self._spread(segments)
            return [
                Card(text=s["text"], summary=self._summary(s["text"]), vod_seconds=int(s["start"]))
                for s in picks
            ]
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", text) if len(s.strip()) > 3]
        if not sentences:
            return []
        return [Card(text=s, summary=self._summary(s)) for s in self._spread(sentences)]

    def tag(self, card: Card, context: TagContext) -> Tags:
        lower = card.text.lower()
        players = [pid for name, pid in context.players.items() if name.lower() in lower]
        # A role word ("jungle went...") stands for that player, as in "Player Jungle".
        players += [
            pid
            for name, pid in context.players.items()
            if pid not in players and name.split()[-1].lower() in lower.split()
        ]
        opponent = next((oid for name, oid in context.opponents.items() if name.lower() in lower), None)
        topic = next((t for t in TOPICS if t in lower), None) or self._topic_from_words(lower)
        phase = phase_at(card.vod_seconds) if context.is_vod else None
        if "draft" in lower:
            phase = "draft" if context.is_vod else phase
        return Tags(player_ids=players, opponent_id=opponent, phase=phase, topic=topic)

    def _spread(self, items: list) -> list:
        if len(items) <= self.CARD_COUNT:
            return items
        last = len(items) - 1
        return [items[round(n * last / (self.CARD_COUNT - 1))] for n in range(self.CARD_COUNT)]

    @staticmethod
    def _summary(text: str) -> str:
        words = text.split()
        return " ".join(words[:8]) + ("…" if len(words) > 8 else "")

    @staticmethod
    def _topic_from_words(lower: str) -> str | None:
        hints = {
            "vision": ("ward", "wards"),
            "objectives": ("drake", "baron", "grubs", "herald"),
            "communication": ("comms", "call"),
            "rotation": ("rotate", "rotated", "tp"),
        }
        for topic, words in hints.items():
            if any(word in lower.split() or word in lower for word in words):
                return topic
        return None


def get_llm() -> LLM:
    if get_settings().use_stubs:
        return StubLLM()
    raise NotImplementedError("The real model arrives in Step 9. Set USE_STUBS=true.")
