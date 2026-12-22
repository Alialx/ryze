"""Keep onboarding resumable until the head coach explicitly finishes it.

Revision ID: 0013_resume_setup_until_finished
Revises: 0012_source_uploader_identity
"""

import importlib.util
from collections.abc import Sequence
from pathlib import Path
from typing import Union

from alembic import op

revision: str = "0013_resume_setup_until_finished"
down_revision: Union[str, Sequence[str], None] = "0012_source_uploader_identity"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def previous_module():
    migration = Path(__file__).with_name("0011_many_teams_per_code.py")
    spec = importlib.util.spec_from_file_location("many_teams_per_code", migration)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def upgrade() -> None:
    sql = previous_module().REDEEM_ACCESS_CODE
    old_condition = """    unfinished := EXISTS (
        SELECT 1 FROM access_code_claims c
        WHERE c.user_id = current_user_id AND c.team_id = existing_team AND c.redeemed_at IS NULL)
      AND (SELECT count(*) FROM team_members m WHERE m.team_id = existing_team) <= 1;"""
    new_condition = """    unfinished := EXISTS (
        SELECT 1 FROM access_code_claims c
        WHERE c.user_id = current_user_id AND c.team_id = existing_team AND c.redeemed_at IS NULL);"""
    if old_condition not in sql:
        raise RuntimeError("The expected setup condition was not found in migration 0011")
    op.execute(sql.replace(old_condition, new_condition))
    op.execute("REVOKE ALL ON FUNCTION redeem_access_code(text) FROM PUBLIC, anon, authenticated, service_role")
    op.execute("GRANT EXECUTE ON FUNCTION redeem_access_code(text) TO authenticated")


def downgrade() -> None:
    op.execute(previous_module().REDEEM_ACCESS_CODE)
    op.execute("REVOKE ALL ON FUNCTION redeem_access_code(text) FROM PUBLIC, anon, authenticated, service_role")
    op.execute("GRANT EXECUTE ON FUNCTION redeem_access_code(text) TO authenticated")