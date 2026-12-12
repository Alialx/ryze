"""Database tables from the brief's data model.

Fixed value lists (kinds, statuses, roles, phases, topics) are text columns with
check constraints, so later migrations can change them without enum type changes.
"""

import uuid
from datetime import date, datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base

EMBEDDING_DIM = 384

ROLES = ("top", "jungle", "mid", "bot", "support")
EVENT_TYPES = ("scrim", "match", "review", "one_on_one")
SOURCE_KINDS = ("vod", "audio", "pdf", "image", "note", "sheet")
SOURCE_STATUSES = ("uploading", "queued", "processing", "ready", "failed")
STORAGE_BACKENDS = ("local", "r2")
PHASES = ("draft", "early", "mid", "late")
TOPICS = ("laning", "vision", "objectives", "teamfight", "rotation", "draft", "communication", "mental")
AUTHORS = ("ai", "human")
INSIGHT_STATUSES = ("suggested", "approved")
MARKER_KINDS = ("event", "note")


def one_of(column: str, values: tuple[str, ...], name: str) -> CheckConstraint:
    allowed = ", ".join(f"'{v}'" for v in values)
    return CheckConstraint(f"{column} IN ({allowed})", name=name)


def uuid_pk() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


def created_at_col() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Team(Base):
    __tablename__ = "teams"

    id: Mapped[uuid.UUID] = uuid_pk()
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    created_at: Mapped[datetime] = created_at_col()


class Player(Base):
    __tablename__ = "players"
    __table_args__ = (one_of("role", ROLES, "ck_players_role"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("teams.id", ondelete="CASCADE"), nullable=False, index=True
    )
    ign: Mapped[str] = mapped_column(String(100), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    created_at: Mapped[datetime] = created_at_col()


class Opponent(Base):
    __tablename__ = "opponents"

    id: Mapped[uuid.UUID] = uuid_pk()
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    region: Mapped[str | None] = mapped_column(String(50))
    created_at: Mapped[datetime] = created_at_col()


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (one_of("type", EVENT_TYPES, "ck_events_type"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    type: Mapped[str] = mapped_column(String(20), nullable=False)
    opponent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("opponents.id", ondelete="SET NULL"), index=True
    )
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    gcal_event_id: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = created_at_col()


class Source(Base):
    __tablename__ = "sources"
    __table_args__ = (
        one_of("kind", SOURCE_KINDS, "ck_sources_kind"),
        one_of("status", SOURCE_STATUSES, "ck_sources_status"),
        one_of("storage_backend", STORAGE_BACKENDS, "ck_sources_storage_backend"),
        UniqueConstraint("quick_hash", name="uq_sources_quick_hash"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    filename: Mapped[str] = mapped_column(String(500), nullable=False)
    storage_backend: Mapped[str] = mapped_column(
        String(10), nullable=False, default="local", server_default="local"
    )
    object_key: Mapped[str] = mapped_column(String(1000), nullable=False)
    # VODs only: the 720p review copy and the thumbnail sprite
    review_key: Mapped[str | None] = mapped_column(String(1000))
    thumbs_key: Mapped[str | None] = mapped_column(String(1000))
    duration_seconds: Mapped[int | None] = mapped_column(Integer)
    # Finds files that were already uploaded
    quick_hash: Mapped[str | None] = mapped_column(String(64))
    # The multipart upload in progress, only while status is "uploading"
    upload_id: Mapped[str | None] = mapped_column(Text)
    mime: Mapped[str | None] = mapped_column(String(200))
    size_bytes: Mapped[int | None] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="queued", server_default="queued")
    stage: Mapped[str | None] = mapped_column(String(50))
    error: Mapped[str | None] = mapped_column(Text)
    event_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("events.id", ondelete="SET NULL"), index=True
    )
    uploaded_by: Mapped[str | None] = mapped_column(String(200))
    created_at: Mapped[datetime] = created_at_col()


class Transcript(Base):
    __tablename__ = "transcripts"

    id: Mapped[uuid.UUID] = uuid_pk()
    source_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sources.id", ondelete="CASCADE"), nullable=False, index=True
    )
    text: Mapped[str] = mapped_column(Text, nullable=False)
    # List of {"start": float, "end": float, "text": str}
    segments: Mapped[list] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")
    created_at: Mapped[datetime] = created_at_col()


class Insight(Base):
    __tablename__ = "insights"
    __table_args__ = (
        one_of("phase", PHASES, "ck_insights_phase"),
        one_of("topic", TOPICS, "ck_insights_topic"),
        one_of("author", AUTHORS, "ck_insights_author"),
        one_of("status", INSIGHT_STATUSES, "ck_insights_status"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    source_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sources.id", ondelete="CASCADE"), nullable=False, index=True
    )
    text: Mapped[str] = mapped_column(Text, nullable=False)
    summary: Mapped[str | None] = mapped_column(Text)
    player_ids: Mapped[list[uuid.UUID]] = mapped_column(
        ARRAY(UUID(as_uuid=True)), nullable=False, default=list, server_default="{}"
    )
    opponent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("opponents.id", ondelete="SET NULL"), index=True
    )
    phase: Mapped[str | None] = mapped_column(String(20))
    topic: Mapped[str | None] = mapped_column(String(30))
    vod_seconds: Mapped[int | None] = mapped_column(Integer)
    author: Mapped[str] = mapped_column(String(10), nullable=False, default="ai", server_default="ai")
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="suggested", server_default="suggested"
    )
    embedding: Mapped[list[float] | None] = mapped_column(Vector(EMBEDDING_DIM))
    created_at: Mapped[datetime] = created_at_col()


class ActionItem(Base):
    __tablename__ = "action_items"

    id: Mapped[uuid.UUID] = uuid_pk()
    insight_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("insights.id", ondelete="CASCADE"), nullable=False, index=True
    )
    player_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("players.id", ondelete="SET NULL"), index=True
    )
    text: Mapped[str] = mapped_column(Text, nullable=False)
    due_date: Mapped[date | None] = mapped_column(Date)
    done: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    created_at: Mapped[datetime] = created_at_col()


class VodMarker(Base):
    __tablename__ = "vod_markers"
    __table_args__ = (one_of("kind", MARKER_KINDS, "ck_vod_markers_kind"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    source_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sources.id", ondelete="CASCADE"), nullable=False, index=True
    )
    seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    label: Mapped[str] = mapped_column(String(500), nullable=False)
    insight_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("insights.id", ondelete="SET NULL"), index=True
    )
    created_at: Mapped[datetime] = created_at_col()


class GlossaryTerm(Base):
    __tablename__ = "glossary_terms"

    id: Mapped[uuid.UUID] = uuid_pk()
    term: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    aliases: Mapped[list[str]] = mapped_column(
        ARRAY(String(100)), nullable=False, default=list, server_default="{}"
    )
    created_at: Mapped[datetime] = created_at_col()
