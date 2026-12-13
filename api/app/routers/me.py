"""The signed-in user's team and roles, before a role is chosen."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import current_user_id
from app.db import get_db
from app.models import Membership, Player, Team
from app.schemas import MeOut, MeRoleOut, PlayerOut, TourDoneIn

router = APIRouter(prefix="/me", tags=["me"])

UserId = Annotated[uuid.UUID, Depends(current_user_id)]


def team_memberships(db: Session, user_id: uuid.UUID) -> list[Membership]:
    memberships = db.scalars(
        select(Membership)
        .where(Membership.user_id == user_id)
        .order_by(Membership.created_at.desc(), Membership.id)
    ).all()
    if not memberships:
        raise HTTPException(401, "Enter an access code to continue")
    # redeem_access_code keeps each user in one team; the newest wins if that ever changes.
    return [m for m in memberships if m.team_id == memberships[0].team_id]


@router.get("", response_model=MeOut)
def get_me(user_id: UserId, db: Session = Depends(get_db)) -> MeOut:
    memberships = team_memberships(db, user_id)
    team = db.get(Team, memberships[0].team_id)
    roles = []
    for membership in sorted(memberships, key=lambda m: m.role):
        player = db.get(Player, membership.player_id) if membership.player_id else None
        roles.append(
            MeRoleOut(
                role=membership.role,
                player=PlayerOut.model_validate(player) if player else None,
                tour_done=membership.tour_done,
            )
        )
    return MeOut(team_name=team.name, roles=roles)


@router.post("/tour", response_model=MeOut)
def finish_tour(payload: TourDoneIn, user_id: UserId, db: Session = Depends(get_db)) -> MeOut:
    """Remember that the first-visit tour was seen or dismissed in one role."""
    membership = next((m for m in team_memberships(db, user_id) if m.role == payload.role), None)
    if membership is None:
        raise HTTPException(403, "You don't have this role in your team")
    membership.tour_done = True
    db.commit()
    return get_me(user_id, db)
