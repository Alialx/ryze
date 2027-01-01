import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models import DRAWING_CATEGORIES, ROLES
from app.services.champions import champion_names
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


class VodOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str | None
    filename: str
    description: str | None
    duration_seconds: float | None
    tags: list[str]
    created_at: datetime
    drawing_count: int
    thumbnail_url: str | None  # empty until the thumbnail has been made


# --- Whiteboards: positions and sizes are fractions of the frame, so they fit any screen ---

Fraction = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]
Point = tuple[Fraction, Fraction]


class ShapeBase(BaseModel):
    id: uuid.UUID  # made by the browser, so a repeated request adds the shape once
    # One of the quick colours, or any other from the picker
    color: str = Field(pattern=r"^(purple|blue|white|black|#[0-9a-f]{6})$")


class PenShape(ShapeBase):
    type: Literal["pen"]
    points: list[Point] = Field(min_length=2, max_length=400)


class ArrowShape(ShapeBase):
    model_config = ConfigDict(populate_by_name=True)

    type: Literal["arrow"]
    start: Point = Field(alias="from")
    end: Point = Field(alias="to")


class CircleShape(ShapeBase):
    type: Literal["circle"]
    x: Fraction
    y: Fraction
    r: float = Field(gt=0, le=1, allow_inf_nan=False)  # a fraction of the frame's width


class TextShape(ShapeBase):
    type: Literal["text"]
    x: Fraction
    y: Fraction
    text: str = Field(max_length=1000)  # room for a pasted paragraph

    @field_validator("text")
    @classmethod
    def clean_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Write something first")
        return value


class ShapeMoveIn(BaseModel):
    """Where a shape's anchor goes: a line's first point, a circle's centre, or a note's or picture's x and y."""

    x: Fraction
    y: Fraction


class ImagePlace(BaseModel):
    """Where a pasted picture goes on a board: its top left corner and size."""

    id: uuid.UUID
    x: Fraction
    y: Fraction
    w: float = Field(gt=0, le=1, allow_inf_nan=False)
    h: float = Field(gt=0, le=1, allow_inf_nan=False)


ShapeIn = Annotated[PenShape | ArrowShape | CircleShape | TextShape, Field(discriminator="type")]


def _clean_name(value: str | None) -> str | None:
    return " ".join(value.split()) or None if value is not None else None


class DrawingIn(BaseModel):
    seconds: int = Field(ge=0, le=24 * 3600)
    label: str | None = Field(default=None, max_length=120)
    shape: ShapeIn

    _label = field_validator("label")(_clean_name)


class DrawingLabelIn(BaseModel):
    name: str | None = Field(max_length=120)

    _name = field_validator("name")(_clean_name)


