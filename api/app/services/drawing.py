"""Shared whiteboards: drawings on a VOD frame and blank boards.

Both hold a list of shapes. Members add and remove one shape at a time under a row lock, so
two people drawing together never overwrite each other. Every change raises the version and
is published to the open live streams.
"""

import asyncio
import json
import time
import uuid
from collections.abc import AsyncIterator, Callable
from typing import TypeVar

from fastapi import HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Session

from app.auth import Member
from app.models import Board, TeamMember, VodDrawing
from app.permissions import can
from app.pipeline.progress import ProgressBroker
from app.schemas import (
    UNTITLED_BOARD,
    CanvasOut,
    CanvasPerson,
    CanvasSummaryOut,
    DrawingDetailsIn,
    ImagePlace,
    ShapeIn,
    ShapeMoveIn,
)
from app.services.images import Image, put_image
from app.services.storage import StorageError, get_storage

MAX_SHAPES = 300
MAX_IMAGES = 20  # pasted pictures on one board
# How often a stream re-reads the database: it catches changes made in another API process,
# and ends the stream of someone who was removed from the team.
RECHECK_SECONDS = 15.0
# The quick colours. Any other is a hex code
COLORS = {VodDrawing: ("purple", "blue", "white"), Board: ("purple", "blue", "black")}

Canvas = VodDrawing | Board
C = TypeVar("C", VodDrawing, Board)

broker = ProgressBroker()


def _notes_in(model: type[Canvas]):
    """SQL for the words written on a canvas, or null when there are none."""
    shape = func.jsonb_array_elements(model.shapes, type_=JSONB).column_valued("shape")
    return (
        select(func.string_agg(shape["text"].astext, "\n"))
        .where(shape["type"].astext == "text")
        .correlate(model)
        .scalar_subquery()
    )


# Everything people wrote, for Ask Ryze and search. A category reads as words: "jungle pathing".
DRAWING_TEXTS = (
    VodDrawing.label,
    func.replace(VodDrawing.category, "_", " "),
    VodDrawing.observation,
    VodDrawing.takeaway,
    _notes_in(VodDrawing),
)
BOARD_TEXTS = (func.nullif(Board.title, UNTITLED_BOARD), _notes_in(Board))


def notes_on(canvas: Canvas) -> list[str]:
    return [shape["text"] for shape in canvas.shapes if shape["type"] == "text"]


def category_name(drawing: VodDrawing) -> str | None:
    return drawing.category.replace("_", " ").capitalize() if drawing.category else None


def drawing_name(drawing: VodDrawing) -> str:
    category = category_name(drawing)
    return drawing.label or (f"{category} drawing" if category else "VOD drawing")


def get_canvas(db: Session, model: type[C], canvas_id: uuid.UUID, member: Member, *, lock: bool = False) -> C:
    statement = select(model).where(model.id == canvas_id, model.team_id == member.team_id)
    if lock:
        # populate_existing: use the locked row, not a copy this session read earlier
        statement = statement.with_for_update().execution_options(populate_existing=True)
    canvas = db.scalar(statement)
    if canvas is None:
        raise HTTPException(404, "Drawing not found" if model is VodDrawing else "Board not found")
    return canvas


def canvas_name(canvas: Canvas) -> str | None:
    return canvas.title if isinstance(canvas, Board) else canvas.label


def _summary(canvas: Canvas) -> dict:
    people: dict[tuple, CanvasPerson] = {}
    for shape in canvas.shapes:
        name = shape.get("author_name")
        if name:
            person = CanvasPerson(user_id=shape.get("author_id"), name=name)
            people.setdefault((person.user_id, name if person.user_id is None else None), person)
    return {
        "id": canvas.id,
        "name": canvas_name(canvas),
        "version": canvas.version,
        "created_by": canvas.created_by,
        "created_by_name": canvas.created_by_name,
        "created_at": canvas.created_at,
        "people": list(people.values()),
        "vod_id": canvas.source_id if isinstance(canvas, VodDrawing) else None,
        "seconds": canvas.seconds if isinstance(canvas, VodDrawing) else None,
        **(details_of(canvas) if isinstance(canvas, VodDrawing) else {}),
    }


