"""Blank boards for brainstorming, separate from VODs. The whole team sees and draws on them."""

import uuid
from typing import Annotated
from urllib.parse import urljoin

from fastapi import APIRouter, Depends, Form, HTTPException, Request, Response, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import CurrentMember
from app.db import get_db
from app.models import Board
from app.schemas import BoardIn, CanvasOut, CanvasSummaryOut, ImagePlace, PlaybackOut, ShapeIn, ShapeMoveIn, ShapeSavedOut
from app.services import drawing
from app.services.images import read_image
from app.services.storage import PLAYBACK_URL_SECONDS

router = APIRouter(prefix="/boards", tags=["boards"])

MAX_BOARDS = 100


@router.get("", response_model=list[CanvasSummaryOut])
def list_boards(member: CurrentMember, db: Session = Depends(get_db)) -> list[CanvasSummaryOut]:
    boards = db.scalars(
        select(Board).where(Board.team_id == member.team_id).order_by(Board.created_at.desc()).limit(MAX_BOARDS)
    )
    return [drawing.summary_out(board) for board in boards]


@router.post("", response_model=CanvasOut, status_code=201)
def create_board(payload: BoardIn, member: CurrentMember, db: Session = Depends(get_db)) -> CanvasOut:
    count = db.scalar(select(func.count()).select_from(Board).where(Board.team_id == member.team_id))
    if count >= MAX_BOARDS:
        raise HTTPException(409, f"Your team has {MAX_BOARDS} boards. Delete one first")
    board = Board(
        id=uuid.uuid4(),
        team_id=member.team_id,
        title=payload.name,
        shapes=[],
        version=0,
        created_by=member.user_id,
        created_by_name=member.display_name,
    )
    db.add(board)
    db.commit()
    db.refresh(board)
    return drawing.canvas_out(board)


@router.get("/{board_id}", response_model=CanvasOut)
def get_board(board_id: uuid.UUID, member: CurrentMember, db: Session = Depends(get_db)) -> CanvasOut:
    return drawing.canvas_out(drawing.get_canvas(db, Board, board_id, member))


@router.patch("/{board_id}", response_model=CanvasSummaryOut)
def rename_board(
    board_id: uuid.UUID, payload: BoardIn, member: CurrentMember, db: Session = Depends(get_db)
) -> CanvasSummaryOut:
    return drawing.summary_out(drawing.rename(db, Board, board_id, payload.name, member))


@router.delete("/{board_id}", status_code=204)
def delete_board(board_id: uuid.UUID, member: CurrentMember, db: Session = Depends(get_db)) -> Response:
    drawing.delete_canvas(db, Board, board_id, member)
    return Response(status_code=204)


@router.post("/{board_id}/shapes", response_model=ShapeSavedOut, status_code=201)
def add_shape(
    board_id: uuid.UUID, payload: ShapeIn, member: CurrentMember, db: Session = Depends(get_db)
) -> ShapeSavedOut:
    canvas, shape = drawing.add_shape(db, Board, board_id, payload, member)
    return ShapeSavedOut(version=canvas.version, shape=shape)


@router.patch("/{board_id}/shapes/{shape_id}", response_model=ShapeSavedOut)
def move_shape(
    board_id: uuid.UUID,
    shape_id: uuid.UUID,
    payload: ShapeMoveIn,
    member: CurrentMember,
    db: Session = Depends(get_db),
) -> ShapeSavedOut:
    canvas, shape = drawing.move_shape(db, Board, board_id, shape_id, payload, member)
    return ShapeSavedOut(version=canvas.version, shape=shape)


@router.delete("/{board_id}/shapes/{shape_id}", status_code=204)
def remove_shape(
    board_id: uuid.UUID, shape_id: uuid.UUID, member: CurrentMember, db: Session = Depends(get_db)
) -> Response:
    drawing.remove_shape(db, Board, board_id, shape_id, member)
    return Response(status_code=204)


@router.post("/{board_id}/images", response_model=ShapeSavedOut, status_code=201)
def add_image(
    board_id: uuid.UUID,
    place: Annotated[ImagePlace, Form()],
    file: UploadFile,
    member: CurrentMember,
    db: Session = Depends(get_db),
) -> ShapeSavedOut:
    image = read_image(file)
    canvas, shape = drawing.add_image(db, board_id, place, image, member)
    return ShapeSavedOut(version=canvas.version, shape=shape)


@router.get("/{board_id}/images/{shape_id}", response_model=PlaybackOut)
def get_image(
    board_id: uuid.UUID, shape_id: uuid.UUID, request: Request, member: CurrentMember, db: Session = Depends(get_db)
) -> PlaybackOut:
    """A link to a pasted picture that the browser loads directly."""
    url = drawing.image_url(db, board_id, shape_id, member)
    return PlaybackOut(url=urljoin(str(request.base_url), url), expires_in=PLAYBACK_URL_SECONDS)


@router.get("/{board_id}/live")
async def live_board(
    board_id: uuid.UUID, request: Request, member: CurrentMember, db: Session = Depends(get_db)
) -> StreamingResponse:
    return await drawing.live_response(request, db, Board, board_id, member)