class DrawingDetailsIn(BaseModel):
    """Only the fields sent are changed. Null or blank text empties a field."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, max_length=120)  # shown in the panel as the title
    category: Literal[DRAWING_CATEGORIES] | None = None
    observation: str | None = Field(default=None, max_length=1000)
    takeaway: str | None = Field(default=None, max_length=1000)

    _name = field_validator("name")(_clean_name)

    @field_validator("observation", "takeaway")
    @classmethod
    def clean_details(cls, value: str | None) -> str | None:
        return value.replace("\r\n", "\n").strip() or None if value is not None else None


UNTITLED_BOARD = "Untitled board"


class BoardIn(BaseModel):
    name: str = Field(default=UNTITLED_BOARD, max_length=120)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        return _clean_name(value) or UNTITLED_BOARD


class CanvasPerson(BaseModel):
    user_id: uuid.UUID | None  # none for the template's drawings
    name: str


class CanvasSummaryOut(BaseModel):
    """A VOD drawing or a board, without its shapes. name is the label or the title."""

    id: uuid.UUID
    name: str | None
    version: int
    created_by: uuid.UUID | None
    created_by_name: str | None
    created_at: datetime
    people: list[CanvasPerson]  # everyone who drew on it
    vod_id: uuid.UUID | None
    seconds: int | None
    # Drawings only
    category: str | None = None
    observation: str | None = None
    takeaway: str | None = None


class CanvasOut(CanvasSummaryOut):
    shapes: list[dict]


class ShapeSavedOut(BaseModel):
    version: int
    shape: dict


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
    can_view_as: bool  # head coaches may look at the app as another role
    view_as: MemberRole | None  # set while they do; the rest is then that role's demo teammate


class MemberOut(BaseModel):
    user_id: uuid.UUID
    display_name: str
    avatar_url: str | None
    role: MemberRole
    is_demo: bool  # a demo teammate, for viewing as another role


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


class SearchDrawingOut(BaseModel):
    id: uuid.UUID
    vod_id: uuid.UUID
    seconds: int
    name: str


class SearchBoardOut(BaseModel):
    id: uuid.UUID
    name: str


class SearchOut(BaseModel):
    players: list[PlayerOut]
    opponents: list[OpponentOut]
    sources: list[SearchSourceOut]
    insights: list[SearchInsightOut]
    drawings: list[SearchDrawingOut]
    boards: list[SearchBoardOut]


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


class InsightCardOut(InsightOut):
    """An insight with the file it came from."""

    source_kind: str
    source_name: str


class InsightPatchIn(BaseModel):
    """Only the fields sent are changed. Approving sets status to approved; undoing that, suggested."""

    text: str | None = Field(default=None, min_length=1, max_length=2000)
    summary: str | None = Field(default=None, max_length=200)
    player_ids: list[uuid.UUID] | None = Field(default=None, max_length=20)
    opponent_id: uuid.UUID | None = None
    phase: Literal["draft", "early", "mid", "late"] | None = None
    topic: (
        Literal["laning", "vision", "objectives", "teamfight", "rotation", "draft", "communication", "mental"] | None
    ) = None
    status: Literal["suggested", "approved"] | None = None


class SourceEventOut(BaseModel):
    id: uuid.UUID
    title: str
    starts_at: datetime


class SourceDetailOut(SourceOut):
    transcript: TranscriptOut | None = None
    insights: list[InsightOut] = []
    event: SourceEventOut | None = None
    linked: list[SourceOut] = []  # other files from the same event that the caller may open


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
    """Only the fields sent are changed. Approving an AI suggestion sets status to scheduled; undoing that, suggested."""

    text: str | None = Field(default=None, min_length=1, max_length=500)
    player_id: uuid.UUID | None = None
    due_date: date | None = None
    status: TaskStatus | None = None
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
    patch_changes: PatchStatOut | None  # none until the first patch has been read


class PatchSummaryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    version: str
    published_at: datetime


class PatchListOut(BaseModel):
    checking: bool  # reading Riot's pages now, so new patches may appear shortly
    patches: list[PatchSummaryOut]


class PatchLineOut(BaseModel):
    label: str | None
    before: str | None  # none when the notes describe a change without an old value
    after: str
    is_new: bool
    effect: Literal[1, -1] | None  # helps or hurts the champion; none when the numbers don't say


class PatchGroupOut(BaseModel):
    """One ability, or an item's or champion's own numbers when name is empty."""

    name: str | None
    image: str | None
    lines: list[PatchLineOut]


PatchDirection = Literal["buff", "nerf", "adjusted"]


class PatchChangeOut(BaseModel):
    name: str
    image: str | None
    roles: list[Literal[ROLES]] = []  # where a champion is played, the main position first; empty for items
    direction: PatchDirection
    groups: list[PatchGroupOut]


class PatchNoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    kind: Literal["insight", "drawing"]
    id: uuid.UUID
    text: str
    source_id: uuid.UUID
    vod_seconds: int | None


class PatchImpactOut(BaseModel):
    champion: str
    image: str | None
    direction: PatchDirection
    opponent_id: uuid.UUID | None  # none when it's about the caller's own team
    opponent: str | None
    players: list[str]
    advice: str
    note_count: int
    notes: list[PatchNoteOut]


class PatchOut(PatchSummaryOut):
    url: str
    champions: list[PatchChangeOut]
    items: list[PatchChangeOut]
    skins: list[str]
    chromas: list[str]
    impact: list[PatchImpactOut]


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


# Drafting


def _known_champion(value: str) -> str:
    if value not in champion_names():
        raise ValueError("Unknown champion")
    return value


ChampionId = Annotated[str, AfterValidator(_known_champion)]
RoleName = Literal["top", "jungle", "mid", "bot", "support"]
StyleName = Literal["teamfight", "poke", "dive", "pick", "split_push", "protect"]


class ChampionOut(BaseModel):
    id: str
    name: str
    roles: list[str]


class ChampionListOut(BaseModel):
    version: str  # for picture addresses
    champions: list[ChampionOut]


class DraftPrep(BaseModel):
    pools: dict[uuid.UUID, Annotated[list[ChampionId], Field(max_length=40)]] = Field(default={}, max_length=20)
    priority: list[ChampionId] = Field(default=[], max_length=40)
    bans: list[ChampionId] = Field(default=[], max_length=40)


class DraftPlan(BaseModel):
    ours: dict[RoleName, ChampionId] = {}
    theirs: dict[RoleName, ChampionId] = {}
    style: StyleName | None = None
    win_condition: str = Field(default="", max_length=2000)
    notes: str = Field(default="", max_length=2000)


class DraftIn(BaseModel):
    opponent_id: uuid.UUID | None = None
    after: uuid.UUID | None = None  # the draft whose series gets its next game


class DraftPatchIn(BaseModel):
    """Only the fields sent are changed."""

    version: int
    opponent_id: uuid.UUID | None = None
    patch: str | None = Field(default=None, max_length=20)
    fearless: bool = True
    our_side: Literal["blue", "red"] = "blue"
    we_pick_first: bool = True
    prep: DraftPrep | None = None
    turns: list[ChampionId | None] | None = Field(default=None, max_length=20)
    plan: DraftPlan | None = None
    result: Literal["win", "loss"] | None = None

    @model_validator(mode="after")
    def check(self) -> "DraftPatchIn":
        for name in ("prep", "turns", "plan"):
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} can't be empty")
        used = [champion for champion in self.turns or [] if champion]
        if len(used) != len(set(used)):
            raise ValueError("A champion can be used once in a draft")
        return self


class DraftSummaryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    series_id: uuid.UUID
    game: int
    opponent_id: uuid.UUID | None
    patch: str | None
    fearless: bool
    our_side: str
    we_pick_first: bool
    turns: list[str | None]
    result: str | None
    created_by_name: str | None
    created_at: datetime


class DraftOut(DraftSummaryOut):
    prep: DraftPrep
    plan: DraftPlan
    version: int
    locked: list[str]  # Fearless: picked earlier in the series


class ChampionFacts(BaseModel):
    picked: int  # by this opponent, in finished saved drafts
    banned: int
    notes: int  # approved notes that say this opponent uses the champion
    our_notes: int  # approved notes on this opponent that say we do
    patch: str | None  # buff, nerf or adjusted in the newest patch


class DraftContextOut(BaseModel):
    drafts: int
    patch: str | None
    champions: dict[str, ChampionFacts]


class TeamCompIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=80)
    positions: dict[RoleName, ChampionId] = {}
    style: StyleName | None = None
    notes: str = Field(default="", max_length=2000)

    @field_validator("positions")
    @classmethod
    def one_position_each(cls, value: dict) -> dict:
        if len(set(value.values())) != len(value):
            raise ValueError("A champion can take one position")
        return value


class TeamCompOut(TeamCompIn):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    created_by_name: str | None
    created_at: datetime
