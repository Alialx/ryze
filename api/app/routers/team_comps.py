"""Team comps: line-ups the team plays often, as notes. The team reads; coaches edit."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import CurrentMember, Member
from app.db import get_db
from app.models import TeamComp
from app.permissions import ManageContentMember
from app.schemas import TeamCompIn, TeamCompOut

router = APIRouter(prefix="/team-comps", tags=["team comps"])

MAX_COMPS = 30


def get_comp(db: Session, comp_id: uuid.UUID, member: Member) -> TeamComp:
    comp = db.scalar(select(TeamComp).where(TeamComp.id == comp_id, TeamComp.team_id == member.team_id))
    if comp is None:
        raise HTTPException(404, "Team comp not found")
    return comp


@router.get("", response_model=list[TeamCompOut])
def list_comps(member: CurrentMember, db: Session = Depends(get_db)) -> list[TeamComp]:
    """Oldest first, so they keep their places."""
    return list(
        db.scalars(select(TeamComp).where(TeamComp.team_id == member.team_id).order_by(TeamComp.created_at, TeamComp.id))
    )


@router.post("", response_model=TeamCompOut, status_code=201)
def add_comp(payload: TeamCompIn, member: ManageContentMember, db: Session = Depends(get_db)) -> TeamComp:
    if db.scalar(select(func.count()).select_from(TeamComp).where(TeamComp.team_id == member.team_id)) >= MAX_COMPS:
        raise HTTPException(409, f"Your team has {MAX_COMPS} comps. Delete one first")
    comp = TeamComp(
        id=uuid.uuid4(), team_id=member.team_id, created_by=member.user_id, created_by_name=member.display_name,
        **payload.model_dump(),
    )
    db.add(comp)
    db.commit()
    db.refresh(comp)
    return comp


@router.patch("/{comp_id}", response_model=TeamCompOut)
def update_comp(
    comp_id: uuid.UUID, payload: TeamCompIn, member: ManageContentMember, db: Session = Depends(get_db)
) -> TeamComp:
    comp = get_comp(db, comp_id, member)
    for name, value in payload.model_dump().items():
        setattr(comp, name, value)
    db.commit()
    db.refresh(comp)
    return comp


@router.delete("/{comp_id}", status_code=204)
def delete_comp(comp_id: uuid.UUID, member: ManageContentMember, db: Session = Depends(get_db)) -> Response:
    db.delete(get_comp(db, comp_id, member))
    db.commit()
    return Response(status_code=204)
