"""Permission-aware retrieval for Ask Ryze."""

import hashlib
import re
import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import Select, and_, any_, case, false, func, or_, select
from sqlalchemy.orm import Session

from app.auth import Member
from app.models import ActionItem, Board, Event, Insight, Opponent, Player, Source, Transcript, VodDrawing
from app.permissions import can, visible_action_items, visible_insights
from app.services.ask_chat import Scope
from app.services.drawing import BOARD_TEXTS, DRAWING_TEXTS, category_name, drawing_name, notes_on

FolderSlug = Literal["scrims", "matches", "opponents", "players", "draft", "patch-notes", "vods"]
RecordType = Literal["insight", "action_item", "source"]
TaskStatusFilter = Literal["suggested", "scheduled", "in_progress", "completed"]
DueScope = Literal["overdue", "today", "this_week", "upcoming"]
KindHint = Literal["debrief", "scrim", "match", "vod"]
ALL_RECORD_TYPES: tuple[RecordType, ...] = ("insight", "action_item", "source")
# Candidates fetched per record type; the best MAX_EVIDENCE by relevance are returned.
MAX_RESULTS_PER_TYPE = 12
MAX_EVIDENCE = 10
MAX_EVIDENCE_CHARS = 2000

# Words that name a lane role. "mid", "top" and "bot" alone are left out: they also mean
# game phases or "top priority", so only these unambiguous forms pick a player by role.
ROLE_WORDS: dict[str, str] = {
    "toplaner": "top", "top laner": "top",
    "jungler": "jungle", "jg": "jungle",
    "midlaner": "mid", "mid laner": "mid",
    "adc": "bot", "marksman": "bot", "botlaner": "bot", "bot laner": "bot",
    "support": "support", "supp": "support",
}
# Breaks ties in the ranking. Insights and drawings with something written about them take turns;
# boards, and drawings with only a name, category or notes on them, come after the tasks.
KIND_ORDER = {"insight": 0, "drawing": 0, "action_item": 1, "sketch": 2, "board": 3, "transcript": 4, "source": 5}


class AskFilters(BaseModel):
    """The only query controls the language model may produce."""

    model_config = ConfigDict(extra="forbid")

    keywords: list[str] = Field(default_factory=list, max_length=8)
    folder: FolderSlug | None = None
    file_name: str | None = Field(default=None, max_length=200)
    record_types: list[RecordType] = Field(default_factory=lambda: list(ALL_RECORD_TYPES), min_length=1, max_length=3)
    task_status: TaskStatusFilter | None = None
    due_scope: DueScope | None = None
    player_name: str | None = Field(default=None, max_length=100)
    # The tidied question, used only to recognise player and opponent names in it.
    text: str | None = Field(default=None, max_length=1000)
    # "last", "latest" or "most recent": use the newest file of kind_hint as the scope.
    latest: bool = False
    kind_hint: KindHint | None = None

    @field_validator("keywords")
    @classmethod
    def clean_keywords(cls, keywords: list[str]) -> list[str]:
        return list(dict.fromkeys(keyword.strip()[:64] for keyword in keywords if keyword.strip()))

    @field_validator("file_name", "player_name")
    @classmethod
    def clean_optional_text(cls, value: str | None) -> str | None:
        return value.strip() or None if value is not None else None

    @model_validator(mode="after")
    def allow_one_library_scope(self) -> "AskFilters":
        if self.folder and self.file_name:
            raise ValueError("Choose one folder or one file, not both")
        return self


@dataclass(frozen=True)
class Evidence:
    """A retrieved record and the server-owned citation fields for it."""

    citation_id: str
    kind: Literal["source", "action_item"]
    label: str
    text: str
    insight_id: uuid.UUID | None = None
    action_item_id: uuid.UUID | None = None
    source_id: uuid.UUID | None = None
    source_kind: str | None = None
    vod_seconds: int | None = None
    # How well the record matches the question's keywords; 0 when it matched only by scope.
    score: int = 0

    def prompt_item(self) -> dict[str, str]:
        return {
            "citation_id": self.citation_id,
            "kind": self.kind,
            "label": self.label,
            "text": self.text[:MAX_EVIDENCE_CHARS],
        }


