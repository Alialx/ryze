"""One saved thumbnail for each VOD.

Revision ID: 0017_vod_posters
Revises: 0016_whiteboards
"""

from collections.abc import Sequence
from typing import Union

import sqlalchemy as sa
from alembic import op

revision: str = "0017_vod_posters"
down_revision: Union[str, Sequence[str], None] = "0016_whiteboards"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Empty until the API makes the picture, just after upload or the first time the VOD is listed.
    op.add_column("sources", sa.Column("poster_key", sa.String(1000), nullable=True))


def downgrade() -> None:
    op.drop_column("sources", "poster_key")
