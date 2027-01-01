"""Team comps: line-ups a team plays often, kept as notes.

Revision ID: 0021_team_comps
Revises: 0020_drafts
"""

from collections.abc import Sequence
from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0021_team_comps"
down_revision: Union[str, Sequence[str], None] = "0020_drafts"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "team_comps",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "team_id", postgresql.UUID(as_uuid=True),
            sa.ForeignKey("teams.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("positions", postgresql.JSONB(), server_default="{}", nullable=False),
        sa.Column("style", sa.String(20), nullable=True),
        sa.Column("notes", sa.Text(), server_default="", nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_by_name", sa.String(60), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_team_comps_team_id", "team_comps", ["team_id"])
    # Like every other table: the browser reaches data only through the API.
    op.execute("ALTER TABLE team_comps ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("team_comps")
