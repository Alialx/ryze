"""Sources: list them, open one with its transcript and insights, follow its progress,
and process a stored or failed file."""

import asyncio
import json
import uuid
from collections.abc import AsyncIterator

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.auth import CurrentMember, Member
from app.db import get_db
from app.models import SOURCE_KINDS, SOURCE_STATUSES, TOPICS, Event, Insight, Opponent, Source, Transcript
from app.permissions import can, visible_insights
from app.pipeline.progress import broker
from app.pipeline.runner import progress_event, start_pipeline
from app.routers.events import event_title
from app.schemas import SourceDetailOut, SourceEventOut, SourceOut
from app.services.storage import get_storage

router = APIRouter(prefix="/sources", tags=["sources"])

# A stream ends once the file reaches one of these.
FINAL_STATUSES = ("ready", "stored", "failed")
# How often a stream re-reads the database in case an event was missed.
RECHECK_SECONDS = 3.0
LINKED_LIMIT = 5


def visible_sources(member: Member):
    """Sources this member may open. Players reach only the files tagged to them."""
    statement = select(Source).where(Source.team_id == member.team_id)
    if not can(member, "view_staff_insights"):
        statement = statement.where(Source.player_id == member.player_id)
    return statement


def get_visible_source(db: Session, source_id: uuid.UUID, member: Member) -> Source:
    source = db.scalar(visible_sources(member).where(Source.id == source_id))
    if source is None:
        raise HTTPException(404, "File not found")
    return source


@router.get("", response_model=list[SourceOut])
def list_sources(
    member: CurrentMember,
    kind: list[str] | None = Query(None),
    status: str | None = Query(None),
    player_id: uuid.UUID | None = None,
    opponent_id: uuid.UUID | None = None,
    topic: str | None = Query(None),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
) -> list[Source]:
    if not set(kind or ()) <= set(SOURCE_KINDS):
        raise HTTPException(422, f"kind must be one of {', '.join(SOURCE_KINDS)}")
    if status is not None and status not in SOURCE_STATUSES:
        raise HTTPException(422, f"status must be one of {', '.join(SOURCE_STATUSES)}")
    if topic is not None and topic not in TOPICS:
        raise HTTPException(422, f"topic must be one of {', '.join(TOPICS)}")

    def with_insight(clause):
        """Files with an insight that matches, counting only insights the caller may see."""
        return Source.id.in_(visible_insights(select(Insight.source_id), member).where(clause))

    statement = visible_sources(member)
    if kind:
        statement = statement.where(Source.kind.in_(kind))
    if status:
        statement = statement.where(Source.status == status)
    if player_id:
        statement = statement.where(
            or_(Source.player_id == player_id, with_insight(Insight.player_ids.contains([player_id])))
        )
    if opponent_id:
        against = select(Event.id).where(Event.team_id == member.team_id, Event.opponent_id == opponent_id)
        statement = statement.where(
            or_(Source.event_id.in_(against), with_insight(Insight.opponent_id == opponent_id))
        )
    if topic:
        statement = statement.where(with_insight(Insight.topic == topic))
    return list(db.scalars(statement.order_by(Source.created_at.desc()).limit(limit)))


@router.get("/{source_id}", response_model=SourceDetailOut)
def get_source(source_id: uuid.UUID, member: CurrentMember, db: Session = Depends(get_db)) -> SourceDetailOut:
    source = get_visible_source(db, source_id, member)
    transcript = db.scalar(select(Transcript).where(Transcript.source_id == source.id))
    insights = db.scalars(
        visible_insights(select(Insight), member)
        .where(Insight.source_id == source.id)
        .order_by(Insight.vod_seconds.nulls_last(), Insight.created_at)
    ).all()
    detail = SourceDetailOut.model_validate(source)
    detail.transcript = transcript
    detail.insights = list(insights)
    event = source.event_id and db.scalar(
        select(Event).where(Event.id == source.event_id, Event.team_id == member.team_id)
    )
    if event:
        opponent = event.opponent_id and db.scalar(
            select(Opponent).where(Opponent.id == event.opponent_id, Opponent.team_id == member.team_id)
        )
        detail.event = SourceEventOut(
            id=event.id, title=event_title(event, opponent or None), starts_at=event.starts_at
        )
        detail.linked = list(
            db.scalars(
                visible_sources(member)
                .where(Source.event_id == event.id, Source.id != source.id)
                .order_by(Source.created_at.desc())
                .limit(LINKED_LIMIT)
            )
        )
    return detail


@router.post("/{source_id}/process", response_model=SourceOut, status_code=202)
def process_source(
    source_id: uuid.UUID,
    member: CurrentMember,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
) -> Source:
    """Process a stored file, or try a failed one again."""
    source = db.scalar(visible_sources(member).where(Source.id == source_id).with_for_update())
    if source is None or (
        can(member, "view_staff_insights") and not can(member, "manage_content")
    ):
        raise HTTPException(404, "File not found")
    if source.status in ("queued", "processing"):
        return source
    if source.status not in ("stored", "failed"):
        raise HTTPException(409, "Only stored or failed files can be processed")
    if source.upload_id or get_storage(source.storage_backend).size(source.object_key) is None:
        raise HTTPException(409, "This file never finished uploading. Upload it again.")
    source.status = "queued"
    source.stage = None
    source.error = None
    db.commit()
    background.add_task(start_pipeline, source.id, source.kind)
    return source


def _sse(event: dict) -> str:
    return f"data: {json.dumps(event)}\n\n"


@router.get("/{source_id}/progress")
async def source_progress(
    source_id: uuid.UUID, request: Request, member: CurrentMember, db: Session = Depends(get_db)
) -> StreamingResponse:
    """Server-Sent Events: the file's status and stage now, then each change, until it's done.

    The browser reads this with fetch, because EventSource can't send the sign-in headers.
    """

    def read() -> dict:
        db.expire_all()
        event = progress_event(get_visible_source(db, source_id, member))
        db.rollback()  # hand the connection back between reads
        return event

    await run_in_threadpool(read)  # answers 404 before the stream starts

    async def stream() -> AsyncIterator[str]:
        queue = broker.subscribe(source_id)
        try:
            last = await run_in_threadpool(read)  # read again after subscribing, so nothing is missed
            yield _sse(last)
            while last["status"] not in FINAL_STATUSES:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=RECHECK_SECONDS)
                except TimeoutError:
                    if await request.is_disconnected():
                        return
                    event = await run_in_threadpool(read)
                    if event == last:
                        yield ": still working\n\n"  # keeps proxies from closing the stream
                        continue
                if event != last:
                    last = event
                    yield _sse(event)
        finally:
            broker.unsubscribe(source_id, queue)

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
