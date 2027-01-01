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
    CHAR,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base

EMBEDDING_DIM = 384

ROLES = ("top", "jungle", "mid", "bot", "support")
EVENT_TYPES = ("scrim", "match", "review", "one_on_one", "weekly_sync")
SOURCE_KINDS = ("vod", "audio", "pdf", "image", "note", "sheet")
# stored: kept without processing, which its uploader can start later
SOURCE_STATUSES = ("uploading", "queued", "processing", "ready", "stored", "failed")
STORAGE_BACKENDS = ("local", "r2")
PHASES = ("draft", "early", "mid", "late")
TOPICS = ("laning", "vision", "objectives", "teamfight", "rotation", "draft", "communication", "mental")
AUTHORS = ("ai", "human")
INSIGHT_STATUSES = ("suggested", "approved")
MARKER_KINDS = ("event", "note")
VISIBILITIES = ("team", "staff_only")
MEMBER_ROLES = ("head_coach", "coach", "analyst", "player")
# Action items double as the Home tasks table. "suggested" is an AI to-do a coach has not
# approved yet; "dismissed" hides one. Overdue is not stored: due before today, not completed.
TASK_SOURCES = ("coach", "ai")
TASK_STATUSES = ("suggested", "scheduled", "in_progress", "completed", "dismissed")
TASK_PRIORITIES = ("high", "medium", "low")
TASK_KINDS = ("message", "call", "meeting", "review", "note")
# What a saved VOD drawing is about. Mirrored in web/lib/drawing.ts.
DRAWING_CATEGORIES = (
    "macro", "jungle_pathing", "objective_setup", "teamfight", "vision", "positioning", "draft_execution", "other",
)


def one_of(column: str, values: tuple[str, ...], name: str) -> CheckConstraint:
    allowed = ", ".join(f"'{v}'" for v in values)
    return CheckConstraint(f"{column} IN ({allowed})", name=name)


def uuid_pk() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


def created_at_col() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


def team_fk() -> Mapped[uuid.UUID]:
    return mapped_column(
        UUID(as_uuid=True), ForeignKey("teams.id", ondelete="CASCADE"), nullable=False, index=True
    )


