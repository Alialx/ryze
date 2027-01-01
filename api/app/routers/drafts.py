"""Drafting: prepare, run and plan a draft. The team reads; coaches edit."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import CurrentMember, Member
from app.db import get_db
from app.models import Draft, Opponent, PatchNote, Player
from app.permissions import ManageContentMember
from app.schemas import ChampionListOut, DraftContextOut, DraftIn, DraftOut, DraftPatchIn, DraftSummaryOut
from app.services.champions import champion_list
from app.services.draft_suggestions import draft_context, locked_champions, newest_pools

router = APIRouter(tags=["drafts"])

MAX_DRAFTS = 300
MAX_GAMES = 5
# The same for every game of a series
SERIES_FIELDS = ("opponent_id", "fearless")


def get_draft(db: Session, draft_id: uuid.UUID, member: Member, *, lock: bool = False) -> Draft:
    statement = select(Draft).where(Draft.id == draft_id, Draft.team_id == member.team_id)
    draft = db.scalar(statement.with_for_update() if lock else statement)
    if draft is None:
        raise HTTPException(404, "Draft not found")
    return draft


def check_opponent(db: Session, member: Member, opponent_id: uuid.UUID | None) -> None:
    if opponent_id and not db.scalar(
        select(Opponent.id).where(Opponent.id == opponent_id, Opponent.team_id == member.team_id)
    ):
        raise HTTPException(422, "Opponent not found")


def draft_out(db: Session, draft: Draft) -> DraftOut:
    return DraftOut(**DraftSummaryOut.model_validate(draft).model_dump(), prep=draft.prep, plan=draft.plan,
                    version=draft.version, locked=locked_champions(db, draft))


@router.get("/champions", response_model=ChampionListOut)
def list_champions(_: CurrentMember) -> dict:
    return champion_list()


@router.get("/drafts", response_model=list[DraftSummaryOut])
def list_drafts(member: CurrentMember, db: Session = Depends(get_db)) -> list[Draft]:
    """Newest first."""
    return list(
        db.scalars(
            select(Draft).where(Draft.team_id == member.team_id).order_by(Draft.created_at.desc()).limit(MAX_DRAFTS)
        )
    )


@router.post("/drafts", response_model=DraftOut, status_code=201)
def create_draft(payload: DraftIn, member: ManageContentMember, db: Session = Depends(get_db)) -> DraftOut:
    """A new series, or with after, the next game of that draft's series with the same set up and preparation."""
    if db.scalar(select(func.count()).select_from(Draft).where(Draft.team_id == member.team_id)) >= MAX_DRAFTS:
        raise HTTPException(409, f"Your team has {MAX_DRAFTS} drafts. Delete one first")
    draft = Draft(
        id=uuid.uuid4(), team_id=member.team_id, turns=[], plan={}, version=0,
        created_by=member.user_id, created_by_name=member.display_name,
    )
    if payload.after:
        before = get_draft(db, payload.after, member)
        last = db.scalar(
            select(func.max(Draft.game)).where(Draft.team_id == member.team_id, Draft.series_id == before.series_id)
        )
        if last >= MAX_GAMES:
            raise HTTPException(409, f"A series has at most {MAX_GAMES} games")
        draft.series_id, draft.game = before.series_id, last + 1
        for name in ("opponent_id", "patch", "fearless", "our_side", "we_pick_first", "prep"):
            setattr(draft, name, getattr(before, name))
    else:
        check_opponent(db, member, payload.opponent_id)
        draft.series_id, draft.game = uuid.uuid4(), 1
        draft.opponent_id, draft.fearless = payload.opponent_id, True
        draft.our_side, draft.we_pick_first = "blue", True
        draft.patch = db.scalar(select(PatchNote.version).order_by(PatchNote.published_at.desc()).limit(1))
        draft.prep = {"pools": newest_pools(db, member.team_id)}
    db.add(draft)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Someone just added that game. Open it from the list") from None
    db.refresh(draft)
    return draft_out(db, draft)


@router.get("/drafts/{draft_id}", response_model=DraftOut)
def read_draft(draft_id: uuid.UUID, member: CurrentMember, db: Session = Depends(get_db)) -> DraftOut:
    return draft_out(db, get_draft(db, draft_id, member))


@router.get("/drafts/{draft_id}/context", response_model=DraftContextOut)
def read_context(draft_id: uuid.UUID, member: CurrentMember, db: Session = Depends(get_db)) -> dict:
    """What saved drafts, notes and the newest patch say about each champion, for the suggestions."""
    return draft_context(db, member, get_draft(db, draft_id, member))


@router.patch("/drafts/{draft_id}", response_model=DraftOut)
def update_draft(
    draft_id: uuid.UUID, payload: DraftPatchIn, member: ManageContentMember, db: Session = Depends(get_db)
) -> DraftOut:
    """Only the fields sent are changed. version is the one the caller last read, so two coaches can't overwrite each other."""
    draft = get_draft(db, draft_id, member, lock=True)
    if payload.version != draft.version:
        raise HTTPException(409, "Someone else changed this draft")
    changes = payload.model_dump(mode="json", exclude_unset=True, exclude={"version"})
    if "opponent_id" in changes:
        check_opponent(db, member, payload.opponent_id)
        changes["opponent_id"] = payload.opponent_id
    if payload.prep:
        roster = {str(pid) for pid in db.scalars(select(Player.id).where(Player.team_id == member.team_id))}
        # Someone may have left the roster since the pools were copied
        changes["prep"]["pools"] = {pid: pool for pid, pool in changes["prep"]["pools"].items() if pid in roster}
    if payload.turns is not None:
        added = set(filter(None, payload.turns)) - set(filter(None, draft.turns))
        if added & set(locked_champions(db, draft)):
            raise HTTPException(422, "That champion was picked earlier in this series")
    for name, value in changes.items():
        setattr(draft, name, value)
    draft.version += 1
    shared = {name: changes[name] for name in SERIES_FIELDS if name in changes}
    if shared:
        db.execute(
            update(Draft)
            .where(Draft.team_id == member.team_id, Draft.series_id == draft.series_id, Draft.id != draft.id)
            .values(**shared)
        )
    db.commit()
    db.refresh(draft)
    return draft_out(db, draft)


@router.delete("/drafts/{draft_id}", status_code=204)
def delete_draft(draft_id: uuid.UUID, member: ManageContentMember, db: Session = Depends(get_db)) -> Response:
    db.delete(get_draft(db, draft_id, member))
    db.commit()
    return Response(status_code=204)
