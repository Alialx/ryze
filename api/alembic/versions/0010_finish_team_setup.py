"""An access code counts as used only once its team setup is finished.

Creating the team links it to the code, but the code is redeemed when the head coach
leaves the invite card. Until then, re-entering the code in the same browser resumes the
setup, and an abandoned setup is deleted once its 30-minute claim runs out.

Revision ID: 0010_finish_team_setup
Revises: 0009_one_team_access_codes
"""

import importlib.util
from collections.abc import Sequence
from pathlib import Path
from typing import Union

import sqlalchemy as sa
from alembic import op

revision: str = "0010_finish_team_setup"
down_revision: Union[str, Sequence[str], None] = "0009_one_team_access_codes"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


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
    LIMIT 1
    FOR UPDATE;
  END IF;

  IF found.id IS NULL THEN
    INSERT INTO redeem_attempts (id, user_id, success)
    VALUES (gen_random_uuid(), current_user_id, false);
    RETURN json_build_object('error', 'invalid_code', 'message', 'Invalid or expired code');
  END IF;

  -- A team whose setup never finished. Once anyone else has joined it, it counts as finished.
  unfinished := found.team_id IS NOT NULL AND found.redeemed_at IS NULL
    AND (SELECT count(*) FROM team_members m WHERE m.team_id = found.team_id) <= 1
    AND NOT EXISTS (SELECT 1 FROM teams t WHERE t.id = found.team_id AND t.is_template);

  IF found.team_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM team_members m
    WHERE m.user_id = current_user_id AND m.team_id = found.team_id) THEN
    INSERT INTO redeem_attempts (id, user_id, success)
    VALUES (gen_random_uuid(), current_user_id, true);
    RETURN json_build_object('status', CASE WHEN unfinished THEN 'setup' ELSE 'member' END,
                             'team_id', found.team_id);
  END IF;

  IF found.team_id IS NOT NULL AND NOT unfinished THEN
    INSERT INTO redeem_attempts (id, user_id, success)
    VALUES (gen_random_uuid(), current_user_id, true);
    RETURN json_build_object('status', 'taken', 'team_id', found.team_id);
  END IF;

  IF found.uses >= found.max_uses THEN
    INSERT INTO redeem_attempts (id, user_id, success)
    VALUES (gen_random_uuid(), current_user_id, false);
    RETURN json_build_object('error', 'invalid_code', 'message', 'Invalid or expired code');
  END IF;

  SELECT m.team_id INTO existing_team
  FROM team_members m
  WHERE m.user_id = current_user_id;
  IF existing_team IS NOT NULL THEN
    INSERT INTO redeem_attempts (id, user_id, success)
    VALUES (gen_random_uuid(), current_user_id, true);
    RETURN json_build_object('status', 'member', 'team_id', existing_team);
  END IF;

  IF found.claimed_by IS NOT NULL
     AND found.claimed_by <> current_user_id
     AND found.claimed_at > now() - interval '30 minutes' THEN
    INSERT INTO redeem_attempts (id, user_id, success)
    VALUES (gen_random_uuid(), current_user_id, true);
    RETURN json_build_object('error', 'code_claimed',
                             'message', 'This code is being set up. Try again shortly');
  END IF;

  IF unfinished THEN
    -- Abandoned: its copied data, member and links go with it.
    DELETE FROM teams WHERE id = found.team_id;
  END IF;

  UPDATE access_codes
  SET team_id = NULL, claimed_by = current_user_id, claimed_at = now()
  WHERE id = found.id;

  INSERT INTO redeem_attempts (id, user_id, success)
  VALUES (gen_random_uuid(), current_user_id, true);

  RETURN json_build_object('status', 'create');
END;
$$
"""


def grant_redeem() -> None:
    op.execute("REVOKE ALL ON FUNCTION redeem_access_code(text) FROM PUBLIC, anon, authenticated, service_role")
    op.execute("GRANT EXECUTE ON FUNCTION redeem_access_code(text) TO authenticated")


def upgrade() -> None:
    op.add_column("access_codes", sa.Column("redeemed_at", sa.DateTime(timezone=True), nullable=True))
    # Teams made before this change were counted when they were created.
    op.execute("UPDATE access_codes SET redeemed_at = coalesce(claimed_at, now()) WHERE team_id IS NOT NULL")
    op.execute(REDEEM_ACCESS_CODE)
    grant_redeem()


def downgrade() -> None:
    op.execute("UPDATE access_codes SET uses = greatest(uses, 1) WHERE team_id IS NOT NULL")
    op.drop_column("access_codes", "redeemed_at")
    spec = importlib.util.spec_from_file_location(
        "team_members_invites", Path(__file__).with_name("0008_team_members_invites.py")
    )
    previous = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(previous)
    op.execute(previous.REDEEM_ACCESS_CODE)
    grant_redeem()
