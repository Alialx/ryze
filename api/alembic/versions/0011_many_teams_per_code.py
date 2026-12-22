"""One access code can start many teams: one per person who enters it.

Each person who enters a code gets their own claim row, which later holds the team they
create and when they finished its setup. The code itself no longer points at a team.
`max_uses` empty means no limit; a use is counted when a setup finishes.

Revision ID: 0011_many_teams_per_code
Revises: 0010_finish_team_setup
"""

import importlib.util
from collections.abc import Sequence
from pathlib import Path
from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0011_many_teams_per_code"
down_revision: Union[str, Sequence[str], None] = "0010_finish_team_setup"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OLD_CREATE_SIGNATURE = "create_access_codes(int, text, date)"
NEW_CREATE_SIGNATURE = "create_access_codes(int, text, date, int)"


def previous_module(filename: str, name: str):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


REDEEM_ACCESS_CODE = """
CREATE OR REPLACE FUNCTION redeem_access_code(code text) RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  current_user_id uuid := auth.uid();
  entered text := upper(btrim(code));
  found access_codes%ROWTYPE;
  existing_team uuid;
  unfinished boolean;
BEGIN
  IF current_user_id IS NULL THEN
    RETURN json_build_object('error', 'not_signed_in', 'message', 'Sign in first');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(current_user_id::text, 0));

  IF (SELECT count(*) FROM redeem_attempts a
      WHERE a.user_id = current_user_id AND NOT a.success
        AND a.created_at > now() - interval '10 minutes') >= 5 THEN
    RETURN json_build_object('error', 'too_many_attempts',
                             'message', 'Too many attempts. Try again in 10 minutes');
  END IF;

  IF length(entered) BETWEEN 1 AND 64 THEN
    SELECT * INTO found FROM access_codes c
    WHERE NOT c.revoked AND c.expires_at > now()
      AND c.code_hash = extensions.crypt(entered, c.code_hash)
    LIMIT 1;
  END IF;

  IF found.id IS NULL THEN
    INSERT INTO redeem_attempts (id, user_id, success)
    VALUES (gen_random_uuid(), current_user_id, false);
    RETURN json_build_object('error', 'invalid_code', 'message', 'Invalid or expired code');
  END IF;

  -- Already in a team: carry on with its setup if it isn't finished, otherwise open it.
  SELECT m.team_id INTO existing_team FROM team_members m WHERE m.user_id = current_user_id;
  IF existing_team IS NOT NULL THEN
    unfinished := EXISTS (
        SELECT 1 FROM access_code_claims c
        WHERE c.user_id = current_user_id AND c.team_id = existing_team AND c.redeemed_at IS NULL)
      AND (SELECT count(*) FROM team_members m WHERE m.team_id = existing_team) <= 1;
    INSERT INTO redeem_attempts (id, user_id, success)
    VALUES (gen_random_uuid(), current_user_id, true);
    RETURN json_build_object('status', CASE WHEN unfinished THEN 'setup' ELSE 'member' END,
                             'team_id', existing_team);
  END IF;

  IF found.max_uses IS NOT NULL AND found.uses >= found.max_uses THEN
    INSERT INTO redeem_attempts (id, user_id, success)
    VALUES (gen_random_uuid(), current_user_id, false);
    RETURN json_build_object('error', 'invalid_code', 'message', 'Invalid or expired code');
  END IF;

  -- Everyone with the code creates their own team.
  INSERT INTO access_code_claims (id, code_id, user_id, claimed_at)
  VALUES (gen_random_uuid(), found.id, current_user_id, now())
  ON CONFLICT (user_id) DO UPDATE
  SET code_id = EXCLUDED.code_id, claimed_at = EXCLUDED.claimed_at, team_id = NULL, redeemed_at = NULL;

  INSERT INTO redeem_attempts (id, user_id, success)
  VALUES (gen_random_uuid(), current_user_id, true);

  RETURN json_build_object('status', 'create');
END;
$$
"""

