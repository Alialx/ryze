"""Ask Ryze: saved chat turns, one row per answered question.

Revision ID: 0015_ask_turns
Revises: 0014_ask_usage_cache
"""

from collections.abc import Sequence
from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0015_ask_turns"
down_revision: Union[str, Sequence[str], None] = "0014_ask_usage_cache"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "ask_turns",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "team_id", postgresql.UUID(as_uuid=True),
            sa.ForeignKey("teams.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("chat_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("question", sa.String(1000), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("answer", postgresql.JSONB(), nullable=False),
        sa.Column("scope", postgresql.JSONB(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("kind IN ('help', 'tasks', 'lookup', 'ai')", name="ck_ask_turns_kind"),
    )
    op.create_index("ix_ask_turns_team_id", "ask_turns", ["team_id"])
    op.create_index("ix_ask_turns_user_created", "ask_turns", ["user_id", "created_at"])
    op.create_index("ix_ask_turns_chat_created", "ask_turns", ["chat_id", "created_at"])
    # Like every other table: the browser reaches data only through the API.
    op.execute("ALTER TABLE ask_turns ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("ask_turns")