def _contains(value: str) -> str:
    escaped = value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def _source_scope(statement: Select, member: Member) -> Select:
    statement = statement.where(Source.team_id == member.team_id)
    if not can(member, "view_staff_insights"):
        if member.player_id is None:
            return statement.where(false())
        statement = statement.where(Source.player_id == member.player_id)
    return statement


def _watchable_vods(statement: Select, member: Member) -> Select:
    """Every VOD of the team: players watch them all, though only their own files' details and
    transcripts are searched for them (_source_scope)."""
    return statement.where(Source.team_id == member.team_id, Source.kind == "vod")


def _source_folder_clause(folder: FolderSlug, team_id: uuid.UUID):
    insight_source = select(Insight.source_id).where(Insight.team_id == team_id)
    task_source = select(ActionItem.source_id).where(ActionItem.team_id == team_id)
    if folder in ("scrims", "matches"):
        event_type = "scrim" if folder == "scrims" else "match"
        return Source.event_id.in_(select(Event.id).where(Event.team_id == team_id, Event.type == event_type))
    if folder == "opponents":
        return or_(
            Source.event_id.in_(
                select(Event.id).where(Event.team_id == team_id, Event.opponent_id.is_not(None))
            ),
            Source.id.in_(insight_source.where(Insight.opponent_id.is_not(None))),
            Source.id.in_(task_source.where(ActionItem.opponent_id.is_not(None))),
        )
    if folder == "players":
        return or_(
            Source.player_id.is_not(None),
            Source.id.in_(insight_source.where(func.cardinality(Insight.player_ids) > 0)),
            Source.id.in_(task_source.where(ActionItem.player_id.is_not(None))),
        )
    if folder == "draft":
        return Source.id.in_(
            insight_source.where(or_(Insight.phase == "draft", Insight.topic == "draft"))
        )
    if folder == "patch-notes":
        patch = _contains("patch")
        return or_(
            func.array_to_string(Source.tags, " ").ilike(patch, escape="\\"),
            Source.filename.ilike(patch, escape="\\"),
            Source.title.ilike(patch, escape="\\"),
        )
    return Source.kind == "vod"


def _insight_folder_clause(folder: FolderSlug, team_id: uuid.UUID):
    if folder == "opponents":
        return Insight.opponent_id.is_not(None)
    if folder == "players":
        return func.cardinality(Insight.player_ids) > 0
    if folder == "draft":
        return or_(Insight.phase == "draft", Insight.topic == "draft")
    return _source_folder_clause(folder, team_id)


def _task_folder_clause(folder: FolderSlug, team_id: uuid.UUID):
    source_clause = _source_folder_clause(folder, team_id)
    if folder in ("scrims", "matches"):
        event_type = "scrim" if folder == "scrims" else "match"
        return or_(
            ActionItem.event_id.in_(select(Event.id).where(Event.team_id == team_id, Event.type == event_type)),
            ActionItem.source_id.in_(select(Source.id).where(Source.team_id == team_id, source_clause)),
        )
    if folder == "opponents":
        return or_(
            ActionItem.opponent_id.is_not(None),
            ActionItem.event_id.in_(
                select(Event.id).where(Event.team_id == team_id, Event.opponent_id.is_not(None))
            ),
            ActionItem.source_id.in_(select(Source.id).where(Source.team_id == team_id, source_clause)),
        )
    if folder == "players":
        return or_(
            ActionItem.player_id.is_not(None),
            ActionItem.source_id.in_(select(Source.id).where(Source.team_id == team_id, source_clause)),
        )
    if folder == "draft":
        return or_(
            ActionItem.insight_id.in_(
                select(Insight.id).where(
                    Insight.team_id == team_id, or_(Insight.phase == "draft", Insight.topic == "draft")
                )
            ),
            ActionItem.source_id.in_(select(Source.id).where(Source.team_id == team_id, source_clause)),
        )
    return ActionItem.source_id.in_(select(Source.id).where(Source.team_id == team_id, source_clause))


