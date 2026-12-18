"""Add editable metadata to sources.

Revision ID: 0007_source_metadata
Revises: 0006_home_tasks
"""

from collections.abc import Sequence
from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0007_source_metadata"
down_revision: Union[str, Sequence[str], None] = "0006_home_tasks"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("sources", sa.Column("title", sa.String(length=200), nullable=True))
    op.add_column("sources", sa.Column("description", sa.Text(), nullable=True))
    op.add_column(
        "sources",
        sa.Column(
            "tags",
            postgresql.ARRAY(sa.String()),
            server_default=sa.text("'{}'"),
            nullable=False,
        ),
    )


def downgrade() -> None:
    op.drop_column("sources", "tags")
    op.drop_column("sources", "description")
    op.drop_column("sources", "title")