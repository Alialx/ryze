"""Template team copies: the player a source is about, and dates that move forward.

Adds sources.player_id, and replaces clone_template_team so a copy's dates move forward
by the days since the template was built: last night's scrim stays last night's scrim.

Revision ID: 0004_template_and_roles
Revises: 0003_access_and_teams
"""

import importlib.util
from collections.abc import Sequence
from pathlib import Path
from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0004_template_and_roles"
down_revision: Union[str, Sequence[str], None] = "0003_access_and_teams"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

CLONE_TEMPLATE_TEAM = """
CREATE OR REPLACE FUNCTION clone_template_team(new_team_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  template_id uuid;
  -- A copied row's id is md5(new team id + old id), so foreign keys can be
  -- remapped the same way without keeping a lookup table. NULL stays NULL.
  salt text := new_team_id::text;
  -- Whole days since scripts/build_template.py last ran, which sets the team's created_at.
  shift interval;
BEGIN
  SELECT id, (current_date - created_at::date) * interval '1 day'
  INTO template_id, shift
  FROM teams WHERE is_template;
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
         starts_at + shift, ends_at + shift, created_at + shift
  FROM events WHERE team_id = template_id;

  -- Copies keep the template's object keys, so media is never duplicated.
  INSERT INTO sources (id, team_id, kind, filename, storage_backend, object_key, review_key,
                       thumbs_key, duration_seconds, quick_hash, mime, size_bytes, status, stage,
                       error, event_id, uploaded_by, player_id, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, kind, filename, storage_backend, object_key,
         review_key, thumbs_key, duration_seconds, quick_hash, mime, size_bytes, status, stage,
         error, md5(salt || event_id::text)::uuid, uploaded_by,
         md5(salt || player_id::text)::uuid, created_at + shift
  FROM sources WHERE team_id = template_id;

  INSERT INTO transcripts (id, team_id, source_id, text, segments, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, md5(salt || source_id::text)::uuid, text,
         segments, created_at + shift
  FROM transcripts WHERE team_id = template_id;

  INSERT INTO insights (id, team_id, source_id, text, summary, player_ids, opponent_id, phase,
                        topic, vod_seconds, author, status, visibility, embedding, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, md5(salt || source_id::text)::uuid, text,
         summary,
         ARRAY(SELECT md5(salt || p.player_id::text)::uuid
               FROM unnest(player_ids) WITH ORDINALITY AS p(player_id, n) ORDER BY p.n),
         md5(salt || opponent_id::text)::uuid, phase, topic, vod_seconds, author, status,
         visibility, embedding, created_at + shift
  FROM insights WHERE team_id = template_id;

  INSERT INTO action_items (id, team_id, insight_id, player_id, text, due_date, done, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, md5(salt || insight_id::text)::uuid,
         md5(salt || player_id::text)::uuid, text, (due_date + shift)::date, done,
         created_at + shift
  FROM action_items WHERE team_id = template_id;

  INSERT INTO vod_markers (id, team_id, source_id, seconds, kind, label, insight_id, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, md5(salt || source_id::text)::uuid, seconds,
         kind, label, md5(salt || insight_id::text)::uuid, created_at + shift
  FROM vod_markers WHERE team_id = template_id;

  INSERT INTO vod_drawings (id, team_id, source_id, seconds, label, shapes, created_by, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, md5(salt || source_id::text)::uuid, seconds,
         label, shapes, created_by, created_at + shift
  FROM vod_drawings WHERE team_id = template_id;

  INSERT INTO glossary_terms (id, team_id, term, aliases, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, term, aliases, created_at
  FROM glossary_terms WHERE team_id = template_id;
END;
$$
"""


def lock_down_clone() -> None:
    # CREATE OR REPLACE keeps the grants, but state them again in case they drifted.
    op.execute(
        "REVOKE ALL ON FUNCTION clone_template_team(uuid) FROM PUBLIC, anon, authenticated, service_role"
    )


def upgrade() -> None:
    op.add_column(
        "sources",
        sa.Column(
            "player_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("players.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index("ix_sources_player_id", "sources", ["player_id"])
    op.execute(CLONE_TEMPLATE_TEAM)
    lock_down_clone()


def downgrade() -> None:
    # Put back the previous version of the function, which does not know player_id.
    spec = importlib.util.spec_from_file_location(
        "access_and_teams", Path(__file__).with_name("0003_access_and_teams.py")
    )
    previous = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(previous)
    op.execute(previous.CLONE_TEMPLATE_TEAM.replace("CREATE FUNCTION", "CREATE OR REPLACE FUNCTION", 1))
    lock_down_clone()
    op.drop_index("ix_sources_player_id", "sources")
    op.drop_column("sources", "player_id")
