"""Insight cards: list the ones the caller may see, and let coaches edit and approve them."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.auth import CurrentMember
from app.db import get_db
from app.models import INSIGHT_STATUSES, TOPICS, Insight, Opponent, Player, Source, VodMarker
from app.permissions import ManageContentMember, visible_insights
from app.routers.events import check_team_rows
from app.schemas import InsightCardOut, InsightOut, InsightPatchIn
from app.services.embedder import get_embedder

router = APIRouter(prefix="/insights", tags=["insights"])


def card_out(insight: Insight, source: Source) -> InsightCardOut:
    return InsightCardOut(
        **InsightOut.model_validate(insight).model_dump(),
        source_kind=source.kind,
        source_name=source.title or source.filename,
    )


@router.get("", response_model=list[InsightCardOut])
def list_insights(
    member: CurrentMember,
    player_id: uuid.UUID | None = None,
    opponent_id: uuid.UUID | None = None,
    source_id: uuid.UUID | None = None,
    topic: str | None = Query(None),
    status: str | None = Query(None),
    limit: int = Query(100, ge=1, le=200),
    db: Session = Depends(get_db),
) -> list[InsightCardOut]:
    """Newest first; cards from the same file follow the VOD's clock."""
    if topic is not None and topic not in TOPICS:
        raise HTTPException(422, f"topic must be one of {', '.join(TOPICS)}")
    if status is not None and status not in INSIGHT_STATUSES:
        raise HTTPException(422, f"status must be one of {', '.join(INSIGHT_STATUSES)}")
    statement = visible_insights(select(Insight, Source).join(Source, Source.id == Insight.source_id), member)
    if player_id:
        statement = statement.where(Insight.player_ids.contains([player_id]))
    if opponent_id:
        statement = statement.where(Insight.opponent_id == opponent_id)
    if source_id:
        statement = statement.where(Insight.source_id == source_id)
    if topic:
        statement = statement.where(Insight.topic == topic)
    if status:
        statement = statement.where(Insight.status == status)
    rows = db.execute(
        statement.order_by(
            Source.created_at.desc(), Source.id, Insight.vod_seconds.nulls_last(), Insight.created_at.desc(), Insight.id
        ).limit(limit)
    )
    return [card_out(insight, source) for insight, source in rows]


@router.patch("/{insight_id}", response_model=InsightCardOut)
def update_insight(
    insight_id: uuid.UUID, body: InsightPatchIn, member: ManageContentMember, db: Session = Depends(get_db)
) -> InsightCardOut:
    row = db.execute(
        visible_insights(select(Insight, Source).join(Source, Source.id == Insight.source_id), member).where(
            Insight.id == insight_id
        )
    ).one_or_none()
    if row is None:
        raise HTTPException(404, "Insight not found")
    insight, source = row
    changes = body.model_dump(exclude_unset=True)

    for field in ("text", "player_ids", "status"):
        if field in changes and changes[field] is None:
            raise HTTPException(422, f"{field} can't be empty")
    if "text" in changes:
        changes["text"] = changes["text"].strip()
        if not changes["text"]:
            raise HTTPException(422, "text can't be empty")
    if "summary" in changes:
        changes["summary"] = (changes["summary"] or "").strip() or None
    if changes.get("status") == "suggested" and insight.author != "ai":
        raise HTTPException(422, "Only AI cards can be suggested")
    if "player_ids" in changes:
        changes["player_ids"] = list(dict.fromkeys(changes["player_ids"]))
        check_team_rows(db, member.team_id, Player, set(changes["player_ids"]), "Player")
    if "opponent_id" in changes:
        check_team_rows(db, member.team_id, Opponent, {changes["opponent_id"]} - {None}, "Opponent")

    if "text" in changes and changes["text"] != insight.text:
        insight.embedding = get_embedder().embed([changes["text"]])[0]
    for field, value in changes.items():
        setattr(insight, field, value)
    if changes.get("summary"):
        # The card's dot on the VOD timeline carries the same words
        db.execute(
            update(VodMarker)
            .where(VodMarker.team_id == member.team_id, VodMarker.insight_id == insight.id)
            .values(label=changes["summary"])
        )
    db.commit()
    return card_out(insight, source)
