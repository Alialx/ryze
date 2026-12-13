"""Access codes, memberships and team scoping.

Adds team_id to every team-owned table, the tables and SQL functions for access codes,
and turns on row level security so Supabase's REST API cannot reach any table.

Revision ID: 0003_access_and_teams
Revises: 0002_source_storage
Create Date: 2026-12-13

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0003_access_and_teams"
down_revision: Union[str, Sequence[str], None] = "0002_source_storage"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# The id seed/seed.py gives the dev team.
DEV_TEAM_ID = "3cd076cf-2a77-56c9-aaa4-ffb37dd51668"

# players already has team_id
NEW_TEAM_TABLES = (
    "opponents",
    "events",
    "sources",
    "transcripts",
    "insights",
    "action_items",
    "vod_markers",
    "glossary_terms",
)

ALL_TABLES = (
    "alembic_version",
    "teams",
    "players",
    *NEW_TEAM_TABLES,
    "vod_drawings",
    "access_codes",
    "redeem_attempts",
    "memberships",
)

CLONE_TEMPLATE_TEAM = """
CREATE FUNCTION clone_template_team(new_team_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  template_id uuid;
  -- A copied row's id is md5(new team id + old id), so foreign keys can be
  -- remapped the same way without keeping a lookup table. NULL stays NULL.
  salt text := new_team_id::text;
BEGIN
  SELECT id INTO template_id FROM teams WHERE is_template;
  IF template_id IS NULL THEN
    RAISE EXCEPTION 'There is no template team to clone';
  END IF;

  INSERT INTO players (id, team_id, ign, role, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, ign, role, created_at
  FROM players WHERE team_id = template_id;

  INSERT INTO opponents (id, team_id, name, region, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, name, region, created_at
  FROM opponents WHERE team_id = template_id;

  INSERT INTO events (id, team_id, type, opponent_id, starts_at, ends_at, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, type, md5(salt || opponent_id::text)::uuid,
         starts_at, ends_at, created_at
  FROM events WHERE team_id = template_id;

  -- Copies keep the template's object keys, so media is never duplicated.
  INSERT INTO sources (id, team_id, kind, filename, storage_backend, object_key, review_key,
                       thumbs_key, duration_seconds, quick_hash, mime, size_bytes, status, stage,
                       error, event_id, uploaded_by, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, kind, filename, storage_backend, object_key,
         review_key, thumbs_key, duration_seconds, quick_hash, mime, size_bytes, status, stage,
         error, md5(salt || event_id::text)::uuid, uploaded_by, created_at
  FROM sources WHERE team_id = template_id;

  INSERT INTO transcripts (id, team_id, source_id, text, segments, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, md5(salt || source_id::text)::uuid, text,
         segments, created_at
  FROM transcripts WHERE team_id = template_id;

  INSERT INTO insights (id, team_id, source_id, text, summary, player_ids, opponent_id, phase,
                        topic, vod_seconds, author, status, visibility, embedding, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, md5(salt || source_id::text)::uuid, text,
         summary,
         ARRAY(SELECT md5(salt || p.player_id::text)::uuid
               FROM unnest(player_ids) WITH ORDINALITY AS p(player_id, n) ORDER BY p.n),
         md5(salt || opponent_id::text)::uuid, phase, topic, vod_seconds, author, status,
         visibility, embedding, created_at
  FROM insights WHERE team_id = template_id;

  INSERT INTO action_items (id, team_id, insight_id, player_id, text, due_date, done, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, md5(salt || insight_id::text)::uuid,
         md5(salt || player_id::text)::uuid, text, due_date, done, created_at
  FROM action_items WHERE team_id = template_id;

  INSERT INTO vod_markers (id, team_id, source_id, seconds, kind, label, insight_id, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, md5(salt || source_id::text)::uuid, seconds,
         kind, label, md5(salt || insight_id::text)::uuid, created_at
  FROM vod_markers WHERE team_id = template_id;

  INSERT INTO vod_drawings (id, team_id, source_id, seconds, label, shapes, created_by, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, md5(salt || source_id::text)::uuid, seconds,
         label, shapes, created_by, created_at
  FROM vod_drawings WHERE team_id = template_id;

  INSERT INTO glossary_terms (id, team_id, term, aliases, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, term, aliases, created_at
  FROM glossary_terms WHERE team_id = template_id;
END;
$$
"""

# Failures are returned, not raised: an exception would roll back the redeem_attempts row,
# and the attempt limit would never trigger.
REDEEM_ACCESS_CODE = """
CREATE FUNCTION redeem_access_code(code text) RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  current_user_id uuid := auth.uid();
  entered text := upper(btrim(code));
  found access_codes%ROWTYPE;
  target_team uuid;
  already_member boolean;
BEGIN
  IF current_user_id IS NULL THEN
    RETURN json_build_object('error', 'not_signed_in', 'message', 'Sign in first');
  END IF;

  -- One redeem at a time per user, so parallel requests cannot pass the limit.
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

  already_member := found.team_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM memberships m
    WHERE m.user_id = current_user_id AND m.team_id = found.team_id);

  -- Members can enter their code again, even when it has no uses left.
  IF found.id IS NULL OR (found.uses >= found.max_uses AND NOT already_member) THEN
    INSERT INTO redeem_attempts (id, user_id, success)
    VALUES (gen_random_uuid(), current_user_id, false);
    RETURN json_build_object('error', 'invalid_code', 'message', 'Invalid or expired code');
  END IF;

  target_team := found.team_id;
  IF target_team IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM teams WHERE is_template) THEN
      RETURN json_build_object('error', 'not_ready', 'message', 'The demo is not ready yet');
    END IF;
    target_team := gen_random_uuid();
    INSERT INTO teams (id, name, is_template)
    SELECT target_team, t.name, false FROM teams t WHERE t.is_template;
    PERFORM clone_template_team(target_team);
  END IF;

  UPDATE access_codes c
  SET team_id = target_team, uses = c.uses + CASE WHEN already_member THEN 0 ELSE 1 END
  WHERE c.id = found.id;

  -- One team per user: another team's code moves you there.
  DELETE FROM memberships m WHERE m.user_id = current_user_id AND m.team_id <> target_team;
  INSERT INTO memberships (id, user_id, team_id, role, player_id)
  VALUES
    (gen_random_uuid(), current_user_id, target_team, 'coach', NULL),
    (gen_random_uuid(), current_user_id, target_team, 'player',
     (SELECT p.id FROM players p WHERE p.team_id = target_team AND p.role = 'jungle'
      ORDER BY p.created_at, p.id LIMIT 1))
  ON CONFLICT (user_id, team_id, role) DO NOTHING;

  INSERT INTO redeem_attempts (id, user_id, success)
  VALUES (gen_random_uuid(), current_user_id, true);

  RETURN json_build_object(
    'team_id', target_team,
    'roles', (SELECT json_agg(m.role ORDER BY m.role) FROM memberships m
              WHERE m.user_id = current_user_id AND m.team_id = target_team));
END;
$$
"""

CREATE_ACCESS_CODES = f"""
CREATE FUNCTION create_access_codes(
  code_count int,
  prefix text,
  last_day date,
  for_dev_team boolean DEFAULT false,
  uses_per_code int DEFAULT 5
) RETURNS TABLE (label text, code text)
LANGUAGE plpgsql SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  -- 32 characters without 0, O, 1 and I, so a random byte maps evenly onto them
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  dev_team constant uuid := '{DEV_TEAM_ID}';
  series text := split_part(prefix, '-', 2);
  next_number int;
  random_bytes bytea;
  new_label text;
  new_code text;
BEGIN
  IF prefix !~ '^[A-Z]+-[A-Z]+$' THEN
    RAISE EXCEPTION 'The prefix must look like RYZE-J';
  END IF;
  IF code_count NOT BETWEEN 1 AND 100 OR uses_per_code < 1 THEN
    RAISE EXCEPTION 'Ask for 1 to 100 codes with at least 1 use each';
  END IF;
  IF last_day < current_date THEN
    RAISE EXCEPTION 'The last day is in the past';
  END IF;
  IF for_dev_team AND NOT EXISTS (SELECT 1 FROM teams t WHERE t.id = dev_team) THEN
    RAISE EXCEPTION 'The dev team does not exist. Run the seed first';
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

    INSERT INTO access_codes (id, code_hash, label, team_id, max_uses, expires_at)
    VALUES (
      gen_random_uuid(),
      extensions.crypt(new_code, extensions.gen_salt('bf', 8)),
      new_label,
      CASE WHEN for_dev_team THEN dev_team END,
      uses_per_code,
      (last_day + 1)::timestamp AT TIME ZONE 'UTC'
    );
    label := new_label;
    code := new_code;
    RETURN NEXT;
  END LOOP;
END;
$$
"""


def uuid_col(name: str, nullable: bool = False, **kwargs) -> sa.Column:
    return sa.Column(name, postgresql.UUID(as_uuid=True), nullable=nullable, **kwargs)


def fk(column: str, target: str, ondelete: str, nullable: bool) -> sa.Column:
    return sa.Column(
        column,
        postgresql.UUID(as_uuid=True),
        sa.ForeignKey(target, ondelete=ondelete),
        nullable=nullable,
        index=True,
    )


def id_col() -> sa.Column:
    return sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True)


def created_at_col() -> sa.Column:
    return sa.Column(
        "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions")

    op.add_column(
        "teams",
        sa.Column("is_template", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_index(
        "uq_teams_one_template",
        "teams",
        ["is_template"],
        unique=True,
        postgresql_where=sa.text("is_template"),
    )

    # Every existing row belongs to the dev team. Create it if rows exist without any team.
    op.execute(
        f"INSERT INTO teams (id, name) SELECT '{DEV_TEAM_ID}', 'Team Ryze' "
        "WHERE NOT EXISTS (SELECT 1 FROM teams) AND ("
        + " OR ".join(f"EXISTS (SELECT 1 FROM {table})" for table in NEW_TEAM_TABLES)
        + ")"
    )
    for table in NEW_TEAM_TABLES:
        op.add_column(table, uuid_col("team_id", nullable=True))
        op.execute(
            f"UPDATE {table} SET team_id = (SELECT id FROM teams "
            f"ORDER BY (id = '{DEV_TEAM_ID}') DESC, created_at LIMIT 1)"
        )
        op.alter_column(table, "team_id", nullable=False)
        op.create_foreign_key(
            f"{table}_team_id_fkey", table, "teams", ["team_id"], ["id"], ondelete="CASCADE"
        )
        op.create_index(f"ix_{table}_team_id", table, ["team_id"])

    # Two teams can hold the same file and the same term.
    op.drop_constraint("uq_sources_quick_hash", "sources", type_="unique")
    op.create_unique_constraint("uq_sources_team_quick_hash", "sources", ["team_id", "quick_hash"])
    op.drop_constraint("glossary_terms_term_key", "glossary_terms", type_="unique")
    op.create_unique_constraint("uq_glossary_terms_team_term", "glossary_terms", ["team_id", "term"])

    op.add_column(
        "insights",
        sa.Column("visibility", sa.String(20), nullable=False, server_default="team"),
    )
    op.create_check_constraint(
        "ck_insights_visibility", "insights", "visibility IN ('team', 'staff_only')"
    )

    op.create_table(
        "vod_drawings",
        id_col(),
        fk("team_id", "teams.id", "CASCADE", nullable=False),
        fk("source_id", "sources.id", "CASCADE", nullable=False),
        sa.Column("seconds", sa.Integer(), nullable=False),
        sa.Column("label", sa.String(500), nullable=True),
        sa.Column(
            "shapes", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")
        ),
        uuid_col("created_by", nullable=True),
        created_at_col(),
    )
    op.create_table(
        "access_codes",
        id_col(),
        sa.Column("code_hash", sa.Text(), nullable=False),
        sa.Column("label", sa.String(50), nullable=False, unique=True),
        fk("team_id", "teams.id", "SET NULL", nullable=True),
        sa.Column("uses", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("max_uses", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked", sa.Boolean(), nullable=False, server_default=sa.false()),
        created_at_col(),
    )
    op.create_table(
        "redeem_attempts",
        id_col(),
        uuid_col("user_id"),
        sa.Column("success", sa.Boolean(), nullable=False),
        created_at_col(),
    )
    op.create_index("ix_redeem_attempts_user_created", "redeem_attempts", ["user_id", "created_at"])
    op.create_table(
        "memberships",
        id_col(),
        uuid_col("user_id"),
        fk("team_id", "teams.id", "CASCADE", nullable=False),
        sa.Column("role", sa.String(20), nullable=False),
        fk("player_id", "players.id", "SET NULL", nullable=True),
        sa.Column("tour_done", sa.Boolean(), nullable=False, server_default=sa.false()),
        created_at_col(),
        sa.CheckConstraint("role IN ('coach', 'player')", name="ck_memberships_role"),
        sa.UniqueConstraint("user_id", "team_id", "role", name="uq_memberships_user_team_role"),
    )

    op.execute(CLONE_TEMPLATE_TEAM)
    op.execute(REDEEM_ACCESS_CODE)
    op.execute(CREATE_ACCESS_CODES)
    # Supabase grants every new function to its API roles by default, so take that back.
    for function in (
        "clone_template_team(uuid)",
        "redeem_access_code(text)",
        "create_access_codes(int, text, date, boolean, int)",
    ):
        op.execute(f"REVOKE ALL ON FUNCTION {function} FROM PUBLIC, anon, authenticated, service_role")
    op.execute("GRANT EXECUTE ON FUNCTION redeem_access_code(text) TO authenticated")

    # No policies, so the anon and authenticated keys cannot read or write any table.
    # The API connects as the table owner, which row level security does not apply to.
    for table in ALL_TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    """Keeps only the dev team's data, because the old schema has room for one team."""
    for table in ALL_TABLES:
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
    op.execute("DROP FUNCTION create_access_codes(int, text, date, boolean, int)")
    op.execute("DROP FUNCTION redeem_access_code(text)")
    op.execute("DROP FUNCTION clone_template_team(uuid)")
    for table in ("memberships", "redeem_attempts", "access_codes", "vod_drawings"):
        op.drop_table(table)

    op.execute(
        "DELETE FROM teams WHERE id <> (SELECT id FROM teams "
        f"ORDER BY (id = '{DEV_TEAM_ID}') DESC, created_at LIMIT 1)"
    )
    op.drop_constraint("ck_insights_visibility", "insights", type_="check")
    op.drop_column("insights", "visibility")
    op.drop_constraint("uq_glossary_terms_team_term", "glossary_terms", type_="unique")
    op.create_unique_constraint("glossary_terms_term_key", "glossary_terms", ["term"])
    op.drop_constraint("uq_sources_team_quick_hash", "sources", type_="unique")
    op.create_unique_constraint("uq_sources_quick_hash", "sources", ["quick_hash"])
    for table in reversed(NEW_TEAM_TABLES):
        op.drop_column(table, "team_id")
    op.drop_index("uq_teams_one_template", "teams")
    op.drop_column("teams", "is_template")
