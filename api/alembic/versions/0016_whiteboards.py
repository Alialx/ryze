"""Whiteboards: blank boards, live versions, and who drew each shape.

Revision ID: 0016_whiteboards
Revises: 0015_ask_turns
"""

from collections.abc import Sequence
from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0016_whiteboards"
down_revision: Union[str, Sequence[str], None] = "0015_ask_turns"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Drawings saved before now came from the template team, where the head coach drew them.
# Shapes need an id so one can be erased without touching the others.
IDENTIFY_SHAPES = """
UPDATE vod_drawings SET shapes = (
  SELECT jsonb_agg(
    shape || jsonb_build_object(
      'id', gen_random_uuid()::text, 'author_id', NULL, 'author_name', 'Head coach'
    ) ORDER BY n
  )
  FROM jsonb_array_elements(shapes) WITH ORDINALITY AS s(shape, n)
)
WHERE jsonb_array_length(shapes) > 0 AND NOT (shapes->0 ? 'id')
"""


def upgrade() -> None:
    # The version goes up with every change, so live streams can tell when they missed one.
    op.add_column("vod_drawings", sa.Column("version", sa.Integer(), server_default="0", nullable=False))
    op.add_column("vod_drawings", sa.Column("created_by_name", sa.String(60), nullable=True))
    op.execute(IDENTIFY_SHAPES)

    op.create_table(
        "boards",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "team_id", postgresql.UUID(as_uuid=True),
            sa.ForeignKey("teams.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("shapes", postgresql.JSONB(), server_default="[]", nullable=False),
        sa.Column("version", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_by_name", sa.String(60), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_boards_team_id", "boards", ["team_id"])
    # Like every other table: the browser reaches data only through the API.
    op.execute("ALTER TABLE boards ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("boards")
    op.drop_column("vod_drawings", "created_by_name")
    op.drop_column("vod_drawings", "version")
