"""Multipart uploads: the browser sends parts straight to R2, not through this API.

With STORAGE_BACKEND=local the parts come to PUT /uploads/{source_id}/parts/{n} instead.
"""

import hashlib
import logging
import os
import uuid
from datetime import UTC, datetime, timedelta
from urllib.parse import urljoin

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import CurrentMember, Member
from app.config import get_settings
from app.db import get_db
from app.media_types import FILE_TYPES, extension
from app.models import Player, Source
from app.permissions import can, upload_player_id
from app.pipeline.posters import make_posters
from app.pipeline.runner import start_pipeline
from app.schemas import (
    SourceOut,
    UploadAbortIn,
    UploadCompleteIn,
    UploadInitIn,
    UploadInitOut,
    UploadPartOut,
)
from app.services.storage import (
    PART_SIZE,
    LocalStorage,
    StorageError,
    get_storage,
    original_key,
    valid_signature,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/uploads", tags=["uploads"])
signed_router = APIRouter(prefix="/uploads", tags=["uploads"])

# Longer than the links for sending parts last, so nobody can still be uploading.
ABANDONED_AFTER = timedelta(days=1)


def part_count(size_bytes: int) -> int:
    return -(-size_bytes // PART_SIZE)


def get_source_locked(db: Session, source_id: uuid.UUID, member: Member) -> Source:
    """A source of the member's team. Players can only reach the files tagged to them."""
    statement = select(Source).where(Source.id == source_id, Source.team_id == member.team_id)
    if not can(member, "manage_content"):
        if can(member, "view_staff_insights"):
            statement = statement.where(Source.uploaded_by_user_id == member.user_id)
        else:
            statement = statement.where(Source.player_id == member.player_id)
    source = db.scalar(statement.with_for_update())
    if source is None:
        raise HTTPException(404, "Source not found")
    return source


def format_size(size_bytes: float) -> str:
    gb = size_bytes / 1024**3
    return f"{gb:.1f} GB" if gb >= 1 else f"{size_bytes / 1024**2:.0f} MB"


def team_upload_bytes(db: Session, team_id: uuid.UUID, except_id: uuid.UUID | None) -> int:
    """Bytes the team has uploaded itself. Template media copied into the team doesn't count."""
    statement = select(func.coalesce(func.sum(Source.size_bytes), 0)).where(
        Source.team_id == team_id,
        Source.object_key.startswith("sources/"),
        # Failed uploads were deleted; files that failed processing are still stored.
        or_(Source.status != "failed", Source.stage != "failed"),
    )
    if except_id is not None:
        statement = statement.where(Source.id != except_id)
    return db.scalar(statement)


def check_limits(db: Session, team_id: uuid.UUID, size_bytes: int, except_id: uuid.UUID | None) -> None:
    settings = get_settings()
    max_file = settings.max_file_mb * 1024**2
    if size_bytes > max_file:
        raise HTTPException(413, f"Files can be up to {format_size(max_file)}. This one is {format_size(size_bytes)}.")
    limit = int(settings.team_storage_gb * 1024**3)
    used = team_upload_bytes(db, team_id, except_id)
    if used + size_bytes > limit:
        raise HTTPException(
            413,
            f"Your team has used {format_size(used)} of its {format_size(limit)}. "
            "This file doesn't fit.",
        )


def discard_files(source: Source) -> bool:
    """Remove an earlier attempt's files. A storage problem is logged and returns False."""
    try:
        storage = get_storage(source.storage_backend)
        if source.upload_id:
            storage.abort_upload(source.object_key, source.upload_id)
        for key in (source.object_key, source.review_key, source.thumbs_key, source.poster_key):
            # Sources copied from the template team share its files, which must survive.
            if key and str(source.id) in key:
                storage.delete(key)
    except StorageError as error:
        logger.warning("Could not clean up files for source %s: %s", source.id, error)
        return False
    return True


def mark_failed(source: Source, error: str) -> None:
    source.upload_id = None
    source.status = "failed"
    source.stage = "failed"
    source.error = error


def clear_abandoned(db: Session) -> int:
    """Delete the parts of uploads that were never finished, such as when the browser was closed."""
    abandoned = (
        Source.status == "uploading",
        Source.created_at < datetime.now(UTC) - ABANDONED_AFTER,
        Source.storage_backend == get_settings().storage_backend,  # the files this server can reach
    )
    cleared = 0
    for source_id in db.scalars(select(Source.id).where(*abandoned)).all():
        # Checked again under a lock: someone may be starting the same file again right now
        source = db.scalar(
            select(Source)
            .where(Source.id == source_id, *abandoned)
            .with_for_update(skip_locked=True)
            .execution_options(populate_existing=True)
        )
        if source is not None and discard_files(source):  # if not, the next start tries again
            mark_failed(source, "This upload never finished. Upload the file again.")
            cleared += 1
        db.commit()
    return cleared


@router.post("/init", response_model=UploadInitOut)
def init_upload(
    payload: UploadInitIn,
    request: Request,
    member: CurrentMember,
    db: Session = Depends(get_db),
) -> UploadInitOut:
    ext = extension(payload.filename)
    if ext not in FILE_TYPES:
        raise HTTPException(
            415, f"Ryze can't read .{ext} files" if ext else "The file has no extension"
        )
    kind, default_mime = FILE_TYPES[ext]
    # Do not let a caller choose what content type the storage provider serves.
    mime = default_mime
    player_id = upload_player_id(member, kind, payload.player_id)
    if player_id is not None and db.scalar(
        select(Player.id).where(Player.id == player_id, Player.team_id == member.team_id)
    ) is None:
        raise HTTPException(404, "Player not found")

    source = db.scalar(
        select(Source)
        .where(Source.team_id == member.team_id, Source.quick_hash == payload.quick_hash)
        .with_for_update()
    )
    if source is not None and not can(member, "manage_content"):
        if can(member, "view_staff_insights"):
            if source.uploaded_by_user_id != member.user_id:
                raise HTTPException(409, "This file belongs to another member")
        elif source.player_id != member.player_id:
            raise HTTPException(409, "This file belongs to another member")
    if source is not None and source.status not in ("uploading", "failed"):
        source.title = payload.title or payload.filename
        source.description = payload.description
        source.tags = payload.tags
        db.commit()
        return UploadInitOut(duplicate=True, source=SourceOut.model_validate(source))
    check_limits(db, member.team_id, payload.size_bytes, source.id if source else None)

    storage = get_storage()
    if source is None:
        source = Source(id=uuid.uuid4(), team_id=member.team_id, quick_hash=payload.quick_hash)
        db.add(source)
    else:
        # The same file was aborted, abandoned or failed: start again on the same row.
        discard_files(source)
        source.created_at = datetime.now(UTC)  # so clear_abandoned sees a new upload

    key = original_key(source.id, ext)
    upload_id = storage.start_upload(key, mime)
    source.kind = kind
    source.filename = payload.filename
    source.title = payload.title or payload.filename
    source.description = payload.description
    source.tags = payload.tags
    source.mime = mime
    source.size_bytes = payload.size_bytes
    source.status = "uploading"
    source.stage = "uploading"
    source.error = None
    source.storage_backend = storage.name
    source.object_key = key
    source.review_key = None
    source.thumbs_key = None
    source.poster_key = None
    source.duration_seconds = None
    source.upload_id = upload_id
    source.player_id = player_id
    source.uploaded_by_user_id = member.user_id
    if can(member, "manage_content"):
        source.uploaded_by = "Coach"
    elif can(member, "view_staff_insights"):
        source.uploaded_by = member.display_name
    else:
        source.uploaded_by = db.scalar(select(Player.ign).where(Player.id == player_id))
    try:
        db.commit()
    except IntegrityError as error:
        # Another request created this file's row a moment earlier.
        db.rollback()
        storage.abort_upload(key, upload_id)
        raise HTTPException(409, "This file is already being uploaded") from error

    base_url = str(request.base_url)
    return UploadInitOut(
        duplicate=False,
        source=SourceOut.model_validate(source),
        upload_id=upload_id,
        part_size=PART_SIZE,
        parts=[
            UploadPartOut(
                part_number=n,
                # Local part URLs are relative; R2 URLs are absolute and stay as they are.
                url=urljoin(base_url, storage.part_url(source.id, key, upload_id, n)),
            )
            for n in range(1, part_count(payload.size_bytes) + 1)
        ],
    )


@router.post("/complete", response_model=SourceOut)
def complete_upload(
    payload: UploadCompleteIn,
    member: CurrentMember,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
) -> Source:
    source = get_source_locked(db, payload.source_id, member)
    if not payload.process and not can(member, "manage_content"):
        raise HTTPException(403, "Only coaches can store files without processing")
    if source.status in ("queued", "processing", "ready", "stored"):
        return source  # a repeated request after the first one succeeded
    if source.status != "uploading" or not source.upload_id:
        raise HTTPException(409, "This upload is no longer active")

    parts = sorted((part.part_number, part.etag) for part in payload.parts)
    if [n for n, _ in parts] != list(range(1, part_count(source.size_bytes) + 1)):
        raise HTTPException(400, "The list of parts is incomplete")

    storage = get_storage(source.storage_backend)
    storage.complete_upload(source.object_key, source.upload_id, parts)
    source.upload_id = None

    if storage.size(source.object_key) != source.size_bytes:
        discard_files(source)
        mark_failed(source, "The uploaded file is not the expected size. Try uploading it again.")
        db.commit()
        raise HTTPException(400, source.error)

    source.status = "queued" if payload.process else "stored"
    source.stage = None
    db.commit()
    if payload.process:
        background.add_task(start_pipeline, source.id, source.kind)
    elif source.kind == "vod":
        background.add_task(make_posters, [source.id])
    return source


@router.post("/abort", response_model=SourceOut)
def abort_upload(
    payload: UploadAbortIn, member: CurrentMember, db: Session = Depends(get_db)
) -> Source:
    source = get_source_locked(db, payload.source_id, member)
    if source.status == "failed":
        return source
    if source.status != "uploading":
        raise HTTPException(409, "This upload has already finished")
    discard_files(source)
    mark_failed(source, "Upload cancelled")
    db.commit()
    return source


def local_upload_id(
    source_id: uuid.UUID,
    part_number: int,
    expires: int = 0,
    signature: str = "",
    db: Session = Depends(get_db),
) -> str:
    """The signature stands in for the team check: only the uploader's team was given the URL."""
    if get_settings().storage_backend != "local":
        raise HTTPException(404, "Upload not found")
    if not valid_signature(f"/uploads/{source_id}/parts/{part_number}", expires, signature):
        raise HTTPException(403, "This link has expired")
    source = db.get(Source, source_id)
    if source is None or source.storage_backend != "local":
        raise HTTPException(404, "Upload not found")
    if source.status != "uploading" or not source.upload_id:
        raise HTTPException(409, "This upload is no longer active")
    if not 1 <= part_number <= part_count(source.size_bytes):
        raise HTTPException(400, "Unknown part number")
    return source.upload_id


@signed_router.put("/{source_id}/parts/{part_number}")
async def put_local_part(
    part_number: int, request: Request, upload_id: str = Depends(local_upload_id)
) -> Response:
    """Local stand-in for R2's presigned part URLs. Returns the part's ETag like R2 does."""
    storage = LocalStorage(get_settings().storage_path)
    target = storage.part_path(upload_id, part_number)
    temp = target.with_name(f"{target.name}.{uuid.uuid4().hex}.tmp")
    digest = hashlib.md5(usedforsecurity=False)
    size = 0
    try:
        with open(temp, "wb") as out:
            async for chunk in request.stream():
                size += len(chunk)
                if size > PART_SIZE:
                    raise HTTPException(413, "The part is too large")
                digest.update(chunk)
                out.write(chunk)
        os.replace(temp, target)
    except FileNotFoundError as error:
        raise HTTPException(409, "This upload is no longer active") from error
    finally:
        temp.unlink(missing_ok=True)
    return Response(headers={"ETag": f'"{digest.hexdigest()}"'})
