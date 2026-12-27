"""Tasks on Home: action items from debriefs, tasks coaches add, and AI-suggested to-dos.

Backed by the action_items table. Players see only their own tasks and never AI suggestions
that a coach has not approved. Dismissed tasks are hidden everywhere.
"""

import uuid
from datetime import UTC, date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import Select, case, func, or_, select
from sqlalchemy.orm import Session

from app.auth import CurrentMember, Member
from app.db import get_db
from app.models import ActionItem, Event, Opponent, Player, Source
from app.permissions import ManageContentMember, can, visible_action_items
from app.routers.events import check_team_rows, event_title
from app.schemas import PlayerOut, TaskIn, TaskListOut, TaskOut, TaskPatchIn, TaskRelatedOut, TaskStatus

router = APIRouter(prefix="/tasks", tags=["tasks"])

OPEN_STATUSES = ("scheduled", "in_progress")
# Players may move their own tasks between these, and change nothing else
PLAYER_STATUSES = ("scheduled", "in_progress", "completed")


def today_utc() -> date:
    return datetime.now(UTC).date()


def is_overdue(item: ActionItem, today: date) -> bool:
    return item.due_date is not None and item.due_date < today and item.status in OPEN_STATUSES


def task_scope(member: Member) -> Select:
    """Tasks this member may see, without dismissed ones or (for players) unapproved suggestions."""
    statement = visible_action_items(select(ActionItem), member).where(ActionItem.status != "dismissed")
    if not can(member, "view_all_tasks"):
        statement = statement.where(ActionItem.status != "suggested")
    return statement


def tasks_out(db: Session, team_id: uuid.UUID, items: list[ActionItem], today: date) -> list[TaskOut]:
    """Tasks with their player and what they relate to, loaded in one query per table."""

    def load(model, ids: set) -> dict:
        ids.discard(None)
        if not ids:
            return {}
        return {row.id: row for row in db.scalars(select(model).where(model.team_id == team_id, model.id.in_(ids)))}

    players = load(Player, {i.player_id for i in items})
    events = load(Event, {i.event_id for i in items})
    sources = load(Source, {i.source_id for i in items})
    opponents = load(Opponent, {i.opponent_id for i in items} | {e.opponent_id for e in events.values()})

    def related(item: ActionItem) -> TaskRelatedOut | None:
        if item.source_id in sources:
            source = sources[item.source_id]
            return TaskRelatedOut(kind="vod" if source.kind == "vod" else "file", id=source.id, label=source.filename)
        if item.event_id in events:
            event = events[item.event_id]
            opponent = opponents.get(event.opponent_id)
            return TaskRelatedOut(
                kind="event", id=event.id, label=event_title(event, opponent), opponent_id=event.opponent_id
            )
        if item.opponent_id in opponents:
            opponent = opponents[item.opponent_id]
            return TaskRelatedOut(kind="opponent", id=opponent.id, label=opponent.name, opponent_id=opponent.id)
        return None

    return [
        TaskOut(
            id=item.id,
            text=item.text,
            kind=item.kind,
            source=item.source,
            status=item.status,
            overdue=is_overdue(item, today),
            priority=item.priority,
            due_date=item.due_date,
            player=PlayerOut.model_validate(players[item.player_id]) if item.player_id in players else None,
            related=related(item),
            insight_id=item.insight_id,
            created_at=item.created_at,
        )
        for item in items
    ]