def _matching_terms(columns: Sequence, keywords: list[str]):
    if not keywords:
        return None
    return or_(
        *(column.ilike(_contains(keyword), escape="\\") for keyword in keywords for column in columns)
    )


def _resolve_file(db: Session, member: Member, file_name: str) -> Source | None:
    return db.scalar(
        _source_scope(select(Source), member)
        .where(
            or_(
                func.lower(Source.filename) == file_name.lower(),
                func.lower(Source.title) == file_name.lower(),
            )
        )
        .order_by(Source.created_at.desc())
        .limit(1)
    )


def _excerpt(text: str, keywords: list[str], limit: int = 1200) -> str:
    if len(text) <= limit:
        return text
    lower = text.lower()
    position = next((lower.find(keyword.lower()) for keyword in keywords if lower.find(keyword.lower()) >= 0), 0)
    start = max(0, position - limit // 3)
    end = min(len(text), start + limit)
    prefix = "…" if start else ""
    suffix = "…" if end < len(text) else ""
    return f"{prefix}{text[start:end]}{suffix}"


def _due_clause(filters: AskFilters, today: date):
    if filters.due_scope == "overdue":
        return ActionItem.due_date < today, ActionItem.status.in_(("scheduled", "in_progress"))
    if filters.due_scope == "today":
        return (ActionItem.due_date == today,)
    if filters.due_scope == "this_week":
        return (ActionItem.due_date.between(today, today + timedelta(days=6)),)
    if filters.due_scope == "upcoming":
        return ActionItem.due_date >= today, ActionItem.status.in_(("scheduled", "in_progress"))
    return ()


@dataclass(frozen=True)
class Resolved:
    """Names and files the question pointed at, found in the team's own records."""

    player_id: uuid.UUID | None = None
    player_name: str | None = None
    opponent_id: uuid.UUID | None = None
    opponent_name: str | None = None
    file_id: uuid.UUID | None = None
    file_label: str | None = None
    # Question words used up by those names, so they don't also count as keywords
    used_words: frozenset[str] = field(default_factory=frozenset)


@dataclass(frozen=True)
class RetrievalResult:
    evidence: list[Evidence]
    resolved: Resolved
    # Whether the evidence really answers to the question: a name or file it pointed at, or
    # at least one keyword match. The web server only calls the AI model when this is true.
    strong: bool
    # A hash of the returned records, so a cached answer is reused only for the same evidence
    fingerprint: str


def _contains_phrase(text: str, phrase: str) -> bool:
    return re.search(rf"(?<![a-z0-9]){re.escape(phrase)}(?![a-z0-9])", text) is not None


def _words(phrase: str) -> set[str]:
    return set(re.findall(r"[a-z0-9][a-z0-9'-]*", phrase.lower()))


def resolve_names(db: Session, member: Member, filters: AskFilters) -> Resolved:
    """Find the player and opponent the question names, by in-game name, role word or team name."""
    text = (filters.text or " ".join(filters.keywords)).lower()
    if filters.player_name:
        text = f"{text} {filters.player_name.lower()}"
    if not text.strip():
        return Resolved()

    used: set[str] = set()
    player = None
    players = db.execute(select(Player.id, Player.ign, Player.role).where(Player.team_id == member.team_id)).all()
    by_name = [row for row in players if _contains_phrase(text, row.ign.lower())]
    if by_name:
        player = max(by_name, key=lambda row: len(row.ign))
        used |= _words(player.ign)
    else:
        for word, role in ROLE_WORDS.items():
            if _contains_phrase(text, word):
                player = next((row for row in players if row.role == role), None)
                if player:
                    used |= _words(word)
                    break

    opponent = None
    for row in db.execute(select(Opponent.id, Opponent.name).where(Opponent.team_id == member.team_id)).all():
        name = row.name.lower()
        short = name.removeprefix("team ").strip()
        # "Team Alpha" or just "Alpha"; a one-letter short name is too easy to hit by accident
        if _contains_phrase(text, name) or (len(short) > 2 and _contains_phrase(text, short)):
            if opponent is None or len(row.name) > len(opponent.name):
                opponent = row
    if opponent:
        used |= _words(opponent.name)

    return Resolved(
        player_id=player.id if player else None,
        player_name=player.ign if player else None,
        opponent_id=opponent.id if opponent else None,
        opponent_name=opponent.name if opponent else None,
        used_words=frozenset(used),
    )


def _latest_file(db: Session, member: Member, filters: AskFilters, resolved: Resolved) -> Source | None:
    """The newest file matching "last debrief", "latest scrim" and the like."""
    if not filters.latest or not filters.kind_hint:
        return None
    statement = _source_scope(select(Source), member).where(Source.status.in_(("ready", "stored")))
    opponent_events = (
        select(Event.id).where(Event.team_id == member.team_id, Event.opponent_id == resolved.opponent_id)
        if resolved.opponent_id
        else None
    )
    if filters.kind_hint == "debrief":
        debrief = _contains("debrief")
        named = statement.where(
            or_(
                Source.filename.ilike(debrief, escape="\\"),
                Source.title.ilike(debrief, escape="\\"),
                Source.description.ilike(debrief, escape="\\"),
                func.array_to_string(Source.tags, " ").ilike(debrief, escape="\\"),
            )
        )
        if opponent_events is not None:
            named = named.where(Source.event_id.in_(opponent_events))
        found = db.scalar(named.order_by(Source.created_at.desc()).limit(1))
        if found:
            return found
        # No file is called a debrief: the newest recording is the closest match.
        statement = statement.where(Source.kind == "audio")
    elif filters.kind_hint in ("scrim", "match"):
        events = select(Event.id).where(Event.team_id == member.team_id, Event.type == filters.kind_hint)
        statement = statement.where(Source.event_id.in_(events))
    else:
        statement = _watchable_vods(select(Source), member).where(Source.status.in_(("ready", "stored")))
    if opponent_events is not None:
        statement = statement.where(Source.event_id.in_(opponent_events))
    return db.scalar(statement.order_by(Source.created_at.desc()).limit(1))


def _score(text: str, keywords: list[str]) -> int:
    lower = text.lower()
    return sum(1 for keyword in keywords if keyword.lower() in lower)


def _drawing_folder_clause(folder: FolderSlug, team_id: uuid.UUID):
    if folder == "draft":
        return VodDrawing.category == "draft_execution"
    if folder == "opponents":
        return Source.event_id.in_(select(Event.id).where(Event.team_id == team_id, Event.opponent_id.is_not(None)))
    if folder in ("scrims", "matches", "vods"):
        return _source_folder_clause(folder, team_id)
    return false()  # drawings aren't tagged to players or patch notes


def _notes(canvas: VodDrawing | Board, keywords: list[str]) -> str:
    """The words written on it, the notes that match the question first."""
    return "; ".join(sorted(notes_on(canvas), key=lambda note: -_score(note, keywords)))


def _drawing_evidence(drawing: VodDrawing, vod_name: str, keywords: list[str]) -> Evidence:
    category = category_name(drawing)
    notes = _notes(drawing, keywords)
    # Long fields are cut one by one, so a long observation never pushes out the takeaway.
    written = [
        f"{name}: {_excerpt(value, keywords, limit)}"
        for name, value, limit in (
            ("Drawing", drawing.label, 200),
            ("Observation", drawing.observation, 700),
            ("Coaching takeaway", drawing.takeaway, 700),
            ("Category", category, 100),
            ("Notes on the drawing", notes[:200], 200),
        )
        if value
    ]
    everything = " ".join(filter(None, (drawing.label, category, drawing.observation, drawing.takeaway, notes)))
    return Evidence(
        # The web app opens the drawing by the id in here: see drawingId in web/lib/ask-citations.ts
        citation_id=f"drawing:{drawing.id}",
        kind="source",
        label=drawing_name(drawing),
        text="\n".join([*written, f"VOD: {vod_name[:80]}"]),
        source_id=drawing.source_id,
        source_kind="vod",
        vod_seconds=drawing.seconds,
        score=_score(everything, keywords),
    )


def _drawings(
    db: Session,
    member: Member,
    folder: FolderSlug | None,
    file_id: uuid.UUID | None,
    resolved: Resolved,
    keywords: list[str],
    require_keywords: bool,
) -> list[tuple[str, Evidence]]:
    """Drawings on VOD frames that have words to search. Like the VOD page, open to every role."""
    statement = (
        select(VodDrawing, func.coalesce(Source.title, Source.filename))
        .join(Source, and_(Source.id == VodDrawing.source_id, Source.team_id == member.team_id))
        .where(
            VodDrawing.team_id == member.team_id,
            or_(*(text.is_not(None) for text in DRAWING_TEXTS)),
        )
    )
    if file_id:
        statement = statement.where(VodDrawing.source_id == file_id)
    else:
        if folder:
            statement = statement.where(_drawing_folder_clause(folder, member.team_id))
        if resolved.player_id:
            statement = statement.where(_matching_terms(DRAWING_TEXTS, [resolved.player_name]))
        if resolved.opponent_id:
            # TODO: also use the drawing's scouting link once it has one
            played = select(Event.id).where(
                Event.team_id == member.team_id, Event.opponent_id == resolved.opponent_id
            )
            statement = statement.where(
                or_(Source.event_id.in_(played), _matching_terms(DRAWING_TEXTS, [resolved.opponent_name]))
            )
    if require_keywords:
        statement = statement.where(_matching_terms([*DRAWING_TEXTS, Source.filename, Source.title], keywords))
    described = or_(VodDrawing.observation.is_not(None), VodDrawing.takeaway.is_not(None))
    rows = db.execute(
        statement.order_by(case((described, 0), else_=1), VodDrawing.created_at.desc()).limit(MAX_RESULTS_PER_TYPE)
    ).all()
    return [
        (
            "drawing" if drawing.observation or drawing.takeaway else "sketch",
            _drawing_evidence(drawing, vod_name, keywords),
        )
        for drawing, vod_name in rows
    ]


def _boards(
    db: Session, member: Member, folder: FolderSlug | None, resolved: Resolved, keywords: list[str], require_keywords: bool
) -> list[tuple[str, Evidence]]:
    """Blank boards with a name or notes, open to every role. They belong to no file, player or
    opponent, so a question about one of those finds only the boards that name them."""
    if folder not in (None, "draft"):
        return []
    statement = select(Board).where(
        Board.team_id == member.team_id, or_(*(text.is_not(None) for text in BOARD_TEXTS))
    )
    for name in ("draft" if folder else None, resolved.player_name, resolved.opponent_name):
        if name:
            statement = statement.where(_matching_terms(BOARD_TEXTS, [name]))
    if require_keywords:
        statement = statement.where(_matching_terms(BOARD_TEXTS, keywords))
    boards = db.scalars(statement.order_by(Board.created_at.desc()).limit(MAX_RESULTS_PER_TYPE)).all()
    found = []
    for board in boards:
        notes = _notes(board, keywords)
        text = f"Board: {board.title}" + (f"\nNotes on the board: {notes[:1500]}" if notes else "")
        found.append(
            (
                "board",
                Evidence(
                    citation_id=f"board:{board.id}",
                    kind="source",
                    label=board.title,
                    text=text,
                    source_kind="board",
                    score=_score(f"{board.title} {notes}", keywords),
                ),
            )
        )
    return found


def _fingerprint(evidence: list[Evidence]) -> str:
    digest = hashlib.sha256()
    for item in evidence:
        digest.update(item.citation_id.encode())
        digest.update(b"\x00")
        digest.update(item.text.encode())
        digest.update(b"\x01")
    return digest.hexdigest()


def _carry_on(db: Session, member: Member, carry: Scope, resolved: Resolved) -> tuple[Source | None, Resolved]:
    """The chat's earlier file, or else its player and opponent, checked again against what
    the member may see now: saved ids are only hints, never trusted on their own."""
    if carry.file_id:
        source = db.scalar(_source_scope(select(Source), member).where(Source.id == carry.file_id)) or db.scalar(
            _watchable_vods(select(Source), member).where(Source.id == carry.file_id)
        )
        if source is not None:
            return source, resolved
    player = (
        db.execute(select(Player.id, Player.ign).where(Player.id == carry.player_id, Player.team_id == member.team_id)).first()
        if carry.player_id
        else None
    )
    opponent = (
        db.execute(
            select(Opponent.id, Opponent.name).where(Opponent.id == carry.opponent_id, Opponent.team_id == member.team_id)
        ).first()
        if carry.opponent_id
        else None
    )
    return None, replace(
        resolved,
        player_id=player.id if player else None,
        player_name=player.ign if player else None,
        opponent_id=opponent.id if opponent else None,
        opponent_name=opponent.name if opponent else None,
    )


def retrieve(db: Session, member: Member, filters: AskFilters) -> list[Evidence]:
    """Return bounded, role-visible evidence from sources, insights, drawings, boards and action items."""
    return search(db, member, filters).evidence


def search(db: Session, member: Member, filters: AskFilters, carry: Scope | None = None) -> RetrievalResult:
    """Find role-visible evidence for a question, ranked by relevance, at most MAX_EVIDENCE records.

    Scope, most specific first: a named file, the latest file of a kind ("last debrief"),
    a Library folder, then a named player or opponent. Keywords narrow the search when
    nothing else does, and rank the records in every case. A follow-up in a chat that names
    none of these carries on with the file, player and opponent of the chat (carry).
    """
    resolved = resolve_names(db, member, filters)
    selected_file = _resolve_file(db, member, filters.file_name) if filters.file_name else None
    if filters.file_name and selected_file is None:
        return RetrievalResult([], resolved, False, _fingerprint([]))
    if selected_file is None:
        selected_file = _latest_file(db, member, filters, resolved)
    if (
        carry is not None
        and selected_file is None
        and filters.folder is None
        and resolved.player_id is None
        and resolved.opponent_id is None
    ):
        selected_file, resolved = _carry_on(db, member, carry, resolved)
    if selected_file is not None:
        resolved = replace(resolved, file_id=selected_file.id, file_label=selected_file.title or selected_file.filename)

    file_id = selected_file.id if selected_file else None
    keywords = [keyword for keyword in filters.keywords if keyword.lower() not in resolved.used_words]
    direct_file_scope = file_id is not None
    player_id = None if direct_file_scope else resolved.player_id
    opponent_id = None if direct_file_scope else resolved.opponent_id
    # With a name to go on, keywords only rank the records; without one they must match.
    require_keywords = bool(keywords) and not direct_file_scope and player_id is None and opponent_id is None
    candidates: list[tuple[str, Evidence]] = []

    if "insight" in filters.record_types:
        statement = visible_insights(select(Insight, Source.kind, Source.filename), member).join(
            Source, Source.id == Insight.source_id
        )
        if file_id:
            statement = statement.where(Source.id == file_id)
        elif filters.folder:
            statement = statement.where(_source_folder_clause(filters.folder, member.team_id))
            if filters.folder in ("opponents", "players", "draft"):
                statement = statement.where(_insight_folder_clause(filters.folder, member.team_id))
        if player_id:
            statement = statement.where(player_id == any_(Insight.player_ids))
        if opponent_id:
            statement = statement.where(Insight.opponent_id == opponent_id)
        if require_keywords:
            statement = statement.where(
                _matching_terms([Insight.text, Insight.summary, Source.filename, Source.title], keywords)
            )
        rows = db.execute(
            statement.order_by(
                case((Insight.status == "approved", 0), else_=1), Insight.created_at.desc()
            ).limit(MAX_RESULTS_PER_TYPE)
        ).all()
        for insight, source_kind, _filename in rows:
            label = insight.summary or insight.text[:100]
            candidates.append(
                (
                    "insight",
                    Evidence(
                        citation_id=f"insight:{insight.id}",
                        kind="source",
                        label=label,
                        text=insight.text,
                        insight_id=insight.id,
                        source_id=insight.source_id,
                        source_kind=source_kind,
                        vod_seconds=insight.vod_seconds,
                        score=_score(f"{label} {insight.text}", keywords),
                    ),
                )
            )

        # Drawings are the team's notes too, so they are searched whenever insights are.
        candidates += _drawings(db, member, filters.folder, file_id, resolved, keywords, require_keywords)
        if file_id is None:
            candidates += _boards(db, member, filters.folder, resolved, keywords, require_keywords)

    if "action_item" in filters.record_types:
        statement = visible_action_items(
            select(ActionItem, Player.ign, Event.title, Opponent.name)
            .outerjoin(Player, (Player.id == ActionItem.player_id) & (Player.team_id == member.team_id))
            .outerjoin(Event, (Event.id == ActionItem.event_id) & (Event.team_id == member.team_id))
            .outerjoin(Opponent, (Opponent.id == ActionItem.opponent_id) & (Opponent.team_id == member.team_id)),
            member,
        ).where(ActionItem.status != "dismissed")
        if not can(member, "view_all_tasks"):
            statement = statement.where(ActionItem.status != "suggested")
        if filters.task_status:
            statement = statement.where(ActionItem.status == filters.task_status)
        if player_id:
            statement = statement.where(ActionItem.player_id == player_id)
        if opponent_id:
            statement = statement.where(or_(ActionItem.opponent_id == opponent_id, Event.opponent_id == opponent_id))
        if file_id:
            source_insights = select(Insight.id).where(Insight.source_id == file_id)
            statement = statement.where(
                or_(ActionItem.source_id == file_id, ActionItem.insight_id.in_(source_insights))
            )
        elif filters.folder:
            statement = statement.where(_task_folder_clause(filters.folder, member.team_id))
        if require_keywords:
            statement = statement.where(
                _matching_terms([ActionItem.text, Player.ign, Event.title, Opponent.name], keywords)
            )
        for condition in _due_clause(filters, datetime.now(UTC).date()):
            statement = statement.where(condition)
        task_rows = db.execute(
            statement.order_by(ActionItem.due_date.asc().nulls_last(), ActionItem.created_at.desc())
            .limit(MAX_RESULTS_PER_TYPE)
        ).all()
        source_ids = {item.source_id for item, *_ in task_rows if item.source_id is not None}
        insight_ids = {item.insight_id for item, *_ in task_rows if item.insight_id is not None}
        linked_insight_sources = (
            {
                row.id: row.source_id
                for row in db.scalars(
                    select(Insight).where(Insight.team_id == member.team_id, Insight.id.in_(insight_ids))
                )
            }
            if insight_ids
            else {}
        )
        source_ids.update(linked_insight_sources.values())
        visible_source_rows = db.scalars(
            _source_scope(select(Source), member).where(Source.id.in_(source_ids))
        ).all() if source_ids else []
        visible_sources = {source.id: source for source in visible_source_rows}
        for item, player_name, event_title, opponent_name in task_rows:
            related_source_id = item.source_id or linked_insight_sources.get(item.insight_id)
            source = visible_sources.get(related_source_id)
            details = [item.text, f"Status: {item.status}", f"Priority: {item.priority}"]
            if item.due_date:
                details.append(f"Due date: {item.due_date.isoformat()}")
            if player_name:
                details.append(f"Player: {player_name}")
            if event_title:
                details.append(f"Event: {event_title}")
            if opponent_name:
                details.append(f"Opponent: {opponent_name}")
            text = "\n".join(details)
            candidates.append(
                (
                    "action_item",
                    Evidence(
                        citation_id=f"action_item:{item.id}",
                        kind="action_item",
                        label=item.text[:120],
                        text=text,
                        action_item_id=item.id,
                        source_id=source.id if source else None,
                        source_kind=source.kind if source else None,
                        score=_score(text, keywords),
                    ),
                )
            )

    if "source" in filters.record_types:
        sources_statement = _source_scope(select(Source), member)
        transcripts_statement = _source_scope(
            select(Transcript, Source.kind, Source.filename).join(Source, Source.id == Transcript.source_id),
            member,
        )

        scope_clauses = []
        if file_id:
            scope_clauses.append(Source.id == file_id)
        elif filters.folder:
            scope_clauses.append(_source_folder_clause(filters.folder, member.team_id))
        if player_id:
            scope_clauses.append(
                or_(
                    Source.player_id == player_id,
                    Source.id.in_(
                        select(Insight.source_id).where(
                            Insight.team_id == member.team_id, player_id == any_(Insight.player_ids)
                        )
                    ),
                )
            )
        if opponent_id:
            scope_clauses.append(
                or_(
                    Source.event_id.in_(
                        select(Event.id).where(Event.team_id == member.team_id, Event.opponent_id == opponent_id)
                    ),
                    Source.id.in_(
                        select(Insight.source_id).where(
                            Insight.team_id == member.team_id, Insight.opponent_id == opponent_id
                        )
                    ),
                )
            )
        for clause in scope_clauses:
            sources_statement = sources_statement.where(clause)
            transcripts_statement = transcripts_statement.where(clause)
        if require_keywords:
            sources_statement = sources_statement.where(
                _matching_terms(
                    [Source.filename, Source.title, Source.description, func.array_to_string(Source.tags, " ")],
                    keywords,
                )
            )
            transcripts_statement = transcripts_statement.where(_matching_terms([Transcript.text], keywords))

        source_rows = db.scalars(
            sources_statement.order_by(Source.created_at.desc()).limit(MAX_RESULTS_PER_TYPE)
        ).all()
        for source in source_rows:
            text = "\n".join(
                value for value in (
                    f"File: {source.filename}",
                    f"Title: {source.title}" if source.title else "",
                    f"Description: {source.description}" if source.description else "",
                    f"Tags: {', '.join(source.tags)}" if source.tags else "",
                    f"Kind: {source.kind}",
                    f"Status: {source.status}",
                ) if value
            )
            candidates.append(
                (
                    "source",
                    Evidence(
                        citation_id=f"source:{source.id}",
                        kind="source",
                        label=source.title or source.filename,
                        text=text,
                        source_id=source.id,
                        source_kind=source.kind,
                        score=_score(text, keywords),
                    ),
                )
            )

        transcript_rows = db.execute(
            transcripts_statement.order_by(Transcript.created_at.desc()).limit(MAX_RESULTS_PER_TYPE)
        ).all()
        for transcript, source_kind, filename in transcript_rows:
            candidates.append(
                (
                    "transcript",
                    Evidence(
                        citation_id=f"transcript:{transcript.id}",
                        kind="source",
                        label=filename,
                        text=_excerpt(transcript.text, keywords),
                        source_id=transcript.source_id,
                        source_kind=source_kind,
                        score=_score(transcript.text, keywords),
                    ),
                )
            )

    # Best keyword matches first; ties keep insights and described drawings ahead of tasks,
    # transcripts and file details, then the order each query returned (approved insights and
    # newest first). Places are counted per kind, so insights and drawings take turns.
    places: dict[str, int] = {}
    placed = []
    for record_kind, item in candidates:
        places[record_kind] = places.get(record_kind, 0) + 1
        placed.append((places[record_kind], (record_kind, item)))
    ranked = sorted(placed, key=lambda pair: (-pair[1][1].score, KIND_ORDER[pair[1][0]], pair[0]))
    evidence: list[Evidence] = []
    sources_with_insights: set[uuid.UUID] = set()
    for _, (record_kind, item) in ranked:
        if len(evidence) >= MAX_EVIDENCE:
            break
        # A transcript repeats what its insights already say; keep it only when they are missing.
        if record_kind == "transcript" and item.source_id in sources_with_insights:
            continue
        if record_kind == "insight" and item.source_id:
            sources_with_insights.add(item.source_id)
        evidence.append(item)

    strong = bool(evidence) and (
        direct_file_scope
        or filters.folder is not None
        or filters.task_status is not None
        or filters.due_scope is not None
        or player_id is not None
        or opponent_id is not None
        or any(item.score > 0 for item in evidence)
    )
    return RetrievalResult(evidence, resolved, strong, _fingerprint(evidence))
