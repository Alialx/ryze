import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.services.storage import MAX_PARTS, PART_SIZE


class PlayerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    ign: str
    role: str


class OpponentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    region: str | None


class SourceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    kind: str
    filename: str
    mime: str | None
    size_bytes: int | None
    status: str
    stage: str | None
    error: str | None
    duration_seconds: int | None
    created_at: datetime


class UploadInitIn(BaseModel):
    filename: str = Field(min_length=1, max_length=500)
    size_bytes: int = Field(gt=0, le=PART_SIZE * MAX_PARTS)
    # Browsers leave this empty for types they don't know, such as .md
    mime: str = Field(default="", max_length=200)
    # SHA-256 of the size, first 8 MB and last 8 MB, computed in the browser
    quick_hash: str = Field(pattern=r"^[0-9a-f]{64}$")


class UploadPartOut(BaseModel):
    part_number: int
    url: str


class UploadInitOut(BaseModel):
    """For a duplicate, source is the existing one and there is nothing to upload."""

    duplicate: bool
    source: SourceOut
    upload_id: str | None = None
    part_size: int | None = None
    parts: list[UploadPartOut] = []


class UploadedPartIn(BaseModel):
    part_number: int
    etag: str = Field(min_length=1, max_length=200)


class UploadCompleteIn(BaseModel):
    source_id: uuid.UUID
    parts: list[UploadedPartIn] = Field(min_length=1, max_length=MAX_PARTS)


class UploadAbortIn(BaseModel):
    source_id: uuid.UUID


class PlaybackOut(BaseModel):
    url: str
    expires_in: int  # seconds


class StorageUsageOut(BaseModel):
    backend: str
    used_bytes: int
    limit_bytes: int
    warning: bool