def details_of(canvas: VodDrawing) -> dict:
    return {
        "name": canvas.label,
        "category": canvas.category,
        "observation": canvas.observation,
        "takeaway": canvas.takeaway,
    }


def summary_out(canvas: Canvas) -> CanvasSummaryOut:
    return CanvasSummaryOut(**_summary(canvas))


def canvas_out(canvas: Canvas) -> CanvasOut:
    return CanvasOut(**_summary(canvas), shapes=canvas.shapes)


def stored_shape(model: type[Canvas], shape: ShapeIn, member: Member) -> dict:
    """The shape as saved. The author always comes from the sign-in, never from the request."""
    if not shape.color.startswith("#") and shape.color not in COLORS[model]:
        raise HTTPException(422, f"color must be a hex code or one of {', '.join(COLORS[model])}")
    return {
        **shape.model_dump(mode="json", by_alias=True),
        "author_id": str(member.user_id),
        "author_name": member.display_name,
    }


def add_shape(db: Session, model: type[C], canvas_id: uuid.UUID, shape: ShapeIn, member: Member) -> tuple[C, dict]:
    return _add(db, model, canvas_id, stored_shape(model, shape, member), member)


def _check_new(canvas: Canvas, new: dict) -> dict | None:
    """The saved shape when the same request is sent twice, or None when there is room for it."""
    existing = next((s for s in canvas.shapes if s.get("id") == new["id"]), None)
    if existing is not None:
        if existing.get("author_id") != new["author_id"] or existing["type"] != new["type"]:
            raise HTTPException(409, "This shape already exists")
        return existing
    if len(canvas.shapes) >= MAX_SHAPES:
        raise HTTPException(409, f"This is full: {MAX_SHAPES} shapes at most. Erase some first")
    if new["type"] == "image" and sum(s["type"] == "image" for s in canvas.shapes) >= MAX_IMAGES:
        raise HTTPException(409, f"A board holds {MAX_IMAGES} pictures. Erase one first")
    return None


def _add(db: Session, model: type[C], canvas_id: uuid.UUID, new: dict, member: Member) -> tuple[C, dict]:
    canvas = get_canvas(db, model, canvas_id, member, lock=True)
    existing = _check_new(canvas, new)
    if existing is not None:
        return canvas, existing
    canvas.shapes = [*canvas.shapes, new]
    _save(db, canvas, {"type": "added", "shape": new})
    return canvas, new


def image_key(board_id: uuid.UUID, shape: dict) -> str:
    return f"boards/{board_id}/{shape['id']}.{shape['ext']}"


def add_image(db: Session, board_id: uuid.UUID, place: ImagePlace, image: Image, member: Member) -> tuple[Board, dict]:
    """A pasted picture: the file goes to storage, and the board keeps its place and size."""
    new = {
        **place.model_dump(mode="json"),
        "type": "image",
        "color": "black",  # every shape has a colour; pictures don't use it
        "ext": image.ext,
        "author_id": str(member.user_id),
        "author_name": member.display_name,
    }
    board = get_canvas(db, Board, board_id, member)
    existing = _check_new(board, new)
    if existing is not None:
        return board, existing
    db.rollback()  # don't hold a connection during the upload
    put_image(image, image_key(board_id, new))
    try:
        return _add(db, Board, board_id, new, member)
    except HTTPException:
        # The board was deleted or filled up meanwhile
        _delete_images(board_id, [new])
        raise


def image_url(db: Session, board_id: uuid.UUID, shape_id: uuid.UUID, member: Member) -> str:
    board = get_canvas(db, Board, board_id, member)
    shape = next((s for s in board.shapes if s["id"] == str(shape_id) and s["type"] == "image"), None)
    if shape is None:
        raise HTTPException(404, "Picture not found")
    return get_storage().get_url(image_key(board_id, shape))


