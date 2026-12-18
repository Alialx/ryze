"""Home page data: event titles and participants, and action items that work as tasks.

events: title, meeting_url, participant_player_ids, and the weekly_sync type.
action_items: insight_id becomes optional (coaches add tasks by hand), and done is replaced
by status (suggested, scheduled, in_progress, completed, dismissed). New columns: source
(coach or ai), priority, kind (the type icon), created_by, and the event, opponent or source
the task is related to. clone_template_team is replaced so copies keep the new columns.

Revision ID: 0006_home_tasks
Revises: 0005_stored_status
"""

import importlib.util
from collections.abc import Sequence
from pathlib import Path
from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0006_home_tasks"
down_revision: Union[str, Sequence[str], None] = "0005_stored_status"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

EVENT_TYPES_BEFORE = "type IN ('scrim', 'match', 'review', 'one_on_one')"
EVENT_TYPES_AFTER = "type IN ('scrim', 'match', 'review', 'one_on_one', 'weekly_sync')"

CHECKS = {
    "ck_action_items_source": "source IN ('coach', 'ai')",
    "ck_action_items_status": "status IN ('suggested', 'scheduled', 'in_progress', 'completed', 'dismissed')",
    "ck_action_items_priority": "priority IN ('high', 'medium', 'low')",
    "ck_action_items_kind": "kind IN ('message', 'call', 'meeting', 'review', 'note')",
}

RELATED = (("event_id", "events"), ("opponent_id", "opponents"), ("source_id", "sources"))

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

  INSERT INTO events (id, team_id, type, title, opponent_id, starts_at, ends_at, meeting_url,
                      participant_player_ids, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, type, title,
         md5(salt || opponent_id::text)::uuid, starts_at + shift, ends_at + shift, meeting_url,
         ARRAY(SELECT md5(salt || p.player_id::text)::uuid
               FROM unnest(participant_player_ids) WITH ORDINALITY AS p(player_id, n) ORDER BY p.n),
         created_at + shift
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

  INSERT INTO action_items (id, team_id, insight_id, player_id, text, due_date, source, status,
                            priority, kind, event_id, opponent_id, source_id, created_by, created_at)
  SELECT md5(salt || id::text)::uuid, new_team_id, md5(salt || insight_id::text)::uuid,
         md5(salt || player_id::text)::uuid, text, (due_date + shift)::date, source, status,
         priority, kind, md5(salt || event_id::text)::uuid, md5(salt || opponent_id::text)::uuid,
         md5(salt || source_id::text)::uuid, created_by, created_at + shift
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
    op.add_column("events", sa.Column("title", sa.String(200), nullable=True))
    op.add_column("events", sa.Column("meeting_url", sa.Text(), nullable=True))
    op.add_column(
        "events",
        sa.Column(
            "participant_player_ids",
            postgresql.ARRAY(postgresql.UUID(as_uuid=True)),
            nullable=False,
            server_default="{}",
        ),
    )
    op.drop_constraint("ck_events_type", "events", type_="check")
    op.create_check_constraint("ck_events_type", "events", EVENT_TYPES_AFTER)

    op.alter_column("action_items", "insight_id", nullable=True)
    op.add_column("action_items", sa.Column("source", sa.String(10), nullable=False, server_default="coach"))
    op.add_column(
        "action_items", sa.Column("status", sa.String(20), nullable=False, server_default="scheduled")
    )
    op.add_column(
        "action_items", sa.Column("priority", sa.String(10), nullable=False, server_default="medium")
    )
    op.add_column("action_items", sa.Column("kind", sa.String(20), nullable=False, server_default="note"))
    for column, table in RELATED:
        op.add_column(
            "action_items",
            sa.Column(
                column,
                postgresql.UUID(as_uuid=True),
                sa.ForeignKey(f"{table}.id", ondelete="SET NULL"),
                nullable=True,
            ),
        )
        op.create_index(f"ix_action_items_{column}", "action_items", [column])
    op.add_column("action_items", sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True))
    op.execute("UPDATE action_items SET status = 'completed' WHERE done")
    op.drop_column("action_items", "done")
    for name, condition in CHECKS.items():
        op.create_check_constraint(name, "action_items", condition)

    op.execute(CLONE_TEMPLATE_TEAM)
    lock_down_clone()


def downgrade() -> None:
    # Put back the previous version of the function first: it does not know the new columns.
    spec = importlib.util.spec_from_file_location(
        "template_and_roles", Path(__file__).with_name("0004_template_and_roles.py")
    )
    previous = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(previous)
    op.execute(previous.CLONE_TEMPLATE_TEAM)
    lock_down_clone()

    for name in CHECKS:
        op.drop_constraint(name, "action_items", type_="check")
    op.add_column(
        "action_items", sa.Column("done", sa.Boolean(), nullable=False, server_default="false")
    )
    op.execute("UPDATE action_items SET done = (status = 'completed')")
    # Tasks added by hand have no insight, and the old table requires one.
    op.execute("DELETE FROM action_items WHERE insight_id IS NULL")
    op.drop_column("action_items", "created_by")
    for column, _ in reversed(RELATED):
        op.drop_index(f"ix_action_items_{column}", "action_items")
        op.drop_column("action_items", column)
    for column in ("kind", "priority", "status", "source"):
        op.drop_column("action_items", column)
    op.alter_column("action_items", "insight_id", nullable=False)

    op.execute("DELETE FROM events WHERE type = 'weekly_sync'")
    op.drop_constraint("ck_events_type", "events", type_="check")
    op.create_check_constraint("ck_events_type", "events", EVENT_TYPES_BEFORE)
    for column in ("participant_player_ids", "meeting_url", "title"):
        op.drop_column("events", column)