@router.get("", response_model=TaskListOut)
def list_tasks(
    member: CurrentMember,
    db: Session = Depends(get_db),
    view: Literal["all", "mine", "ai", "overdue"] = "all",
    status: TaskStatus | None = None,
    open_only: bool = Query(False, description="Leave out completed tasks"),
    player_id: uuid.UUID | None = None,
    q: str | None = Query(None, max_length=200),
    limit: int = Query(50, ge=1, le=200),
    today: date | None = Query(None, description="The caller's date, for due today and overdue"),
) -> TaskListOut:
    today = today or today_utc()
    statement = task_scope(member)
    if view == "mine" and can(member, "view_all_tasks"):
        statement = statement.where(ActionItem.created_by == member.user_id)
    elif view == "ai":
        statement = statement.where(ActionItem.status == "suggested")
    elif view == "overdue":
        statement = statement.where(ActionItem.due_date < today, ActionItem.status.in_(OPEN_STATUSES))
    if status is not None:
        statement = statement.where(ActionItem.status == status)
    if open_only:
        statement = statement.where(ActionItem.status != "completed")
    if player_id is not None:
        statement = statement.where(ActionItem.player_id == player_id)
    if q and q.strip():
        pattern = "%" + q.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        statement = statement.outerjoin(Player, Player.id == ActionItem.player_id).where(
            or_(ActionItem.text.ilike(pattern, escape="\\"), Player.ign.ilike(pattern, escape="\\"))
        )

    total = db.scalar(select(func.count()).select_from(statement.subquery())) or 0
    # Suggestions first, finished tasks last, then by due date
    order = case({"suggested": 0, "completed": 2}, value=ActionItem.status, else_=1)
    items = list(
        db.scalars(
            statement.order_by(
                order, ActionItem.due_date.asc().nulls_last(), ActionItem.created_at.desc(), ActionItem.id
            ).limit(limit)
        )
    )
    return TaskListOut(items=tasks_out(db, member.team_id, items, today), total=total)


@router.post("", response_model=TaskOut, status_code=201)
def add_task(body: TaskIn, member: ManageContentMember, db: Session = Depends(get_db)) -> TaskOut:
    check_team_rows(db, member.team_id, Player, {body.player_id} - {None}, "Player")
    check_team_rows(db, member.team_id, Event, {body.event_id} - {None}, "Event")
    check_team_rows(db, member.team_id, Opponent, {body.opponent_id} - {None}, "Opponent")
    check_team_rows(db, member.team_id, Source, {body.source_id} - {None}, "File")
    item = ActionItem(
        team_id=member.team_id,
        text=body.text.strip(),
        player_id=body.player_id,
        due_date=body.due_date,
        priority=body.priority,
        kind=body.kind,
        event_id=body.event_id,
        opponent_id=body.opponent_id,
        source_id=body.source_id,
        source="coach",
        status="scheduled",
        created_by=member.user_id,
    )
    db.add(item)
    db.commit()
    return tasks_out(db, member.team_id, [item], today_utc())[0]


@router.patch("/{task_id}", response_model=TaskOut)
def update_task(
    task_id: uuid.UUID,
    body: TaskPatchIn,
    member: CurrentMember,
    db: Session = Depends(get_db),
    today: date | None = Query(None),
) -> TaskOut:
    # Coaches can bring back a task they removed
    scope = visible_action_items(select(ActionItem), member) if can(member, "manage_content") else task_scope(member)
    item = db.scalar(scope.where(ActionItem.id == task_id))
    if item is None:
        raise HTTPException(404, "Task not found")
    changes = body.model_dump(exclude_unset=True)

    if not can(member, "manage_content"):
        if (
            can(member, "view_all_tasks")
            or set(changes) - {"status"}
            or changes.get("status") not in PLAYER_STATUSES
        ):
            raise HTTPException(403, "Players can only mark their own tasks as done or in progress")
    if "player_id" in changes:
        check_team_rows(db, member.team_id, Player, {changes["player_id"]} - {None}, "Player")
    for field in ("text", "status", "priority", "kind"):
        if field in changes and changes[field] is None:
            raise HTTPException(422, f"{field} can't be empty")
    if changes.get("status") == "suggested" and item.source != "ai":
        raise HTTPException(422, "Only AI suggestions can be suggested")
    if "text" in changes:
        changes["text"] = changes["text"].strip()

    for field, value in changes.items():
        setattr(item, field, value)
    db.commit()
    return tasks_out(db, member.team_id, [item], today or today_utc())[0]
