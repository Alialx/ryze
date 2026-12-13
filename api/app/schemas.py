import uuid
from datetime import datetime
from typing import Literal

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
    player_id: uuid.UUID | None
    created_at: datetime


class UploadInitIn(BaseModel):
    filename: str = Field(min_length=1, max_length=500)
    size_bytes: int = Field(gt=0, le=PART_SIZE * MAX_PARTS)
    # Browsers leave this empty for types they don't know, such as .md
    mime: str = Field(default="", max_length=200)
    # SHA-256 of the size, first 8 MB and last 8 MB, computed in the browser
    quick_hash: str = Field(pattern=r"^[0-9a-f]{64}$")
    # The player the file is about. Players' uploads are always tagged to themselves.
    player_id: uuid.UUID | None = None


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
    # False keeps the file without transcribing, reading or tagging it. Coaches only.
    process: bool = True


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


class MeRoleOut(BaseModel):
    role: Literal["coach", "player"]
    player: PlayerOut | None  # who they are, in the player role
    tour_done: bool


class MeOut(BaseModel):
    team_name: str
    roles: list[MeRoleOut]


class TourDoneIn(BaseModel):
    role: Literal["coach", "player"]


class SearchSourceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    kind: str
    filename: str


class SearchInsightOut(BaseModel):
    id: uuid.UUID
    source_id: uuid.UUID
    source_kind: str
    summary: str
    text: str
    vod_seconds: int | None


class SearchOut(BaseModel):
    players: list[PlayerOut]
    opponents: list[OpponentOut]
    sources: list[SearchSourceOut]
    insights: list[SearchInsightOut]


class AskIn(BaseModel):
    question: str = Field(min_length=1, max_length=1000)


class CitationOut(BaseModel):
    insight_id: uuid.UUID
    source_id: uuid.UUID
    source_kind: str
    label: str
    vod_seconds: int | None


class AskOut(BaseModel):
    answer: str
    citations: list[CitationOut]


class TranscriptOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    text: str
    segments: list[dict]


class InsightOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    source_id: uuid.UUID
    text: str
    summary: str | None
    player_ids: list[uuid.UUID]
    opponent_id: uuid.UUID | None
    phase: str | None
    topic: str | None
    vod_seconds: int | None
    author: str
    status: str
    visibility: str
    created_at: datetime


class SourceDetailOut(SourceOut):
    transcript: TranscriptOut | None = None
    insights: list[InsightOut] = []
