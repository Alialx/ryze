"""Joining a team through a role invite link. The token is the only gate."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Form, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import current_user_id, optional_user_id
from app.db import get_db
from app.models import Player, Team, TeamInvite, TeamMember
from app.routers.me import clean_display_name, me_out
from app.schemas import InvitePlayerOut, InvitePreviewOut, MeOut
from app.services.demo import demo_user_ids
from app.services.images import (
    DEFAULT_AVATAR,
    avatar_prefix,
    check_avatar_path,
    image_url,
    read_image,
    store_image,
)
from app.services.invites import find_invite, is_usable

router = APIRouter(prefix="/invites", tags=["invites"])


def usable_invite(db: Session, token: str) -> TeamInvite:
    invite = find_invite(db, token)
    if invite is None:
        raise HTTPException(404, "This invite link isn't valid")
    if not is_usable(invite):
        raise HTTPException(410, "This invite link has expired or was reset")
    return invite


def taken_player_ids(db: Session, team_id: uuid.UUID) -> set[uuid.UUID]:
    """Roster entries someone has joined as. The demo player doesn't take one."""
    return set(
        db.scalars(
            select(TeamMember.player_id).where(
                TeamMember.team_id == team_id,
                TeamMember.player_id.is_not(None),
                TeamMember.user_id.not_in(demo_user_ids(team_id)),
            )
        )
    )


@router.get("/{token}", response_model=InvitePreviewOut)
def preview_invite(
    token: str,
    user_id: Annotated[uuid.UUID | None, Depends(optional_user_id)],
    db: Session = Depends(get_db),
) -> InvitePreviewOut:
    """What the join card shows. Works signed out; holding the link is enough to see the team."""
    invite = usable_invite(db, token)
    team = db.get(Team, invite.team_id)
    players = None
    if invite.role == "player":
        taken = taken_player_ids(db, team.id)
        roster = db.scalars(select(Player).where(Player.team_id == team.id).order_by(Player.ign)).all()
        players = [InvitePlayerOut(id=p.id, ign=p.ign, role=p.role, taken=p.id in taken) for p in roster]
    already_member = user_id is not None and bool(
        db.scalar(
            select(TeamMember.id).where(TeamMember.user_id == user_id, TeamMember.team_id == team.id)
        )
    )
    return InvitePreviewOut(
        team_name=team.name,
        logo_url=image_url(team.logo_url),
        role=invite.role,
        players=players,
        already_member=already_member,
    )


@router.post("/{token}/redeem", response_model=MeOut)
def redeem_invite(
    token: str,
    user_id: Annotated[uuid.UUID, Depends(current_user_id)],
    display_name: Annotated[str, Form()],
    avatar_path: Annotated[str | None, Form()] = None,
    avatar_file: UploadFile | None = None,
    player_id: Annotated[uuid.UUID | None, Form()] = None,
    db: Session = Depends(get_db),
) -> MeOut:
    """Join with the link's role. Players also pick their roster entry."""
    invite = usable_invite(db, token)
    existing = db.scalar(select(TeamMember).where(TeamMember.user_id == user_id))
    if existing is not None:
        if existing.team_id == invite.team_id:
            return me_out(db, existing)
        # Only a head coach can remove members, so nobody moves teams on their own.
        raise HTTPException(409, "You're already in another team")

    name = clean_display_name(display_name)
    if avatar_file is not None and avatar_path is not None:
        raise HTTPException(422, "Upload a picture or choose a placeholder, not both")
    path = check_avatar_path(avatar_path) if avatar_path is not None else None
    image = read_image(avatar_file) if avatar_file is not None else None

    if invite.role == "player":
        if player_id is None:
            raise HTTPException(422, "Choose your roster entry")
        player = db.get(Player, player_id)
        if player is None or player.team_id != invite.team_id:
            raise HTTPException(422, "Choose a player from this team")
        if player_id in taken_player_ids(db, invite.team_id):
            raise HTTPException(409, "Someone has already joined as this player")
    elif player_id is not None:
        raise HTTPException(422, "Only players pick a roster entry")

    member = TeamMember(
        id=uuid.uuid4(),
        team_id=invite.team_id,
        user_id=user_id,
        role=invite.role,
        display_name=name,
        avatar_url=path or (store_image(image, avatar_prefix(user_id)) if image else DEFAULT_AVATAR),
        player_id=player_id,
    )
    db.add(member)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()  # the same user joined in another request a moment ago
        raise HTTPException(409, "You're already in a team") from error
    return me_out(db, member)
