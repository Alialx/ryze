"""How a patch affects the team and its opponents, from what the team has already written.

Ryze has no champion pools, so the link is a champion's name in an insight or a drawing's notes.
Every result carries those notes, and says "mention" because a note doesn't prove who plays what.
"""

import re
import uuid
from abc import ABC, abstractmethod
from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import Member
from app.models import Event, Insight, Opponent, Player, Source, VodDrawing
from app.permissions import visible_insights
from app.services.drawing import notes_on

MAX_NOTES = 3  # shown under each result
# Not "they" or "them", which are often our own players
THEIRS = re.compile(r"\b(?:their|enemy|opponent)\b", re.I)
OURS = re.compile(r"\b(?:our|we|us)\b", re.I)


class PatchAnalyst(ABC):
    @abstractmethod
    def advise(self, champion: str, direction: str, opponent: str | None) -> str:
        """One or two sentences on what a champion's change means. opponent is None for our own team."""


class StubPatchAnalyst(PatchAnalyst):
    """Fixed wording for each kind of change."""

    TEAM = {
        "buff": "{0} got stronger. Worth more scrim time while the buff is fresh.",
        "nerf": "{0} got weaker. Test it in scrims before relying on it in a match.",
        "adjusted": "{0} changed in ways that need a closer look. Try it in scrims before the next draft.",
    }
    OPPONENT = {
        "buff": "{0} got stronger. Expect {1} to value it more, and check your bans.",
        "nerf": "{0} got weaker. It may matter less against {1}, so check whether it still needs a ban.",
        "adjusted": "{0} changed in ways that need a closer look. Go over it before you play {1}.",
    }

    def advise(self, champion: str, direction: str, opponent: str | None) -> str:
        return (self.OPPONENT if opponent else self.TEAM)[direction].format(champion, opponent)


def get_patch_analyst() -> PatchAnalyst:
    # TODO Step 9: a model that reads the notes and the exact changes, when USE_STUBS=false
    return StubPatchAnalyst()


@dataclass
class Note:
    kind: str  # insight or drawing
    id: uuid.UUID
    text: str
    source_id: uuid.UUID
    vod_seconds: int | None
    opponent_id: uuid.UUID | None
    player_ids: list[uuid.UUID] = field(default_factory=list)


def champion_pattern(champion: str) -> re.Pattern[str]:
    # Case matters: "Rumble" and "Vi" are champions, "rumble" and "vi" are not
    name = re.escape(champion).replace("'", "['’]?")
    return re.compile(rf"(?<!\w){name}(?!\w)")


def _team_notes(db: Session, member: Member) -> list[Note]:
    opponent = select(Event.opponent_id).where(Event.id == Source.event_id).scalar_subquery()
    # Newest first; only insights this member may see
    insights = db.execute(
        visible_insights(select(Insight, Source.kind).join(Source, Source.id == Insight.source_id), member)
        .order_by(Insight.created_at.desc(), Insight.id)
    )
    notes = [
        Note("insight", i.id, i.text, i.source_id, i.vod_seconds if kind == "vod" else None, i.opponent_id, i.player_ids)
        for i, kind in insights
    ]
    drawings = db.execute(
        select(VodDrawing, opponent)
        .join(Source, Source.id == VodDrawing.source_id)
        .where(VodDrawing.team_id == member.team_id)
        .order_by(VodDrawing.created_at.desc(), VodDrawing.id)
    )
    for drawing, opponent_id in drawings:
        texts = [drawing.label, drawing.observation, drawing.takeaway, *notes_on(drawing)]
        text = ". ".join(t.strip().rstrip(".") for t in texts if t)
        notes.append(Note("drawing", drawing.id, text, drawing.source_id, drawing.seconds, opponent_id))
    return notes


def is_theirs(note: Note | Insight, name: re.Pattern[str], opponent: str | None, players: list[str]) -> bool:
    """Whether the sentence naming the champion is about the opponent; the note's tags decide when it's unclear."""
    if opponent is None:
        return False
    sentence = next((s for s in re.split(r"(?<=[.!?])\s+", note.text) if name.search(s)), note.text)
    theirs = bool(THEIRS.search(sentence)) or opponent.lower() in sentence.lower()
    ours = bool(OURS.search(sentence)) or any(p.lower() in sentence.lower() for p in players)
    return theirs if theirs != ours else not note.player_ids


def impact(db: Session, member: Member, champions: list[dict]) -> list[dict]:
    """For each changed champion the team has written about: who it concerns, advice, and the notes."""
    notes = _team_notes(db, member)
    opponents = dict(db.execute(select(Opponent.id, Opponent.name).where(Opponent.team_id == member.team_id)).all())
    players = dict(db.execute(select(Player.id, Player.ign).where(Player.team_id == member.team_id)).all())
    analyst = get_patch_analyst()
    results = []
    for change in champions:
        name = champion_pattern(change["name"])
        groups: dict[uuid.UUID | None, list[Note]] = {}
        for note in notes:
            if name.search(note.text):
                theirs = is_theirs(note, name, opponents.get(note.opponent_id), list(players.values()))
                groups.setdefault(note.opponent_id if theirs else None, []).append(note)
        for opponent_id, found in groups.items():
            opponent = opponents.get(opponent_id)
            tagged = {} if opponent else dict.fromkeys(pid for note in found for pid in note.player_ids)
            results.append(
                {
                    "champion": change["name"],
                    "image": change["image"],
                    "direction": change["direction"],
                    "opponent_id": opponent_id,
                    "opponent": opponent,
                    "players": [players[pid] for pid in tagged if pid in players],
                    "advice": analyst.advise(change["name"], change["direction"], opponent),
                    "note_count": len(found),
                    "notes": found[:MAX_NOTES],
                }
            )
    # Your own team first, then opponents by name
    return sorted(results, key=lambda r: (r["opponent"] or "", r["champion"]))