class Team(Base):
    __tablename__ = "teams"
    __table_args__ = (
        Index(
            "uq_teams_one_template",
            "is_template",
            unique=True,
            postgresql_where=text("is_template"),
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    logo_url: Mapped[str | None] = mapped_column(Text)
    # The one team that access codes copy for each judge
    is_template: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    created_at: Mapped[datetime] = created_at_col()


class Player(Base):
    __tablename__ = "players"
    __table_args__ = (one_of("role", ROLES, "ck_players_role"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
    ign: Mapped[str] = mapped_column(String(100), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    created_at: Mapped[datetime] = created_at_col()


class Opponent(Base):
    __tablename__ = "opponents"

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    region: Mapped[str | None] = mapped_column(String(50))
    created_at: Mapped[datetime] = created_at_col()


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (one_of("type", EVENT_TYPES, "ck_events_type"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
    type: Mapped[str] = mapped_column(String(20), nullable=False)
    # Shown on Home; when empty, the type and opponent make one ("Scrim vs Team Alpha")
    title: Mapped[str | None] = mapped_column(String(200))
    opponent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("opponents.id", ondelete="SET NULL"), index=True
    )
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    meeting_url: Mapped[str | None] = mapped_column(Text)
    participant_player_ids: Mapped[list[uuid.UUID]] = mapped_column(
        ARRAY(UUID(as_uuid=True)), nullable=False, default=list, server_default="{}"
    )
    gcal_event_id: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = created_at_col()


class Source(Base):
    __tablename__ = "sources"
    __table_args__ = (
        one_of("kind", SOURCE_KINDS, "ck_sources_kind"),
        one_of("status", SOURCE_STATUSES, "ck_sources_status"),
        one_of("storage_backend", STORAGE_BACKENDS, "ck_sources_storage_backend"),
        UniqueConstraint("team_id", "quick_hash", name="uq_sources_team_quick_hash"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    filename: Mapped[str] = mapped_column(String(500), nullable=False)
    title: Mapped[str | None] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    tags: Mapped[list[str]] = mapped_column(ARRAY(String), nullable=False, default=list, server_default="{}")
    storage_backend: Mapped[str] = mapped_column(
        String(10), nullable=False, default="local", server_default="local"
    )
    object_key: Mapped[str] = mapped_column(String(1000), nullable=False)
    # VODs only: the 720p review copy, the timeline's previews (unused so far), and the picture on its tile
    review_key: Mapped[str | None] = mapped_column(String(1000))
    thumbs_key: Mapped[str | None] = mapped_column(String(1000))
    poster_key: Mapped[str | None] = mapped_column(String(1000))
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
    uploaded_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("team_members.user_id", ondelete="SET NULL"), index=True
    )
    # The player the file is about. Players can upload only files tagged to themselves.
    player_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("players.id", ondelete="SET NULL"), index=True
    )
    created_at: Mapped[datetime] = created_at_col()


class Transcript(Base):
    __tablename__ = "transcripts"

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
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
        one_of("visibility", VISIBILITIES, "ck_insights_visibility"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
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
    visibility: Mapped[str] = mapped_column(
        String(20), nullable=False, default="team", server_default="team"
    )
    embedding: Mapped[list[float] | None] = mapped_column(Vector(EMBEDDING_DIM))
    created_at: Mapped[datetime] = created_at_col()


class ActionItem(Base):
    __tablename__ = "action_items"
    __table_args__ = (
        one_of("source", TASK_SOURCES, "ck_action_items_source"),
        one_of("status", TASK_STATUSES, "ck_action_items_status"),
        one_of("priority", TASK_PRIORITIES, "ck_action_items_priority"),
        one_of("kind", TASK_KINDS, "ck_action_items_kind"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
    # The insight it came from; empty for tasks a coach added by hand
    insight_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("insights.id", ondelete="CASCADE"), index=True
    )
    player_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("players.id", ondelete="SET NULL"), index=True
    )
    text: Mapped[str] = mapped_column(Text, nullable=False)
    due_date: Mapped[date | None] = mapped_column(Date)
    source: Mapped[str] = mapped_column(String(10), nullable=False, default="coach", server_default="coach")
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="scheduled", server_default="scheduled"
    )
    priority: Mapped[str] = mapped_column(
        String(10), nullable=False, default="medium", server_default="medium"
    )
    kind: Mapped[str] = mapped_column(String(20), nullable=False, default="note", server_default="note")
    # What the task is related to, shown and linked in the tasks table
    event_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("events.id", ondelete="SET NULL"), index=True
    )
    opponent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("opponents.id", ondelete="SET NULL"), index=True
    )
    source_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sources.id", ondelete="SET NULL"), index=True
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))  # a Supabase user id
    created_at: Mapped[datetime] = created_at_col()


class VodMarker(Base):
    __tablename__ = "vod_markers"
    __table_args__ = (one_of("kind", MARKER_KINDS, "ck_vod_markers_kind"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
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
    __table_args__ = (UniqueConstraint("team_id", "term", name="uq_glossary_terms_team_term"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
    term: Mapped[str] = mapped_column(String(100), nullable=False)
    aliases: Mapped[list[str]] = mapped_column(
        ARRAY(String(100)), nullable=False, default=list, server_default="{}"
    )
    created_at: Mapped[datetime] = created_at_col()


class VodDrawing(Base):
    __tablename__ = "vod_drawings"
    __table_args__ = (one_of("category", DRAWING_CATEGORIES, "ck_vod_drawings_category"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
    source_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sources.id", ondelete="CASCADE"), nullable=False, index=True
    )
    seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    label: Mapped[str | None] = mapped_column(String(500))
    # The details panel. TODO: link a drawing to a scouting report once those exist.
    category: Mapped[str | None] = mapped_column(String(30))
    observation: Mapped[str | None] = mapped_column(Text)
    takeaway: Mapped[str | None] = mapped_column(Text)
    # Each shape has an id and its author's id and name; see app/services/drawing.py
    shapes: Mapped[list] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    created_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    created_by_name: Mapped[str | None] = mapped_column(String(60))
    created_at: Mapped[datetime] = created_at_col()


class Board(Base):
    """A blank whiteboard for brainstorming, with the same shapes as a VOD drawing."""

    __tablename__ = "boards"

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    shapes: Mapped[list] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    created_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    created_by_name: Mapped[str | None] = mapped_column(String(60))
    created_at: Mapped[datetime] = created_at_col()


class Draft(Base):
    """One game's draft. Games of a series share series_id. See services/draft_suggestions.py for the turn order."""

    __tablename__ = "drafts"
    __table_args__ = (
        UniqueConstraint("series_id", "game", name="uq_drafts_series_game"),
        one_of("our_side", ("blue", "red"), "ck_drafts_our_side"),
        one_of("result", ("win", "loss"), "ck_drafts_result"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
    series_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    game: Mapped[int] = mapped_column(Integer, nullable=False)
    opponent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("opponents.id", ondelete="SET NULL")
    )
    patch: Mapped[str | None] = mapped_column(String(20))
    fearless: Mapped[bool] = mapped_column(Boolean, nullable=False)
    our_side: Mapped[str] = mapped_column(String(10), nullable=False)
    we_pick_first: Mapped[bool] = mapped_column(Boolean, nullable=False)  # chosen apart from the side since 2026
    # {"pools": {player id: [champion ids]}, "priority": [ids], "bans": [ids]}
    prep: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default="{}")
    # Champion ids in turn order, null for a missed turn
    turns: Mapped[list] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")
    # {"ours": {role: id}, "theirs": {role: id}, "style", "win_condition", "notes"}
    plan: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default="{}")
    result: Mapped[str | None] = mapped_column(String(10))
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    created_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    created_by_name: Mapped[str | None] = mapped_column(String(60))
    created_at: Mapped[datetime] = created_at_col()


class TeamComp(Base):
    """A line-up the team plays often, kept as a note. Not linked to any draft."""

    __tablename__ = "team_comps"

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    positions: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default="{}")  # {role: champion id}
    style: Mapped[str | None] = mapped_column(String(20))
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    created_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    created_by_name: Mapped[str | None] = mapped_column(String(60))
    created_at: Mapped[datetime] = created_at_col()


class PatchNote(Base):
    """A League of Legends patch, read from Riot's news pages. The same for every team."""

    __tablename__ = "patch_notes"

    version: Mapped[str] = mapped_column(String(20), primary_key=True)  # such as "26.24"
    url: Mapped[str] = mapped_column(Text, nullable=False)
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    # {"champions": [...], "items": [...], "skins": [names], "chromas": [names]}; see services/patch_notes.py
    content: Mapped[dict] = mapped_column(JSONB, nullable=False)
    checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class AccessCode(Base):
    """Created and redeemed by SQL functions in the database, not by the API."""

    __tablename__ = "access_codes"

    id: Mapped[uuid.UUID] = uuid_pk()
    code_hash: Mapped[str] = mapped_column(Text, nullable=False)
    label: Mapped[str] = mapped_column(String(50), nullable=False, unique=True)
    uses: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    max_uses: Mapped[int | None] = mapped_column(Integer)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    created_at: Mapped[datetime] = created_at_col()


class AccessCodeClaim(Base):
    __tablename__ = "access_code_claims"

    id: Mapped[uuid.UUID] = uuid_pk()
    code_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("access_codes.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, unique=True)
    claimed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    team_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("teams.id", ondelete="CASCADE"), unique=True
    )
    redeemed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class RedeemAttempt(Base):
    __tablename__ = "redeem_attempts"
    __table_args__ = (Index("ix_redeem_attempts_user_created", "user_id", "created_at"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    success: Mapped[bool] = mapped_column(Boolean, nullable=False)
    created_at: Mapped[datetime] = created_at_col()


class TeamMember(Base):
    __tablename__ = "team_members"
    __table_args__ = (
        one_of("role", MEMBER_ROLES, "ck_team_members_role"),
        UniqueConstraint("team_id", "user_id", name="uq_team_members_team_user"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, unique=True)
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    display_name: Mapped[str] = mapped_column(String(60), nullable=False)
    avatar_url: Mapped[str | None] = mapped_column(Text)
    player_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("players.id", ondelete="SET NULL"), index=True
    )
    tour_done: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    created_at: Mapped[datetime] = created_at_col()


class TeamInvite(Base):
    __tablename__ = "team_invites"
    __table_args__ = (
        one_of("role", ("coach", "analyst", "player"), "ck_team_invites_role"),
        Index(
            "uq_team_invites_active_role",
            "team_id",
            "role",
            unique=True,
            postgresql_where=text("revoked_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    token_hash: Mapped[str] = mapped_column(CHAR(64), nullable=False, unique=True)
    token_ciphertext: Mapped[str] = mapped_column(Text, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    created_at: Mapped[datetime] = created_at_col()


ASK_USAGE_STATUSES = ("pending", "used")


class AskUsage(Base):
    """One Ask Ryze question that needed the AI model.

    A row is pending while the model is answering and used once it answered. A failed
    request deletes its pending row, so provider errors never count against the member.
    """

    __tablename__ = "ask_usage"
    __table_args__ = (
        one_of("status", ASK_USAGE_STATUSES, "ck_ask_usage_status"),
        Index("ix_ask_usage_user_created", "user_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="pending", server_default="pending")
    created_at: Mapped[datetime] = created_at_col()


class AskCache(Base):
    """A model answer kept for one member, keyed by their question and the evidence it used."""

    __tablename__ = "ask_cache"
    __table_args__ = (UniqueConstraint("user_id", "cache_key", name="uq_ask_cache_user_key"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    cache_key: Mapped[str] = mapped_column(CHAR(64), nullable=False)
    answer: Mapped[dict] = mapped_column(JSONB, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    created_at: Mapped[datetime] = created_at_col()


ASK_TURN_KINDS = ("help", "tasks", "lookup", "ai")


class AskTurn(Base):
    """One answered Ask Ryze question in a member's chat, private to that member.

    scope keeps the player, opponent and file the question was about, so a follow-up that
    names none of them can carry on with the same ones.
    """

    __tablename__ = "ask_turns"
    __table_args__ = (
        one_of("kind", ASK_TURN_KINDS, "ck_ask_turns_kind"),
        Index("ix_ask_turns_user_created", "user_id", "created_at"),
        Index("ix_ask_turns_chat_created", "chat_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    team_id: Mapped[uuid.UUID] = team_fk()
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    chat_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    question: Mapped[str] = mapped_column(String(1000), nullable=False)
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    answer: Mapped[dict] = mapped_column(JSONB, nullable=False)
    scope: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = created_at_col()
