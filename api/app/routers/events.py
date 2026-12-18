"""Calendar events for Home: Up next, this week's schedule, adding events and meeting briefs."""

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from app.auth import CurrentMember
from app.db import get_db
from app.models import Event, Insight, Opponent, Player, Source
from app.permissions import ManageContentMember, visible_insights
from app.schemas import (
    BriefInsightOut,
    CalendarOut,
    EventBriefOut,
    EventIn,
    EventOut,
    OpponentOut,
    PlayerOut,
)

calendar_router = APIRouter(prefix="/calendar", tags=["calendar"])
router = APIRouter(prefix="/events", tags=["events"])

TYPE_LABELS = {
    "scrim": "Scrim",
    "match": "Match",
    "review": "Review",
    "one_on_one": "1:1",
    "weekly_sync": "Weekly sync",
}
BRIEF_LIMIT = 8


def event_title(event: Event, opponent: Opponent | None) -> str:
    if event.title:
        return event.title
    label = TYPE_LABELS.get(event.type, event.type)
    return f"{label} vs {opponent.name}" if opponent else label


def events_out(db: Session, team_id: uuid.UUID, events: list[Event]) -> list[EventOut]:
    """Events with their opponent and participants, loaded in two queries."""
    opponent_ids = {e.opponent_id for e in events if e.opponent_id}
    player_ids = {p for e in events for p in e.participant_player_ids}
    opponents = {
        o.id: o
        for o in db.scalars(select(Opponent).where(Opponent.team_id == team_id, Opponent.id.in_(opponent_ids)))
    } if opponent_ids else {}
    players = {
        p.id: p
        for p in db.scalars(select(Player).where(Player.team_id == team_id, Player.id.in_(player_ids)))
    } if player_ids else {}
    result = []
    for event in events:
        opponent = opponents.get(event.opponent_id) if event.opponent_id else None
        result.append(
            EventOut(
                id=event.id,
                type=event.type,
                title=event_title(event, opponent),
                starts_at=event.starts_at,
                ends_at=event.ends_at,
                meeting_url=event.meeting_url,
                opponent=OpponentOut.model_validate(opponent) if opponent else None,
                participants=[
                    PlayerOut.model_validate(players[p]) for p in event.participant_player_ids if p in players
                ],
            )
        )
    return result


@calendar_router.get("/upcoming", response_model=CalendarOut)
def upcoming(
    member: CurrentMember,
    db: Session = Depends(get_db),
    start: datetime | None = Query(None, description="Start of the caller's day; defaults to now"),
    days: int = Query(7, ge=1, le=31),
) -> CalendarOut:
    """The next event (one in progress counts) and the events from start for the given days."""
    now = datetime.now(UTC)
    start = start or now
    if start.tzinfo is None:
        start = start.replace(tzinfo=UTC)
    team = Event.team_id == member.team_id
    week = list(
        db.scalars(
            select(Event)
            .where(team, Event.ends_at > start, Event.starts_at < start + timedelta(days=days))
            .order_by(Event.starts_at, Event.id)
        )
    )
    next_event = db.scalar(
        select(Event).where(team, Event.ends_at > now).order_by(Event.starts_at, Event.id).limit(1)
    )
    connected = bool(db.scalar(select(exists().where(team))))
    up_next = events_out(db, member.team_id, [next_event])[0] if next_event else None
    return CalendarOut(connected=connected, up_next=up_next, events=events_out(db, member.team_id, week))


def check_team_rows(db: Session, team_id: uuid.UUID, model, ids: set[uuid.UUID], label: str) -> None:
    if not ids:
        return
    found = set(db.scalars(select(model.id).where(model.team_id == team_id, model.id.in_(ids))))
    if found != ids:
        raise HTTPException(404, f"{label} not found")


@router.post("", response_model=EventOut, status_code=201)
def add_event(body: EventIn, member: ManageContentMember, db: Session = Depends(get_db)) -> EventOut:
    if body.ends_at <= body.starts_at:
        raise HTTPException(422, "The event must end after it starts")
    check_team_rows(db, member.team_id, Opponent, {body.opponent_id} - {None}, "Opponent")
    participants = list(dict.fromkeys(body.participant_player_ids))
    check_team_rows(db, member.team_id, Player, set(participants), "Player")
    event = Event(
        team_id=member.team_id,
        type=body.type,
        title=body.title.strip(),
        starts_at=body.starts_at,
        ends_at=body.ends_at,
        opponent_id=body.opponent_id,
        meeting_url=body.meeting_url,
        participant_player_ids=participants,
    )
    db.add(event)
    db.commit()
    return events_out(db, member.team_id, [event])[0]


@router.get("/{event_id}/brief", response_model=EventBriefOut)
def meeting_brief(event_id: uuid.UUID, member: CurrentMember, db: Session = Depends(get_db)) -> EventBriefOut:
    """Approved notes about the event's opponent, or about its participants when it has none."""
    event = db.scalar(select(Event).where(Event.id == event_id, Event.team_id == member.team_id))
    if event is None:
        raise HTTPException(404, "Event not found")
    out = events_out(db, member.team_id, [event])[0]

    statement = visible_insights(
        select(Insight, Source.kind).join(Source, Source.id == Insight.source_id), member
    ).where(Insight.status == "approved")
    if out.opponent:
        statement = statement.where(Insight.opponent_id == out.opponent.id)
        about = f"Notes about {out.opponent.name}"
    elif out.participants:
        statement = statement.where(Insight.player_ids.overlap([p.id for p in out.participants]))
        about = (
            f"Notes about {out.participants[0].ign}"
            if len(out.participants) == 1
            else "Notes about the players in this event"
        )
    else:
        return EventBriefOut(event=out, about="Notes about this event", insights=[])

    rows = db.execute(statement.order_by(Insight.created_at.desc(), Insight.id).limit(BRIEF_LIMIT)).all()
    return EventBriefOut(
        event=out,
        about=about,
        insights=[
            BriefInsightOut(
                id=insight.id,
                source_id=insight.source_id,
                source_kind=kind,
                summary=insight.summary or insight.text,
                text=insight.text,
                vod_seconds=insight.vod_seconds,
            )
            for insight, kind in rows
        ],
    )
