"""League of Legends patch notes, read once a day and shared by every team.

Revision ID: 0019_patch_notes
Revises: 0018_drawing_details
"""

from collections.abc import Sequence
from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0019_patch_notes"
down_revision: Union[str, Sequence[str], None] = "0018_drawing_details"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "patch_notes",
        sa.Column("version", sa.String(20), primary_key=True),
        sa.Column("url", sa.Text(), nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("content", postgresql.JSONB(), nullable=False),
        sa.Column("checked_at", sa.DateTime(timezone=True), nullable=False),
    )
    # Like every other table: the browser reaches data only through the API.
    op.execute("ALTER TABLE patch_notes ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("patch_notes")
