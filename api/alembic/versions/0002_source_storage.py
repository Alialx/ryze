"""Uploaded media in R2 or a local folder: storage fields on sources.

Revision ID: 0002_source_storage
Revises: 0001_initial
Create Date: 2026-12-12

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0002_source_storage"
down_revision: Union[str, Sequence[str], None] = "0001_initial"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # A rename, so every existing value is kept.
    op.alter_column("sources", "path", new_column_name="object_key")
    op.add_column(
        "sources",
        sa.Column("storage_backend", sa.String(10), nullable=False, server_default="local"),
    )
    op.add_column("sources", sa.Column("review_key", sa.String(1000), nullable=True))
    op.add_column("sources", sa.Column("thumbs_key", sa.String(1000), nullable=True))
    op.add_column("sources", sa.Column("duration_seconds", sa.Integer(), nullable=True))
    op.add_column("sources", sa.Column("quick_hash", sa.String(64), nullable=True))
    op.add_column("sources", sa.Column("upload_id", sa.Text(), nullable=True))
    op.create_unique_constraint("uq_sources_quick_hash", "sources", ["quick_hash"])
    op.create_check_constraint(
        "ck_sources_storage_backend", "sources", "storage_backend IN ('local', 'r2')"
    )
    op.drop_constraint("ck_sources_status", "sources", type_="check")
    op.create_check_constraint(
        "ck_sources_status",
        "sources",
        "status IN ('uploading', 'queued', 'processing', 'ready', 'failed')",
    )


def downgrade() -> None:
    op.execute("UPDATE sources SET status = 'failed' WHERE status = 'uploading'")
    op.drop_constraint("ck_sources_status", "sources", type_="check")
    op.create_check_constraint(
        "ck_sources_status", "sources", "status IN ('queued', 'processing', 'ready', 'failed')"
    )
    op.drop_constraint("ck_sources_storage_backend", "sources", type_="check")
    op.drop_constraint("uq_sources_quick_hash", "sources", type_="unique")
    for column in (
        "upload_id",
        "quick_hash",
        "duration_seconds",
        "thumbs_key",
        "review_key",
        "storage_backend",
    ):
        op.drop_column("sources", column)
    op.alter_column("sources", "object_key", new_column_name="path")
