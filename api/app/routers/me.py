"""The signed-in user's team, role and profile."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Form, HTTPException, Request, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import current_user_id
from app.db import get_db
from app.models import Player, Team, TeamMember
from app.schemas import MeOut, PlayerOut, TeamOut
from app.services.images import (
    avatar_prefix,
    check_avatar_path,
    delete_image,
    image_url,
    read_image,
    store_image,
)

router = APIRouter(prefix="/me", tags=["me"])

UserId = Annotated[uuid.UUID, Depends(current_user_id)]
DISPLAY_NAME_MAX = 60


def team_member(db: Session, user_id: uuid.UUID) -> TeamMember:
    member = db.scalar(select(TeamMember).where(TeamMember.user_id == user_id))
    if member is None:
        raise HTTPException(401, "Enter an access code to continue")
    return member


def clean_display_name(value: str) -> str:
    name = " ".join(value.split())
    if not 1 <= len(name) <= DISPLAY_NAME_MAX:
        raise HTTPException(422, f"Display name must be 1 to {DISPLAY_NAME_MAX} characters")
    return name


def me_out(db: Session, member: TeamMember) -> MeOut:
    team = db.get(Team, member.team_id)
    player = db.get(Player, member.player_id) if member.player_id else None
    return MeOut(
        user_id=member.user_id,
        team=TeamOut(id=team.id, name=team.name, logo_url=image_url(team.logo_url)),
        role=member.role,
        display_name=member.display_name,
        avatar_url=image_url(member.avatar_url),
        player=PlayerOut.model_validate(player) if player else None,
        tour_done=member.tour_done,
    )


@router.get("", response_model=MeOut)
def get_me(user_id: UserId, db: Session = Depends(get_db)) -> MeOut:
    return me_out(db, team_member(db, user_id))


@router.patch("/profile", response_model=MeOut)
async def update_profile(
    user_id: UserId,
    request: Request,
    display_name: Annotated[str | None, Form()] = None,
    avatar_path: Annotated[str | None, Form()] = None,
    avatar_file: UploadFile | None = None,
    db: Session = Depends(get_db),
) -> MeOut:
    """Change the display name and picture: an uploaded file, or a placeholder's path."""
    form = await request.form()
    if "display_name" in form and not str(form.get("display_name") or "").strip():
        raise HTTPException(422, f"Display name must be 1 to {DISPLAY_NAME_MAX} characters")
    member = team_member(db, user_id)
    if avatar_file is not None and avatar_path is not None:
        raise HTTPException(422, "Upload a picture or choose a placeholder, not both")
    name = clean_display_name(display_name) if display_name is not None else None
    path = check_avatar_path(avatar_path) if avatar_path is not None else None
    image = await read_image(avatar_file) if avatar_file is not None else None

    if name is not None:
        member.display_name = name
    if path is not None or image is not None:
        old = member.avatar_url
        member.avatar_url = path or store_image(image, avatar_prefix(user_id))
        db.commit()
        delete_image(old)
    else:
        db.commit()
    return me_out(db, member)


@router.post("/tour", response_model=MeOut)
def finish_tour(user_id: UserId, db: Session = Depends(get_db)) -> MeOut:
    """Remember that the first-visit tour was seen or dismissed."""
    member = team_member(db, user_id)
    member.tour_done = True
    db.commit()
    return me_out(db, member)
