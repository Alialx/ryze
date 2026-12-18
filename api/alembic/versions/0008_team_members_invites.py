"""Replace dual-role memberships with team members and invite links.

Revision ID: 0008_team_members_invites
Revises: 0007_source_metadata
"""

import importlib.util
from collections.abc import Sequence
from pathlib import Path
from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0008_team_members_invites"
down_revision: Union[str, Sequence[str], None] = "0007_source_metadata"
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
  already_member boolean;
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

  already_member := found.team_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM team_members m
    WHERE m.user_id = current_user_id AND m.team_id = found.team_id);
  IF already_member THEN
    INSERT INTO redeem_attempts (id, user_id, success)
    VALUES (gen_random_uuid(), current_user_id, true);
    RETURN json_build_object('status', 'member', 'team_id', found.team_id);
  END IF;

  IF found.team_id IS NOT NULL THEN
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

  UPDATE access_codes
  SET claimed_by = current_user_id, claimed_at = now()
  WHERE id = found.id;

  INSERT INTO redeem_attempts (id, user_id, success)
  VALUES (gen_random_uuid(), current_user_id, true);

  RETURN json_build_object('status', 'create');
END;
$$
"""


def upgrade() -> None:
    op.add_column("teams", sa.Column("logo_url", sa.Text(), nullable=True))
    op.add_column(
        "access_codes",
        sa.Column("claimed_by", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "access_codes",
        sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "team_members",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "team_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("teams.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False, unique=True),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column("display_name", sa.String(length=60), nullable=False),
        sa.Column("avatar_url", sa.Text(), nullable=True),
        sa.Column(
            "player_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("players.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("tour_done", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint(
            "role IN ('head_coach', 'coach', 'analyst', 'player')",
            name="ck_team_members_role",
        ),
        sa.UniqueConstraint("team_id", "user_id", name="uq_team_members_team_user"),
    )
    op.create_index("ix_team_members_team_id", "team_members", ["team_id"])
    op.create_index("ix_team_members_player_id", "team_members", ["player_id"])

    op.execute(
        """
        WITH grouped_memberships AS (
            SELECT user_id, team_id,
                   bool_or(role = 'coach') AS is_coach,
                   (array_agg(player_id ORDER BY created_at DESC)
                       FILTER (WHERE role = 'player'))[1] AS player_id,
                   bool_or(tour_done) AS tour_done,
                   min(created_at) AS created_at,
                   max(created_at) AS latest_membership
            FROM memberships
            GROUP BY user_id, team_id
        ), ranked_memberships AS (
            SELECT *, row_number() OVER (
                PARTITION BY user_id ORDER BY latest_membership DESC, team_id
            ) AS user_team_rank
            FROM grouped_memberships
        )
        INSERT INTO team_members
            (id, team_id, user_id, role, display_name, avatar_url, player_id, tour_done, created_at)
        SELECT gen_random_uuid(), team_id, user_id,
               CASE WHEN is_coach THEN 'head_coach' ELSE 'player' END,
               CASE WHEN is_coach THEN 'Head coach' ELSE 'Player' END,
               '/avatars/a1.svg',
               CASE WHEN is_coach THEN NULL ELSE player_id END,
               tour_done, created_at
        FROM ranked_memberships
        WHERE user_team_rank = 1
        """
    )
    op.drop_table("memberships")

    op.create_table(
        "team_invites",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "team_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("teams.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column("token_hash", sa.CHAR(length=64), nullable=False, unique=True),
        sa.Column("token_ciphertext", sa.Text(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("role IN ('coach', 'analyst', 'player')", name="ck_team_invites_role"),
    )
    op.create_index("ix_team_invites_team_id", "team_invites", ["team_id"])
    op.create_index(
        "uq_team_invites_active_role",
        "team_invites",
        ["team_id", "role"],
        unique=True,
        postgresql_where=sa.text("revoked_at IS NULL"),
    )

    for table in ("team_members", "team_invites"):
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")

    op.execute(REDEEM_ACCESS_CODE)
    op.execute("REVOKE ALL ON FUNCTION redeem_access_code(text) FROM PUBLIC, anon, authenticated, service_role")
    op.execute("GRANT EXECUTE ON FUNCTION redeem_access_code(text) TO authenticated")


def downgrade() -> None:
    op.execute("ALTER TABLE team_members DISABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE team_invites DISABLE ROW LEVEL SECURITY")

    op.create_table(
        "memberships",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "team_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("teams.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column(
            "player_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("players.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("tour_done", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("role IN ('coach', 'player')", name="ck_memberships_role"),
        sa.UniqueConstraint("user_id", "team_id", "role", name="uq_memberships_user_team_role"),
    )
    op.create_index("ix_memberships_team_id", "memberships", ["team_id"])
    op.create_index("ix_memberships_player_id", "memberships", ["player_id"])
    op.execute(
        """
        INSERT INTO memberships (id, user_id, team_id, role, player_id, tour_done, created_at)
        SELECT gen_random_uuid(), user_id, team_id,
               CASE WHEN role = 'player' THEN 'player' ELSE 'coach' END,
               CASE WHEN role = 'player' THEN player_id ELSE NULL END,
               tour_done, created_at
        FROM team_members
        """
    )
    op.execute("ALTER TABLE memberships ENABLE ROW LEVEL SECURITY")

    op.drop_table("team_invites")
    op.drop_table("team_members")
    op.drop_column("access_codes", "claimed_at")
    op.drop_column("access_codes", "claimed_by")
    op.drop_column("teams", "logo_url")

    spec = importlib.util.spec_from_file_location(
        "access_and_teams", Path(__file__).with_name("0003_access_and_teams.py")
    )
    previous = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(previous)
    op.execute(previous.REDEEM_ACCESS_CODE.replace("CREATE FUNCTION", "CREATE OR REPLACE FUNCTION", 1))
    op.execute("REVOKE ALL ON FUNCTION redeem_access_code(text) FROM PUBLIC, anon, authenticated, service_role")
    op.execute("GRANT EXECUTE ON FUNCTION redeem_access_code(text) TO authenticated")