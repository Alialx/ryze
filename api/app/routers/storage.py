from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.config import get_settings
from app.schemas import StorageUsageOut
from app.services.storage import LocalStorage, StorageError, get_storage, valid_signature

router = APIRouter(tags=["storage"])
signed_router = APIRouter(tags=["storage"])

FREE_TIER_BYTES = 10_000_000_000  # R2's free plan: 10 GB
WARN_AT = 0.8


@router.get("/storage/usage", response_model=StorageUsageOut)
def storage_usage() -> StorageUsageOut:
    storage = get_storage()
    used = storage.usage_bytes()
    return StorageUsageOut(
        backend=storage.name,
        used_bytes=used,
        limit_bytes=FREE_TIER_BYTES,
        warning=used >= FREE_TIER_BYTES * WARN_AT,
    )


@signed_router.get("/files/{key:path}")
def get_local_file(key: str, expires: int = 0, signature: str = "") -> FileResponse:
    """Local stand-in for R2's presigned GET URLs. FileResponse handles range requests."""
    settings = get_settings()
    if settings.storage_backend != "local":
        raise HTTPException(404, "File not found")
    if not valid_signature(f"/files/{key}", expires, signature):
        raise HTTPException(403, "This link has expired")
    try:
        path = LocalStorage(settings.storage_path).path(key)
    except StorageError as error:
        raise HTTPException(404, "File not found") from error
    if not path.is_file():
        raise HTTPException(404, "File not found")
    return FileResponse(path)
