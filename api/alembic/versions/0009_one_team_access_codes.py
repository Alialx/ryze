"""Every access code starts one new team: drop the dev-team and multi-use options.

Revision ID: 0009_one_team_access_codes
Revises: 0008_team_members_invites
"""

import importlib.util
from collections.abc import Sequence
from pathlib import Path
from typing import Union

from alembic import op

revision: str = "0009_one_team_access_codes"
down_revision: Union[str, Sequence[str], None] = "0008_team_members_invites"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OLD_SIGNATURE = "create_access_codes(int, text, date, boolean, int)"
NEW_SIGNATURE = "create_access_codes(int, text, date)"

CREATE_ACCESS_CODES = """
CREATE FUNCTION create_access_codes(
  code_count int,
  prefix text,
  last_day date
) RETURNS TABLE (label text, code text)
LANGUAGE plpgsql SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  -- 32 characters without 0, O, 1 and I, so a random byte maps evenly onto them
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  series text := split_part(prefix, '-', 2);
  next_number int;
  random_bytes bytea;
  new_label text;
  new_code text;
BEGIN
  IF prefix !~ '^[A-Z]+-[A-Z]+$' THEN
    RAISE EXCEPTION 'The prefix must look like RYZE-J';
  END IF;
  IF code_count NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Ask for 1 to 100 codes';
  END IF;
  IF last_day < current_date THEN
    RAISE EXCEPTION 'The last day is in the past';
  END IF;

  LOCK TABLE access_codes IN SHARE ROW EXCLUSIVE MODE;
  SELECT coalesce(max(substr(c.label, length(series) + 1)::int), 0) INTO next_number
  FROM access_codes c WHERE c.label ~ ('^' || series || '[0-9]+$');

  FOR i IN 1..code_count LOOP
    next_number := next_number + 1;
    new_label := series || lpad(next_number::text, greatest(2, length(next_number::text)), '0');
    random_bytes := extensions.gen_random_bytes(5);
    new_code := split_part(prefix, '-', 1) || '-' || new_label || '-';
    FOR n IN 0..4 LOOP
      new_code := new_code || substr(alphabet, (get_byte(random_bytes, n) & 31) + 1, 1);
    END LOOP;

    -- One code creates one team; everyone else joins through invite links.
    INSERT INTO access_codes (id, code_hash, label, team_id, max_uses, expires_at)
    VALUES (
      gen_random_uuid(),
      extensions.crypt(new_code, extensions.gen_salt('bf', 8)),
      new_label,
      NULL,
      1,
      (last_day + 1)::timestamp AT TIME ZONE 'UTC'
    );
    label := new_label;
    code := new_code;
    RETURN NEXT;
  END LOOP;
END;
$$
"""


def lock_down(signature: str) -> None:
    # Supabase grants every new function to its API roles by default, so take that back.
    op.execute(f"REVOKE ALL ON FUNCTION {signature} FROM PUBLIC, anon, authenticated, service_role")


def upgrade() -> None:
    op.execute(f"DROP FUNCTION {OLD_SIGNATURE}")
    op.execute(CREATE_ACCESS_CODES)
    lock_down(NEW_SIGNATURE)


def downgrade() -> None:
    op.execute(f"DROP FUNCTION {NEW_SIGNATURE}")
    spec = importlib.util.spec_from_file_location(
        "access_and_teams", Path(__file__).with_name("0003_access_and_teams.py")
    )
    previous = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(previous)
    op.execute(previous.CREATE_ACCESS_CODES)
    lock_down(OLD_SIGNATURE)
