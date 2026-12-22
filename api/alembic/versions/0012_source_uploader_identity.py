"""Track source ownership by stable user ID instead of display name.

Revision ID: 0012_source_uploader_identity
Revises: 0011_many_teams_per_code
"""

from collections.abc import Sequence
from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0012_source_uploader_identity"
down_revision: Union[str, Sequence[str], None] = "0011_many_teams_per_code"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "sources",
        sa.Column(
            "uploaded_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("team_members.user_id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index("ix_sources_uploaded_by_user_id", "sources", ["uploaded_by_user_id"])
    op.execute(
        """
        WITH members AS (
            SELECT team_id, display_name, user_id,
                   count(*) OVER (PARTITION BY team_id, display_name) AS member_count
            FROM team_members
        )
        UPDATE sources AS s
        SET uploaded_by_user_id = m.user_id
        FROM members AS m
        WHERE m.member_count = 1
          AND s.team_id = m.team_id
          AND s.uploaded_by = m.display_name
        """
    )


def downgrade() -> None:
    op.drop_index("ix_sources_uploaded_by_user_id", table_name="sources")
    op.drop_column("sources", "uploaded_by_user_id")