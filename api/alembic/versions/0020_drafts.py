"""Drafts: one row per game, grouped into a series.

Revision ID: 0020_drafts
Revises: 0019_patch_notes
"""

from collections.abc import Sequence
from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0020_drafts"
down_revision: Union[str, Sequence[str], None] = "0019_patch_notes"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "drafts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "team_id", postgresql.UUID(as_uuid=True),
            sa.ForeignKey("teams.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("series_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("game", sa.Integer(), nullable=False),
        sa.Column(
            "opponent_id", postgresql.UUID(as_uuid=True),
            sa.ForeignKey("opponents.id", ondelete="SET NULL"), nullable=True,
        ),
        sa.Column("patch", sa.String(20), nullable=True),
        sa.Column("fearless", sa.Boolean(), nullable=False),
        sa.Column("our_side", sa.String(10), nullable=False),
        sa.Column("we_pick_first", sa.Boolean(), nullable=False),
        sa.Column("prep", postgresql.JSONB(), server_default="{}", nullable=False),
        sa.Column("turns", postgresql.JSONB(), server_default="[]", nullable=False),
        sa.Column("plan", postgresql.JSONB(), server_default="{}", nullable=False),
        sa.Column("result", sa.String(10), nullable=True),
        sa.Column("version", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_by_name", sa.String(60), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("series_id", "game", name="uq_drafts_series_game"),
        sa.CheckConstraint("our_side IN ('blue', 'red')", name="ck_drafts_our_side"),
        sa.CheckConstraint("result IN ('win', 'loss')", name="ck_drafts_result"),
    )
    op.create_index("ix_drafts_team_id", "drafts", ["team_id"])
    # Like every other table: the browser reaches data only through the API.
    op.execute("ALTER TABLE drafts ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("drafts")
