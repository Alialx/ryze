import uuid
from urllib.parse import urljoin

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import CurrentMember
from app.config import get_settings
from app.db import get_db
from app.models import Source
from app.schemas import PlaybackOut
from app.services.storage import PLAYBACK_URL_SECONDS, get_storage

router = APIRouter(prefix="/vods", tags=["vods"])


@router.get("/{vod_id}/playback", response_model=PlaybackOut)
def get_playback(
    vod_id: uuid.UUID, request: Request, member: CurrentMember, db: Session = Depends(get_db)
) -> PlaybackOut:
    """A URL the video element plays directly: the review copy, or the original without one."""
    source = db.scalar(
        select(Source).where(
            Source.id == vod_id, Source.team_id == member.team_id, Source.kind == "vod"
        )
    )
    if source is None:
        raise HTTPException(404, "VOD not found")
    if source.storage_backend == "local" and get_settings().storage_backend != "local":
        raise HTTPException(404, "This VOD is in local storage, which is turned off")

    storage = get_storage(source.storage_backend)
    for key in (source.review_key, source.object_key):
        if key and storage.size(key) is not None:
            return PlaybackOut(
                url=urljoin(str(request.base_url), storage.get_url(key)),
                expires_in=PLAYBACK_URL_SECONDS,
            )
    raise HTTPException(404, "This VOD has no video file")
