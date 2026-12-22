import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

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
    title: str | None
    description: str | None
    tags: list[str]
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
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    tags: list[Annotated[str, Field(min_length=1, max_length=50)]] = Field(default_factory=list, max_length=20)
    size_bytes: int = Field(gt=0, le=PART_SIZE * MAX_PARTS)
    # Browsers leave this empty for types they don't know, such as .md
    mime: str = Field(default="", max_length=200)
    # SHA-256 of the size, first 8 MB and last 8 MB, computed in the browser
    quick_hash: str = Field(pattern=r"^[0-9a-f]{64}$")
    # The player the file is about. Players' uploads are always tagged to themselves.
    player_id: uuid.UUID | None = None

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        title = value.strip()
        if not title:
            raise ValueError("Title is required")
        return title

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return value.strip() or None if value is not None else None

    @field_validator("tags")
    @classmethod
    def clean_tags(cls, values: list[str]) -> list[str]:
        return list(dict.fromkeys(value.strip() for value in values if value.strip()))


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
    # False keeps the file without transcribing, reading or tagging it.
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


MemberRole = Literal["head_coach", "coach", "analyst", "player"]


class TeamOut(BaseModel):
    id: uuid.UUID
    name: str
    logo_url: str | None  # a signed URL, or empty for the initials fallback


class MeOut(BaseModel):
    user_id: uuid.UUID
    team: TeamOut
    role: MemberRole
    display_name: str
    avatar_url: str | None
    player: PlayerOut | None  # players' roster entry
    tour_done: bool


class MemberOut(BaseModel):
    user_id: uuid.UUID
    display_name: str
    avatar_url: str | None
    role: MemberRole


class MemberRoleIn(BaseModel):
    role: MemberRole


class InviteOut(BaseModel):
    role: Literal["coach", "analyst", "player"]
    url: str
    expires_at: datetime


class InvitePlayerOut(BaseModel):
    id: uuid.UUID
    ign: str
    role: str
    taken: bool  # already linked to a member


class InvitePreviewOut(BaseModel):
    team_name: str
    logo_url: str | None
    role: Literal["coach", "analyst", "player"]
    players: list[InvitePlayerOut] | None  # player links only
    already_member: bool  # the caller is signed in and already in this team


class SearchSourceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    kind: str
    filename: str
    title: str | None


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


# Home: events, tasks and stats

EventType = Literal["scrim", "match", "review", "one_on_one", "weekly_sync"]
TaskStatus = Literal["suggested", "scheduled", "in_progress", "completed", "dismissed"]
TaskPriority = Literal["high", "medium", "low"]
TaskKind = Literal["message", "call", "meeting", "review", "note"]


class EventOut(BaseModel):
    id: uuid.UUID
    type: str
    title: str
    starts_at: datetime
    ends_at: datetime
    meeting_url: str | None
    opponent: OpponentOut | None
    participants: list[PlayerOut]


class CalendarOut(BaseModel):
    # False until the team has any events; Google Calendar sync comes later
    connected: bool
    up_next: EventOut | None
    events: list[EventOut]


class EventIn(BaseModel):
    type: EventType
    title: str = Field(min_length=1, max_length=200)
    starts_at: datetime
    ends_at: datetime
    opponent_id: uuid.UUID | None = None
    meeting_url: str | None = Field(default=None, max_length=2000, pattern=r"^https?://")
    participant_player_ids: list[uuid.UUID] = Field(default=[], max_length=20)


class BriefInsightOut(BaseModel):
    id: uuid.UUID
    source_id: uuid.UUID
    source_kind: str
    summary: str
    text: str
    vod_seconds: int | None


class EventBriefOut(BaseModel):
    event: EventOut
    # What the brief is built from, such as "Notes about Team Alpha"
    about: str
    insights: list[BriefInsightOut]


class TaskRelatedOut(BaseModel):
    kind: Literal["event", "opponent", "vod", "file"]
    id: uuid.UUID
    label: str
    # Where it links: opponents and VODs have pages; an event links to its opponent, if any
    opponent_id: uuid.UUID | None = None


class TaskOut(BaseModel):
    id: uuid.UUID
    text: str
    kind: str
    source: str
    status: str
    overdue: bool
    priority: str
    due_date: date | None
    player: PlayerOut | None
    related: TaskRelatedOut | None
    insight_id: uuid.UUID | None
    created_at: datetime


class TaskListOut(BaseModel):
    items: list[TaskOut]
    total: int


class TaskIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    player_id: uuid.UUID | None = None
    due_date: date | None = None
    priority: TaskPriority = "medium"
    kind: TaskKind = "note"
    event_id: uuid.UUID | None = None
    opponent_id: uuid.UUID | None = None
    source_id: uuid.UUID | None = None


class TaskPatchIn(BaseModel):
    """Only the fields sent are changed. Approving an AI suggestion sets status to scheduled."""

    text: str | None = Field(default=None, min_length=1, max_length=500)
    player_id: uuid.UUID | None = None
    due_date: date | None = None
    status: Literal["scheduled", "in_progress", "completed", "dismissed"] | None = None
    priority: TaskPriority | None = None
    kind: TaskKind | None = None


class StatOut(BaseModel):
    value: float
    previous: float  # the same number a week (or a patch) ago, for the change badge


class PatchStatOut(StatOut):
    label: str


class SnapshotOut(BaseModel):
    vod_hours: StatOut
    insights_this_week: StatOut
    patch_changes: PatchStatOut


class HighlightsOut(BaseModel):
    title: str
    date: date
    source_id: uuid.UUID  # the debrief; "View full recap" opens its insights
    takeaways: list[str]


class HomeCountsOut(BaseModel):
    due_today: int
    open_action_items: int
    to_review: int


class HomeStatsOut(BaseModel):
    counts: HomeCountsOut
    snapshot: SnapshotOut | None  # coaches
    for_you: list[BriefInsightOut] | None  # players: new insights and clips tagged to them
    highlights: HighlightsOut | None
    latest_vod_id: uuid.UUID | None