def _delete_images(canvas_id: uuid.UUID, shapes: list[dict]) -> None:
    for shape in shapes:
        if shape["type"] == "image":
            try:
                get_storage().delete(image_key(canvas_id, shape))
            except StorageError:
                pass  # an orphaned file is harmless; the board is already saved


def moved(shape: dict, x: float, y: float) -> dict:
    """The shape with its anchor at x, y, kept inside the frame. Mirrors moveShape in web/lib/drawing.ts."""
    ends = {"pen": lambda s: s["points"], "arrow": lambda s: [s["from"], s["to"]]}
    points = ends.get(shape["type"], lambda s: [[s["x"], s["y"]]])(shape)

    def step(axis: int, to: float, size: float = 0) -> float:
        values = [p[axis] for p in points]
        return round(max(-min(values), min(1 - max(values) - size, to - values[0])), 4)

    dx, dy = step(0, x, shape.get("w", 0)), step(1, y, shape.get("h", 0))

    def shift(point: list[float]) -> list[float]:
        # Rounding must not push a point over the edge
        return [min(1, max(0, round(point[0] + dx, 4))), min(1, max(0, round(point[1] + dy, 4)))]

    if shape["type"] == "pen":
        return {**shape, "points": [shift(p) for p in points]}
    if shape["type"] == "arrow":
        return {**shape, "from": shift(shape["from"]), "to": shift(shape["to"])}
    new_x, new_y = shift(points[0])
    return {**shape, "x": new_x, "y": new_y}


def move_shape(
    db: Session, model: type[C], canvas_id: uuid.UUID, shape_id: uuid.UUID, to: ShapeMoveIn, member: Member
) -> tuple[C, dict]:
    """Anyone on the team can move anything. The shape stays its author's, and keeps its place in the pile."""
    canvas = get_canvas(db, model, canvas_id, member, lock=True)
    shape = next((s for s in canvas.shapes if s.get("id") == str(shape_id)), None)
    if shape is None:
        raise HTTPException(404, "Someone erased that")
    new = moved(shape, to.x, to.y)
    if new != shape:
        canvas.shapes = [new if s is shape else s for s in canvas.shapes]
        _save(db, canvas, {"type": "moved", "shape": new})
    return canvas, new


def remove_shape(db: Session, model: type[C], canvas_id: uuid.UUID, shape_id: uuid.UUID, member: Member) -> C:
    canvas = get_canvas(db, model, canvas_id, member, lock=True)
    shape = next((s for s in canvas.shapes if s.get("id") == str(shape_id)), None)
    if shape is None:
        return canvas  # already erased, perhaps by someone else
    if shape.get("author_id") != str(member.user_id) and not can(member, "manage_content"):
        raise HTTPException(403, "You can erase only what you drew")
    canvas.shapes = [s for s in canvas.shapes if s.get("id") != str(shape_id)]
    _save(db, canvas, {"type": "removed", "shape_id": str(shape_id)})
    _delete_images(canvas_id, [shape])
    return canvas


def rename(db: Session, model: type[C], canvas_id: uuid.UUID, name: str | None, member: Member) -> C:
    canvas = get_canvas(db, model, canvas_id, member, lock=True)
    if isinstance(canvas, Board):
        canvas.title = name
    else:
        canvas.label = name
    _save(db, canvas, {"type": "renamed", "name": name})
    return canvas


def update_details(db: Session, drawing_id: uuid.UUID, changes: DrawingDetailsIn, member: Member) -> VodDrawing:
    """The whole team reads the details; the drawing's creator, coaches and head coaches write them."""
    canvas = get_canvas(db, VodDrawing, drawing_id, member, lock=True)
    if canvas.created_by != member.user_id and not can(member, "manage_content"):
        raise HTTPException(403, "Only its creator or a coach can edit these details")
    before = details_of(canvas)
    for name, value in changes.model_dump(exclude_unset=True).items():
        setattr(canvas, "label" if name == "name" else name, value)
    if details_of(canvas) != before:
        _save(db, canvas, {"type": "details", **details_of(canvas)})
    return canvas


