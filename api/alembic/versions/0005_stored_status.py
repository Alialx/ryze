"""A source can be stored without processing.

Coaches may keep a file without transcribing, reading or tagging it. Such a source has
status "stored" and can be processed later.

Revision ID: 0005_stored_status
Revises: 0004_template_and_roles
"""

from collections.abc import Sequence
from typing import Union

from alembic import op

revision: str = "0005_stored_status"
down_revision: Union[str, Sequence[str], None] = "0004_template_and_roles"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

BEFORE = "status IN ('uploading', 'queued', 'processing', 'ready', 'failed')"
AFTER = "status IN ('uploading', 'queued', 'processing', 'ready', 'stored', 'failed')"


def upgrade() -> None:
    op.drop_constraint("ck_sources_status", "sources", type_="check")
    op.create_check_constraint("ck_sources_status", "sources", AFTER)


def downgrade() -> None:
    # Stored files go back to queued, the closest status that existed before.
    op.execute("UPDATE sources SET status = 'queued' WHERE status = 'stored'")
    op.drop_constraint("ck_sources_status", "sources", type_="check")
    op.create_check_constraint("ck_sources_status", "sources", BEFORE)