CREATE_ACCESS_CODES = """
CREATE FUNCTION create_access_codes(
  code_count int,
  prefix text,
  last_day date,
  teams_per_code int DEFAULT NULL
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
  IF teams_per_code IS NOT NULL AND teams_per_code < 1 THEN
    RAISE EXCEPTION 'teams_per_code must be at least 1, or null for no limit';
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

    -- Each person who enters the code creates their own team; null means no limit.
    INSERT INTO access_codes (id, code_hash, label, max_uses, expires_at)
    VALUES (
      gen_random_uuid(),
      extensions.crypt(new_code, extensions.gen_salt('bf', 8)),
      new_label,
      teams_per_code,
      (last_day + 1)::timestamp AT TIME ZONE 'UTC'
    );
    label := new_label;
    code := new_code;
    RETURN NEXT;
  END LOOP;
END;
$$
"""


def lock_down_create(signature: str) -> None:
    # Supabase grants every new function to its API roles by default, so take that back.
    op.execute(f"REVOKE ALL ON FUNCTION {signature} FROM PUBLIC, anon, authenticated, service_role")


def grant_redeem() -> None:
    op.execute("REVOKE ALL ON FUNCTION redeem_access_code(text) FROM PUBLIC, anon, authenticated, service_role")
    op.execute("GRANT EXECUTE ON FUNCTION redeem_access_code(text) TO authenticated")


def upgrade() -> None:
    op.create_table(
        "access_code_claims",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "code_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("access_codes.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False, unique=True),
        sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "team_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("teams.id", ondelete="CASCADE"),
            nullable=True,
            unique=True,
        ),
        sa.Column("redeemed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.execute("ALTER TABLE access_code_claims ENABLE ROW LEVEL SECURITY")
    # Keep the claims and teams made so far.
    op.execute(
        """
        INSERT INTO access_code_claims (id, code_id, user_id, claimed_at, team_id, redeemed_at)
        SELECT gen_random_uuid(), c.id, c.claimed_by, coalesce(c.claimed_at, now()), c.team_id, c.redeemed_at
        FROM access_codes c
        WHERE c.claimed_by IS NOT NULL
        ON CONFLICT DO NOTHING
        """
    )
    op.alter_column("access_codes", "max_uses", nullable=True, server_default=None)
    # Codes made for one team each (migration 0009) now start any number of teams.
    op.execute("UPDATE access_codes SET max_uses = NULL WHERE max_uses = 1")
    op.drop_column("access_codes", "redeemed_at")
    op.drop_column("access_codes", "claimed_at")
    op.drop_column("access_codes", "claimed_by")
    op.drop_column("access_codes", "team_id")

    op.execute(f"DROP FUNCTION {OLD_CREATE_SIGNATURE}")
    op.execute(CREATE_ACCESS_CODES)
    lock_down_create(NEW_CREATE_SIGNATURE)
    op.execute(REDEEM_ACCESS_CODE)
    grant_redeem()


def downgrade() -> None:
    op.add_column(
        "access_codes",
        sa.Column(
            "team_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("teams.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index("ix_access_codes_team_id", "access_codes", ["team_id"])
    op.add_column("access_codes", sa.Column("claimed_by", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("access_codes", sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("access_codes", sa.Column("redeemed_at", sa.DateTime(timezone=True), nullable=True))
    # A code can only remember one team again: keep its latest claim.
    op.execute(
        """
        UPDATE access_codes c
        SET team_id = l.team_id, claimed_by = l.user_id, claimed_at = l.claimed_at, redeemed_at = l.redeemed_at
        FROM (
          SELECT DISTINCT ON (code_id) code_id, team_id, user_id, claimed_at, redeemed_at
          FROM access_code_claims ORDER BY code_id, claimed_at DESC
        ) l
        WHERE l.code_id = c.id
        """
    )
    op.execute("UPDATE access_codes SET max_uses = 1 WHERE max_uses IS NULL")
    op.alter_column("access_codes", "max_uses", nullable=False, server_default="5")
    op.drop_table("access_code_claims")

    op.execute(f"DROP FUNCTION {NEW_CREATE_SIGNATURE}")
    op.execute(previous_module("0009_one_team_access_codes.py", "one_team_access_codes").CREATE_ACCESS_CODES)
    lock_down_create(OLD_CREATE_SIGNATURE)
    op.execute(previous_module("0010_finish_team_setup.py", "finish_team_setup").REDEEM_ACCESS_CODE)
    grant_redeem()
