"""Drawings on VOD frames. The whole team sees them and draws on them, players included."""

import uuid
from urllib.parse import urljoin

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import CurrentMember, Member
from app.config import get_settings
from app.db import get_db
from app.models import Source, VodDrawing
from app.pipeline import posters
from app.schemas import (
    CanvasOut,
    CanvasSummaryOut,
    DrawingDetailsIn,
    DrawingIn,
    DrawingLabelIn,
    ShapeIn,
    ShapeMoveIn,
    ShapeSavedOut,
    VodOut,
)
from app.services import drawing
from app.services.storage import steady_url

router = APIRouter(tags=["drawings"])

MAX_DRAWINGS_PER_VOD = 100


def get_vod(db: Session, vod_id: uuid.UUID, member: Member) -> Source:
    vod = db.scalar(
        select(Source).where(Source.id == vod_id, Source.team_id == member.team_id, Source.kind == "vod")
    )
    if vod is None:
        raise HTTPException(404, "VOD not found")
    return vod


@router.get("/vods", response_model=list[VodOut])
def list_vods(
    request: Request, member: CurrentMember, background: BackgroundTasks, db: Session = Depends(get_db)
) -> list[VodOut]:
    """The team's VODs, newest first. Like playback, they are open to every member.

    VODs from before thumbnails were saved get theirs made after this answer.
    """
    drawings = (
        select(func.count()).where(VodDrawing.source_id == Source.id).correlate(Source).scalar_subquery()
    )
    rows = db.execute(
        select(
            Source.id,
            Source.title,
            Source.filename,
            Source.description,
            Source.duration_seconds,
            Source.tags,
            Source.created_at,
            Source.status,
            Source.storage_backend,
            Source.poster_key,
            drawings.label("drawing_count"),
        )
        .where(
            Source.team_id == member.team_id,
            Source.kind == "vod",
            Source.status.in_(("queued", "processing", "ready", "stored")),
        )
        .order_by(Source.created_at.desc())
        .limit(100)
    ).all()
    # Files in local storage can't be reached once it is turned off
    reachable = {row.id for row in rows if row.storage_backend == "r2" or get_settings().storage_backend == "local"}
    missing = [r.id for r in rows if r.id in reachable and not r.poster_key and r.status in ("ready", "stored")]
    if new := posters.claim(missing):
        background.add_task(posters.make_posters, new)

    def thumbnail(row) -> str | None:
        if not row.poster_key or row.id not in reachable:
            return None
        return urljoin(str(request.base_url), steady_url(row.storage_backend, row.poster_key))

    return [VodOut.model_validate({**row._mapping, "thumbnail_url": thumbnail(row)}) for row in rows]


@router.get("/drawings", response_model=list[CanvasSummaryOut])
def list_drawings(
    member: CurrentMember, vod_id: uuid.UUID | None = None, db: Session = Depends(get_db)
) -> list[CanvasSummaryOut]:
    """Saved drawings: one VOD's in time order, or the team's newest first."""
    statement = select(VodDrawing).where(VodDrawing.team_id == member.team_id)
    if vod_id:
        statement = statement.where(VodDrawing.source_id == vod_id).order_by(
            VodDrawing.seconds, VodDrawing.created_at
        )
    else:
        statement = statement.order_by(VodDrawing.created_at.desc())
    return [drawing.summary_out(d) for d in db.scalars(statement.limit(MAX_DRAWINGS_PER_VOD))]


@router.post("/vods/{vod_id}/drawings", response_model=CanvasOut, status_code=201)
def create_drawing(
    vod_id: uuid.UUID, payload: DrawingIn, member: CurrentMember, db: Session = Depends(get_db)
) -> CanvasOut:
    """Starts a drawing with its first shape, so empty drawings are never saved."""
    vod = get_vod(db, vod_id, member)
    if vod.duration_seconds is not None and payload.seconds > vod.duration_seconds + 1:
        raise HTTPException(422, "That moment is after the end of the VOD")
    count = db.scalar(select(func.count()).select_from(VodDrawing).where(VodDrawing.source_id == vod.id))
    if count >= MAX_DRAWINGS_PER_VOD:
        raise HTTPException(409, f"This VOD has {MAX_DRAWINGS_PER_VOD} drawings. Delete one first")
    canvas = VodDrawing(
        id=uuid.uuid4(),
        team_id=member.team_id,
        source_id=vod.id,
        seconds=payload.seconds,
        label=payload.label,
        shapes=[drawing.stored_shape(VodDrawing, payload.shape, member)],
        version=1,
        created_by=member.user_id,
        created_by_name=member.display_name,
    )
    db.add(canvas)
    db.commit()
    db.refresh(canvas)
    return drawing.canvas_out(canvas)


@router.get("/drawings/{drawing_id}", response_model=CanvasOut)
def get_drawing(drawing_id: uuid.UUID, member: CurrentMember, db: Session = Depends(get_db)) -> CanvasOut:
    return drawing.canvas_out(drawing.get_canvas(db, VodDrawing, drawing_id, member))


@router.patch("/drawings/{drawing_id}", response_model=CanvasSummaryOut)
def rename_drawing(
    drawing_id: uuid.UUID, payload: DrawingLabelIn, member: CurrentMember, db: Session = Depends(get_db)
) -> CanvasSummaryOut:
    return drawing.summary_out(drawing.rename(db, VodDrawing, drawing_id, payload.name, member))


@router.patch("/drawings/{drawing_id}/details", response_model=CanvasSummaryOut)
def update_details(
    drawing_id: uuid.UUID, payload: DrawingDetailsIn, member: CurrentMember, db: Session = Depends(get_db)
) -> CanvasSummaryOut:
    return drawing.summary_out(drawing.update_details(db, drawing_id, payload, member))


@router.delete("/drawings/{drawing_id}", status_code=204)
def delete_drawing(drawing_id: uuid.UUID, member: CurrentMember, db: Session = Depends(get_db)) -> Response:
    drawing.delete_canvas(db, VodDrawing, drawing_id, member)
    return Response(status_code=204)


@router.post("/drawings/{drawing_id}/shapes", response_model=ShapeSavedOut, status_code=201)
def add_shape(
    drawing_id: uuid.UUID, payload: ShapeIn, member: CurrentMember, db: Session = Depends(get_db)
) -> ShapeSavedOut:
    canvas, shape = drawing.add_shape(db, VodDrawing, drawing_id, payload, member)
    return ShapeSavedOut(version=canvas.version, shape=shape)


@router.patch("/drawings/{drawing_id}/shapes/{shape_id}", response_model=ShapeSavedOut)
def move_shape(
    drawing_id: uuid.UUID,
    shape_id: uuid.UUID,
    payload: ShapeMoveIn,
    member: CurrentMember,
    db: Session = Depends(get_db),
) -> ShapeSavedOut:
    canvas, shape = drawing.move_shape(db, VodDrawing, drawing_id, shape_id, payload, member)
    return ShapeSavedOut(version=canvas.version, shape=shape)


@router.delete("/drawings/{drawing_id}/shapes/{shape_id}", status_code=204)
def remove_shape(
    drawing_id: uuid.UUID, shape_id: uuid.UUID, member: CurrentMember, db: Session = Depends(get_db)
) -> Response:
    drawing.remove_shape(db, VodDrawing, drawing_id, shape_id, member)
    return Response(status_code=204)


@router.get("/drawings/{drawing_id}/live")
async def live_drawing(
    drawing_id: uuid.UUID, request: Request, member: CurrentMember, db: Session = Depends(get_db)
) -> StreamingResponse:
    return await drawing.live_response(request, db, VodDrawing, drawing_id, member)