def delete_canvas(db: Session, model: type[C], canvas_id: uuid.UUID, member: Member) -> None:
    canvas = get_canvas(db, model, canvas_id, member, lock=True)
    if canvas.created_by != member.user_id and not can(member, "manage_content"):
        raise HTTPException(403, "Only its creator or a coach can delete this")
    shapes = canvas.shapes
    db.delete(canvas)
    db.commit()
    broker.publish(canvas_id, {"type": "deleted"})
    _delete_images(canvas_id, shapes)


def _save(db: Session, canvas: Canvas, event: dict) -> None:
    canvas.version += 1
    db.commit()
    broker.publish(canvas.id, {**event, "version": canvas.version})


def _sse(event: dict) -> str:
    return f"data: {json.dumps(event)}\n\n"


async def live_events(
    canvas_id: uuid.UUID,
    read: Callable[[int | None], dict | None],
    is_disconnected: Callable,
    recheck_seconds: float | None = None,
) -> AsyncIterator[str]:
    """The whole drawing first, then each change.

    read(version) returns a snapshot event, None when the drawing is still at that version,
    or a "deleted" event when it is gone. A change that arrives out of order, or a version
    this process never published, sends the whole drawing again.
    """
    recheck = RECHECK_SECONDS if recheck_seconds is None else recheck_seconds
    queue = broker.subscribe(canvas_id)
    try:
        event = await run_in_threadpool(read, None)  # after subscribing, so nothing is missed
        yield _sse(event)
        if event["type"] == "deleted":
            return
        version = event["version"]
        checked = time.monotonic()
        while True:
            try:
                wait = max(0.0, checked + recheck - time.monotonic())
                change = await asyncio.wait_for(queue.get(), timeout=wait)
            except TimeoutError:
                change = None
            if change is not None:
                if change["type"] == "deleted":
                    yield _sse(change)
                    return
                if change["version"] <= version:
                    continue  # already in the last snapshot
                if change["version"] == version + 1:
                    version = change["version"]
                    yield _sse(change)
                    continue
            if await is_disconnected():
                return
            event = await run_in_threadpool(read, version)
            checked = time.monotonic()
            if event is None:
                yield ": still here\n\n"  # keeps proxies from closing the stream
                continue
            yield _sse(event)
            if event["type"] == "deleted":
                return
            version = event["version"]
    finally:
        broker.unsubscribe(canvas_id, queue)


def reader(db: Session, model: type[C], canvas_id: uuid.UUID, member: Member) -> Callable[[int | None], dict | None]:
    def read(version: int | None) -> dict | None:
        try:
            still_in_team = db.scalar(
                select(TeamMember.id).where(
                    TeamMember.user_id == member.user_id, TeamMember.team_id == member.team_id
                )
            )
            if still_in_team is None:
                return {"type": "deleted"}
            current = db.scalar(
                select(model.version).where(model.id == canvas_id, model.team_id == member.team_id)
            )
            if current is None:
                return {"type": "deleted"}
            if current == version:
                return None
            db.expire_all()
            canvas = get_canvas(db, model, canvas_id, member)
            return {
                "type": "snapshot",
                "version": canvas.version,
                "canvas": canvas_out(canvas).model_dump(mode="json", by_alias=True),
            }
        finally:
            db.rollback()  # hand the connection back between reads

    return read


async def live_response(
    request: Request, db: Session, model: type[C], canvas_id: uuid.UUID, member: Member
) -> StreamingResponse:
    """Server-Sent Events. The browser reads them with fetch, which can send the sign-in header."""

    def check() -> None:
        get_canvas(db, model, canvas_id, member)
        db.rollback()

    await run_in_threadpool(check)  # answers 404 before the stream starts
    return StreamingResponse(
        live_events(canvas_id, reader(db, model, canvas_id, member), request.is_disconnected),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
