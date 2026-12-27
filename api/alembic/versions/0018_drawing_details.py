"""A category, observation and coaching takeaway for each saved drawing.

Revision ID: 0018_drawing_details
Revises: 0017_vod_posters
"""

from collections.abc import Sequence
from typing import Union

import sqlalchemy as sa
from alembic import op

revision: str = "0018_drawing_details"
down_revision: Union[str, Sequence[str], None] = "0017_vod_posters"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

CATEGORIES = (
    "macro", "jungle_pathing", "objective_setup", "teamfight", "vision", "positioning", "draft_execution", "other",
)


def upgrade() -> None:
    op.add_column("vod_drawings", sa.Column("category", sa.String(30), nullable=True))
    op.add_column("vod_drawings", sa.Column("observation", sa.Text(), nullable=True))
    op.add_column("vod_drawings", sa.Column("takeaway", sa.Text(), nullable=True))
    allowed = ", ".join(f"'{c}'" for c in CATEGORIES)
    op.create_check_constraint("ck_vod_drawings_category", "vod_drawings", f"category IN ({allowed})")


def downgrade() -> None:
    op.drop_constraint("ck_vod_drawings_category", "vod_drawings", type_="check")
    op.drop_column("vod_drawings", "takeaway")
    op.drop_column("vod_drawings", "observation")
    op.drop_column("vod_drawings", "category")
