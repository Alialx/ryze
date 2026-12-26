"""Ask Ryze chat history: answered questions saved per member, private to that member.

A chat is the turns sharing one chat_id. The panel shows the member's latest chat; a new
chat starts with a new chat_id. Follow-ups use the chat in two ways: a lookup or AI question
that names no player, opponent or file carries on with the last ones the chat was about,
and an AI question sends the last few turns to the model as context.
"""

import json
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.auth import Member
from app.models import AskCache, AskTurn

MAX_TURNS_PER_MEMBER = 200
MAX_TURNS_SHOWN = 50
HISTORY_TURNS = 3
MAX_HISTORY_ANSWER_CHARS = 400
MAX_SAVED_ANSWER_BYTES = 32_000


@dataclass(frozen=True)
class Scope:
    """What a question was about, kept so the next question in the chat can carry on with it."""

    player_id: uuid.UUID | None = None
    opponent_id: uuid.UUID | None = None
    file_id: uuid.UUID | None = None

    @property
    def empty(self) -> bool:
        return self.player_id is None and self.opponent_id is None and self.file_id is None

    def as_json(self) -> dict | None:
        if self.empty:
            return None
        return {key: str(value) if value else None for key, value in vars(self).items()}

    @classmethod
    def from_json(cls, value: dict | None) -> "Scope":
        def parse(key: str) -> uuid.UUID | None:
            try:
                return uuid.UUID(str(value[key])) if value and value.get(key) else None
            except ValueError:
                return None

        return cls(parse("player_id"), parse("opponent_id"), parse("file_id"))


def _own_turns(member: Member):
    return select(AskTurn).where(AskTurn.team_id == member.team_id, AskTurn.user_id == member.user_id)


def clear_member_history(db: Session, team_id: uuid.UUID, user_id: uuid.UUID) -> None:
    """Remove saved answers and cached responses when a member's access changes."""
    db.execute(delete(AskTurn).where(AskTurn.team_id == team_id, AskTurn.user_id == user_id))
    db.execute(delete(AskCache).where(AskCache.team_id == team_id, AskCache.user_id == user_id))


def latest_chat(db: Session, member: Member) -> tuple[uuid.UUID | None, list[AskTurn]]:
    """The member's most recent chat and its latest turns, oldest first."""
    chat_id = db.scalar(_own_turns(member).with_only_columns(AskTurn.chat_id).order_by(AskTurn.created_at.desc()).limit(1))
    if chat_id is None:
        return None, []
    return chat_id, chat_turns(db, member, chat_id, MAX_TURNS_SHOWN)


def chat_turns(db: Session, member: Member, chat_id: uuid.UUID, limit: int) -> list[AskTurn]:
    """The last `limit` turns of one of the member's chats, oldest first."""
    rows = db.scalars(
        _own_turns(member).where(AskTurn.chat_id == chat_id).order_by(AskTurn.created_at.desc()).limit(limit)
    ).all()
    return list(reversed(rows))


def previous_scope(db: Session, member: Member, chat_id: uuid.UUID) -> Scope:
    """The player, opponent and file of the chat's most recent turn that had any."""
    value = db.scalar(
        _own_turns(member)
        .with_only_columns(AskTurn.scope)
        .where(AskTurn.chat_id == chat_id, AskTurn.scope.is_not(None))
        .order_by(AskTurn.created_at.desc())
        .limit(1)
    )
    return Scope.from_json(value)


def _answer_text(answer: dict) -> str:
    """The lead line and claims of a saved answer as plain text, for the model's context."""
    parts = [str(answer.get("answer") or "")]
    for claim in answer.get("claims") or []:
        if isinstance(claim, dict) and claim.get("statement"):
            parts.append(str(claim["statement"]))
    return " ".join(part.strip() for part in parts if part.strip())[:MAX_HISTORY_ANSWER_CHARS]


def history(db: Session, member: Member, chat_id: uuid.UUID) -> list[dict[str, str]]:
    """The chat's last few questions and answers, oldest first, cut short for the model."""
    rows = db.scalars(
        _own_turns(member)
        .where(AskTurn.chat_id == chat_id, AskTurn.kind != "help")
        .order_by(AskTurn.created_at.desc())
        .limit(HISTORY_TURNS)
    ).all()
    return [{"question": turn.question[:300], "answer": _answer_text(turn.answer)} for turn in reversed(rows)]


def save_turn(
    db: Session, member: Member, chat_id: uuid.UUID, question: str, kind: str, answer: dict, scope: Scope
) -> AskTurn | None:
    """Save an answered question; keeps each member's latest MAX_TURNS_PER_MEMBER turns."""
    if len(json.dumps(answer)) > MAX_SAVED_ANSWER_BYTES:
        return None
    turn = AskTurn(
        id=uuid.uuid4(), team_id=member.team_id, user_id=member.user_id, chat_id=chat_id,
        question=question, kind=kind, answer=answer, scope=scope.as_json(),
        # Set here rather than by the database, so turns saved in one transaction keep their order.
        created_at=datetime.now(UTC),
    )
    db.add(turn)
    db.flush()
    keep = _own_turns(member).with_only_columns(AskTurn.id).order_by(AskTurn.created_at.desc()).limit(MAX_TURNS_PER_MEMBER)
    db.execute(
        delete(AskTurn).where(
            AskTurn.team_id == member.team_id, AskTurn.user_id == member.user_id, AskTurn.id.not_in(keep.scalar_subquery())
        )
    )
    db.commit()
    return turn
