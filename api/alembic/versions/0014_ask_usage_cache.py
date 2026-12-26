"""Ask Ryze: per-member AI question usage and cached model answers.

Revision ID: 0014_ask_usage_cache
Revises: 0013_resume_setup_until_finished
"""

from collections.abc import Sequence
from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0014_ask_usage_cache"
down_revision: Union[str, Sequence[str], None] = "0013_resume_setup_until_finished"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLES = ("ask_usage", "ask_cache")


def upgrade() -> None:
    op.create_table(
        "ask_usage",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "team_id", postgresql.UUID(as_uuid=True),
            sa.ForeignKey("teams.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(10), nullable=False, server_default="pending"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("status IN ('pending', 'used')", name="ck_ask_usage_status"),
    )
    op.create_index("ix_ask_usage_team_id", "ask_usage", ["team_id"])
    op.create_index("ix_ask_usage_user_created", "ask_usage", ["user_id", "created_at"])

    op.create_table(
        "ask_cache",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "team_id", postgresql.UUID(as_uuid=True),
            sa.ForeignKey("teams.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("cache_key", sa.CHAR(64), nullable=False),
        sa.Column("answer", postgresql.JSONB(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("user_id", "cache_key", name="uq_ask_cache_user_key"),
    )
    op.create_index("ix_ask_cache_team_id", "ask_cache", ["team_id"])
    op.create_index("ix_ask_cache_expires_at", "ask_cache", ["expires_at"])

    # Like every other table: the browser reaches data only through the API.
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("ask_cache")
    op.drop_table("ask_usage")
