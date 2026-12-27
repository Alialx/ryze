"""Numbers and cards for the Home page, scoped to the caller's role."""

from datetime import UTC, date, datetime, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.auth import CurrentMember, Member
from app.db import get_db
from app.models import ActionItem, Event, Insight, Opponent, Source
from app.permissions import can, visible_insights
from app.routers.events import event_title
from app.routers.tasks import OPEN_STATUSES, task_scope, today_utc
from app.schemas import (
    BriefInsightOut,
    HighlightsOut,
    HomeCountsOut,
    HomeStatsOut,
    PatchStatOut,
    SnapshotOut,
    StatOut,
)
from app.services.patch_notes import check_if_due, latest

router = APIRouter(prefix="/stats", tags=["stats"])

WEEK = timedelta(days=7)
TAKEAWAYS = 3
FOR_YOU_LIMIT = 5


def count(db: Session, statement) -> int:
    return db.scalar(select(func.count()).select_from(statement.subquery())) or 0


def tagged_to_player(member: Member):
    return Insight.player_ids.contains([member.player_id])


def home_counts(db: Session, member: Member, today: date, now: datetime) -> HomeCountsOut:
    open_tasks = task_scope(member).where(ActionItem.status.in_(OPEN_STATUSES))
    if can(member, "view_staff_insights"):
        to_review = count(
            db, select(Insight.id).where(Insight.team_id == member.team_id, Insight.status == "suggested")
        ) + count(db, task_scope(member).where(ActionItem.status == "suggested"))
    else:
        to_review = count(
            db,
            visible_insights(select(Insight.id), member).where(
                tagged_to_player(member), Insight.created_at >= now - WEEK
            ),
        )
    return HomeCountsOut(
        due_today=count(db, open_tasks.where(ActionItem.due_date == today)),
        open_action_items=count(db, open_tasks),
        to_review=to_review,
    )


def patch_stat(db: Session) -> PatchStatOut | None:
    """How many champions the newest patch changed, against the patch before it."""
    check_if_due(db)
    counts = [(patch.version, len(patch.content["champions"])) for patch in latest(db, 2)]
    if not counts:
        return None
    version, value = counts[0]
    return PatchStatOut(label=version, value=value, previous=counts[-1][1])


def snapshot(db: Session, member: Member, now: datetime) -> SnapshotOut:
    def vod_hours(before: datetime) -> float:
        seconds = db.scalar(
            select(func.coalesce(func.sum(Source.duration_seconds), 0)).where(
                Source.team_id == member.team_id,
                Source.kind == "vod",
                Source.status == "ready",
                Source.created_at < before,
            )
        )
        return round((seconds or 0) / 3600, 1)

    def insights_between(start: datetime, end: datetime) -> int:
        return count(
            db,
            select(Insight.id).where(
                Insight.team_id == member.team_id, Insight.created_at >= start, Insight.created_at < end
            ),
        )

    return SnapshotOut(
        vod_hours=StatOut(value=vod_hours(now + timedelta(seconds=1)), previous=vod_hours(now - WEEK)),
        insights_this_week=StatOut(
            value=insights_between(now - WEEK, now + timedelta(seconds=1)),
            previous=insights_between(now - 2 * WEEK, now - WEEK),
        ),
        patch_changes=patch_stat(db),
    )


def for_you(db: Session, member: Member) -> list[BriefInsightOut]:
    rows = db.execute(
        visible_insights(select(Insight, Source.kind).join(Source, Source.id == Insight.source_id), member)
        .where(tagged_to_player(member))
        .order_by(Insight.created_at.desc(), Insight.id)
        .limit(FOR_YOU_LIMIT)
    ).all()
    return [
        BriefInsightOut(
            id=i.id,
            source_id=i.source_id,
            source_kind=kind,
            summary=i.summary or i.text,
            text=i.text,
            vod_seconds=i.vod_seconds,
        )
        for i, kind in rows
    ]


def highlights(db: Session, member: Member) -> HighlightsOut | None:
    """Takeaways from the latest debrief (an audio recording) that has insights the caller may see."""
    debriefs = db.scalars(
        select(Source)
        .where(Source.team_id == member.team_id, Source.kind == "audio", Source.status == "ready")
        .order_by(Source.created_at.desc(), Source.id)
        .limit(5)
    )
    for debrief in debriefs:
        insights = db.scalars(
            visible_insights(select(Insight), member)
            .where(Insight.source_id == debrief.id, Insight.status == "approved")
            .order_by(
                case((Insight.visibility == "staff_only", 1), else_=0), Insight.created_at, Insight.id
            )
            .limit(TAKEAWAYS)
        ).all()
        if not insights:
            continue
        event = db.get(Event, debrief.event_id) if debrief.event_id else None
        opponent = db.get(Opponent, event.opponent_id) if event and event.opponent_id else None
        return HighlightsOut(
            title=event_title(event, opponent) if event else debrief.filename,
            date=(event.starts_at if event else debrief.created_at).date(),
            source_id=debrief.id,
            takeaways=[i.summary or i.text for i in insights],
        )
    return None


@router.get("/home", response_model=HomeStatsOut)
def home_stats(
    member: CurrentMember,
    db: Session = Depends(get_db),
    today: date | None = Query(None, description="The caller's date, for due today"),
) -> HomeStatsOut:
    now = datetime.now(UTC)
    vods = select(Source.id).where(
        Source.team_id == member.team_id, Source.kind == "vod", Source.status == "ready"
    )
    is_staff = can(member, "view_staff_insights")
    if not is_staff:
        vods = vods.where(Source.player_id == member.player_id)
    return HomeStatsOut(
        counts=home_counts(db, member, today or today_utc(), now),
        snapshot=snapshot(db, member, now) if is_staff else None,
        for_you=None if is_staff else for_you(db, member),
        highlights=highlights(db, member),
        latest_vod_id=db.scalar(vods.order_by(Source.created_at.desc(), Source.id).limit(1)),
    )
