"""Initial schema: every table from the brief's data model, with pgvector.

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-12

"""
from typing import Sequence, Union

import pgvector.sqlalchemy
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0001_initial"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

ROLES = ("top", "jungle", "mid", "bot", "support")
EVENT_TYPES = ("scrim", "match", "review", "one_on_one")
SOURCE_KINDS = ("vod", "audio", "pdf", "image", "note", "sheet")
SOURCE_STATUSES = ("queued", "processing", "ready", "failed")
PHASES = ("draft", "early", "mid", "late")
TOPICS = ("laning", "vision", "objectives", "teamfight", "rotation", "draft", "communication", "mental")
AUTHORS = ("ai", "human")
INSIGHT_STATUSES = ("suggested", "approved")
MARKER_KINDS = ("event", "note")


def one_of(column: str, values: tuple[str, ...], name: str) -> sa.CheckConstraint:
    allowed = ", ".join(f"'{v}'" for v in values)
    return sa.CheckConstraint(f"{column} IN ({allowed})", name=name)


def id_col() -> sa.Column:
    return sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True)


def created_at_col() -> sa.Column:
    return sa.Column(
        "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )


def fk(column: str, target: str, ondelete: str, nullable: bool) -> sa.Column:
    return sa.Column(
        column,
        postgresql.UUID(as_uuid=True),
        sa.ForeignKey(target, ondelete=ondelete),
        nullable=nullable,
        index=True,
    )


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")

    op.create_table(
        "teams",
        id_col(),
        sa.Column("name", sa.String(200), nullable=False),
        created_at_col(),
    )

    op.create_table(
        "players",
        id_col(),
        fk("team_id", "teams.id", "CASCADE", nullable=False),
        sa.Column("ign", sa.String(100), nullable=False),
        sa.Column("role", sa.String(20), nullable=False),
        created_at_col(),
        one_of("role", ROLES, "ck_players_role"),
    )

    op.create_table(
        "opponents",
        id_col(),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("region", sa.String(50), nullable=True),
        created_at_col(),
    )

    op.create_table(
        "events",
        id_col(),
        sa.Column("type", sa.String(20), nullable=False),
        fk("opponent_id", "opponents.id", "SET NULL", nullable=True),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False, index=True),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("gcal_event_id", sa.String(255), nullable=True),
        created_at_col(),
        one_of("type", EVENT_TYPES, "ck_events_type"),
    )

    op.create_table(
        "sources",
        id_col(),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("filename", sa.String(500), nullable=False),
        sa.Column("path", sa.String(1000), nullable=False),
        sa.Column("mime", sa.String(200), nullable=True),
        sa.Column("size_bytes", sa.BigInteger(), nullable=True),
        sa.Column("status", sa.String(20), nullable=False, server_default="queued"),
        sa.Column("stage", sa.String(50), nullable=True),
        sa.Column("error", sa.Text(), nullable=True),
        fk("event_id", "events.id", "SET NULL", nullable=True),
        sa.Column("uploaded_by", sa.String(200), nullable=True),
        created_at_col(),
        one_of("kind", SOURCE_KINDS, "ck_sources_kind"),
        one_of("status", SOURCE_STATUSES, "ck_sources_status"),
    )

    op.create_table(
        "transcripts",
        id_col(),
        fk("source_id", "sources.id", "CASCADE", nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column(
            "segments", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")
        ),
        created_at_col(),
    )

    op.create_table(
        "insights",
        id_col(),
        fk("source_id", "sources.id", "CASCADE", nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column(
            "player_ids",
            postgresql.ARRAY(postgresql.UUID(as_uuid=True)),
            nullable=False,
            server_default="{}",
        ),
        fk("opponent_id", "opponents.id", "SET NULL", nullable=True),
        sa.Column("phase", sa.String(20), nullable=True),
        sa.Column("topic", sa.String(30), nullable=True),
        sa.Column("vod_seconds", sa.Integer(), nullable=True),
        sa.Column("author", sa.String(10), nullable=False, server_default="ai"),
        sa.Column("status", sa.String(20), nullable=False, server_default="suggested"),
        sa.Column("embedding", pgvector.sqlalchemy.Vector(384), nullable=True),
        created_at_col(),
        one_of("phase", PHASES, "ck_insights_phase"),
        one_of("topic", TOPICS, "ck_insights_topic"),
        one_of("author", AUTHORS, "ck_insights_author"),
        one_of("status", INSIGHT_STATUSES, "ck_insights_status"),
    )

    op.create_table(
        "action_items",
        id_col(),
        fk("insight_id", "insights.id", "CASCADE", nullable=False),
        fk("player_id", "players.id", "SET NULL", nullable=True),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("done", sa.Boolean(), nullable=False, server_default=sa.false()),
        created_at_col(),
    )

    op.create_table(
        "vod_markers",
        id_col(),
        fk("source_id", "sources.id", "CASCADE", nullable=False),
        sa.Column("seconds", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("label", sa.String(500), nullable=False),
        fk("insight_id", "insights.id", "SET NULL", nullable=True),
        created_at_col(),
        one_of("kind", MARKER_KINDS, "ck_vod_markers_kind"),
    )

    op.create_table(
        "glossary_terms",
        id_col(),
        sa.Column("term", sa.String(100), nullable=False, unique=True),
        sa.Column(
            "aliases", postgresql.ARRAY(sa.String(100)), nullable=False, server_default="{}"
        ),
        created_at_col(),
    )


def downgrade() -> None:
    for table in (
        "glossary_terms",
        "vod_markers",
        "action_items",
        "insights",
        "transcripts",
        "sources",
        "events",
        "opponents",
        "players",
        "teams",
    ):
        op.drop_table(table)
    # The vector extension is left installed: Supabase manages extensions per project.
