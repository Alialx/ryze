"""Keyword search behind the Ask Ryze pill: players, opponents, files and insights."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.auth import CurrentMember
from app.db import get_db
from app.models import Insight, Opponent, Player, Source
from app.permissions import can, visible_insights
from app.schemas import SearchInsightOut, SearchOut, SearchSourceOut

router = APIRouter(tags=["search"])

LIMIT = 5


def contains(text: str) -> str:
    """An ILIKE pattern that matches the text anywhere, with % and _ taken literally."""
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


@router.get("/search", response_model=SearchOut)
def search(
    member: CurrentMember,
    q: str = Query(min_length=1, max_length=200),
    db: Session = Depends(get_db),
) -> SearchOut:
    pattern = contains(q.strip())
    team = member.team_id

    players = db.scalars(
        select(Player).where(Player.team_id == team, Player.ign.ilike(pattern)).order_by(Player.ign).limit(LIMIT)
    ).all()
    opponents = db.scalars(
        select(Opponent)
        .where(Opponent.team_id == team, Opponent.name.ilike(pattern))
        .order_by(Opponent.name)
        .limit(LIMIT)
    ).all()

    # Players find only the files tagged to them, as with uploads.
    sources_query = select(Source).where(
        Source.team_id == team,
        Source.status != "failed",
        or_(
            Source.filename.ilike(pattern),
            Source.title.ilike(pattern),
            func.array_to_string(Source.tags, " ").ilike(pattern),
        ),
    )
    if not can(member, "view_staff_insights"):
        sources_query = sources_query.where(Source.player_id == member.player_id)
    sources = db.scalars(sources_query.order_by(Source.created_at.desc()).limit(LIMIT)).all()

    insights = db.execute(
        visible_insights(select(Insight, Source.kind), member)
        .join(Source, Source.id == Insight.source_id)
        .where(or_(Insight.text.ilike(pattern), Insight.summary.ilike(pattern)))
        .order_by(Insight.created_at.desc())
        .limit(LIMIT)
    ).all()

    return SearchOut(
        players=players,
        opponents=opponents,
        sources=[SearchSourceOut.model_validate(s) for s in sources],
        insights=[
            SearchInsightOut(
                id=i.id,
                source_id=i.source_id,
                source_kind=kind,
                summary=i.summary or i.text[:80],
                text=i.text,
                vod_seconds=i.vod_seconds,
            )
            for i, kind in insights
        ],
    )
