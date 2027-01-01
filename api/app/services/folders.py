"""The folders a question to Ask Ryze can name, such as scrims or draft: which files and insights belong in each."""

import uuid
from typing import Literal

from sqlalchemy import func, or_, select

from app.models import ActionItem, Event, Insight, Source

FolderSlug = Literal["scrims", "matches", "opponents", "players", "draft", "patch-notes", "vods"]


def contains(value: str) -> str:
    """An ILIKE pattern (with escape="\\\\") that takes % and _ literally."""
    escaped = value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def source_folder_clause(folder: FolderSlug, team_id: uuid.UUID):
    insight_source = select(Insight.source_id).where(Insight.team_id == team_id)
    task_source = select(ActionItem.source_id).where(ActionItem.team_id == team_id)
    if folder in ("scrims", "matches"):
        event_type = "scrim" if folder == "scrims" else "match"
        return Source.event_id.in_(select(Event.id).where(Event.team_id == team_id, Event.type == event_type))
    if folder == "opponents":
        return or_(
            Source.event_id.in_(
                select(Event.id).where(Event.team_id == team_id, Event.opponent_id.is_not(None))
            ),
            Source.id.in_(insight_source.where(Insight.opponent_id.is_not(None))),
            Source.id.in_(task_source.where(ActionItem.opponent_id.is_not(None))),
        )
    if folder == "players":
        return or_(
            Source.player_id.is_not(None),
            Source.id.in_(insight_source.where(func.cardinality(Insight.player_ids) > 0)),
            Source.id.in_(task_source.where(ActionItem.player_id.is_not(None))),
        )
    if folder == "draft":
        return Source.id.in_(
            insight_source.where(or_(Insight.phase == "draft", Insight.topic == "draft"))
        )
    if folder == "patch-notes":
        patch = contains("patch")
        return or_(
            func.array_to_string(Source.tags, " ").ilike(patch, escape="\\"),
            Source.filename.ilike(patch, escape="\\"),
            Source.title.ilike(patch, escape="\\"),
        )
    return Source.kind == "vod"


def insight_folder_clause(folder: FolderSlug, team_id: uuid.UUID):
    if folder == "opponents":
        return Insight.opponent_id.is_not(None)
    if folder == "players":
        return func.cardinality(Insight.player_ids) > 0
    if folder == "draft":
        return or_(Insight.phase == "draft", Insight.topic == "draft")
    return source_folder_clause(folder, team_id)
