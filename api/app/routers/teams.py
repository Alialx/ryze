"""Creating a team from a claimed access code, its members, and its invite links."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Form, HTTPException, Response, UploadFile
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.auth import CurrentMember, Member, current_user_id
from app.db import get_db
from app.models import AccessCode, AccessCodeClaim, Team, TeamInvite, TeamMember
from app.permissions import require
from app.routers.me import me_out
from app.schemas import InviteOut, MemberOut, MemberRoleIn, MeOut
from app.services import ask_chat
from app.services.demo import is_demo
from app.services.images import DEFAULT_AVATAR, image_url, read_image, store_image, team_logo_prefix
from app.services.invites import INVITE_ROLES, InviteRole, current_invite, invite_url, issue_invite

router = APIRouter(prefix="/teams", tags=["teams"])

UserId = Annotated[uuid.UUID, Depends(current_user_id)]
TeamManager = Annotated[Member, Depends(require("manage_team"))]
TeamInviter = Annotated[Member, Depends(require("invite_members"))]
TEAM_NAME_MAX = 60
# Claims must be redeemed by the team creator within 30 minutes.
CLAIM_LIFETIME = timedelta(minutes=30)


def own_team(member: Member, team_id: uuid.UUID) -> None:
    # 404 rather than 403, so other teams' ids reveal nothing.
    if team_id != member.team_id:
        raise HTTPException(404, "Team not found")


def member_out(member: TeamMember) -> MemberOut:
    return MemberOut(
        user_id=member.user_id,
        display_name=member.display_name,
        avatar_url=image_url(member.avatar_url),
        role=member.role,
        is_demo=is_demo(member),
    )


def invite_out(invite: TeamInvite, token: str) -> InviteOut:
    return InviteOut(role=invite.role, url=invite_url(token), expires_at=invite.expires_at)


@router.post("", response_model=MeOut, status_code=201)
def create_team(
    user_id: UserId,
    name: Annotated[str, Form()],
    logo: UploadFile | None = None,
    db: Session = Depends(get_db),
) -> MeOut:
    """Create the team for the access code this user claimed, copied from the template."""
    team_name = " ".join(name.split())
    if not 1 <= len(team_name) <= TEAM_NAME_MAX:
        raise HTTPException(422, f"Team name must be 1 to {TEAM_NAME_MAX} characters")
    image = read_image(logo) if logo is not None else None
    if db.scalar(select(TeamMember.id).where(TeamMember.user_id == user_id)):
        raise HTTPException(409, "You're already in a team")

    now = datetime.now(UTC)
    claim = db.scalar(
        select(AccessCodeClaim)
        .where(
            AccessCodeClaim.user_id == user_id,
            AccessCodeClaim.claimed_at > now - CLAIM_LIFETIME,
            AccessCodeClaim.team_id.is_(None),
        )
        .with_for_update()
    )
    if claim is None:
        raise HTTPException(403, "Enter your access code again to create a team")
    code = db.scalar(select(AccessCode).where(AccessCode.id == claim.code_id).with_for_update())
    if (
        code is None
        or code.revoked
        or code.expires_at <= now
        or (code.max_uses is not None and code.uses >= code.max_uses)
    ):
        raise HTTPException(403, "Enter your access code again to create a team")

    team = Team(id=uuid.uuid4(), name=team_name, is_template=False)
    db.add(team)
    db.flush()
    try:
        db.execute(text("SELECT clone_template_team(:id)"), {"id": team.id})
    except DBAPIError as error:
        db.rollback()
        raise HTTPException(503, "The team template isn't ready yet. Try again later") from error
    claim.team_id = team.id
    member = TeamMember(
        id=uuid.uuid4(),
        team_id=team.id,
        user_id=user_id,
        role="head_coach",
        display_name="Head coach",  # replaced in the profile step
        avatar_url=DEFAULT_AVATAR,
    )
    db.add(member)
    if image is not None:
        team.logo_url = store_image(image, team_logo_prefix(team.id))
    db.commit()
    return me_out(db, member)


@router.post("/{team_id}/finish", status_code=204)
def finish_team_setup(
    team_id: uuid.UUID,
    member: TeamManager,
    db: Session = Depends(get_db),
) -> Response:
    """Count the code use once, after the head coach leaves onboarding."""
    own_team(member, team_id)
    claim = db.scalar(
        select(AccessCodeClaim).where(AccessCodeClaim.team_id == team_id).with_for_update()
    )
    if claim is None:
        raise HTTPException(404, "Team setup not found")
    if claim.redeemed_at is not None:
        return Response(status_code=204)

    code = db.scalar(select(AccessCode).where(AccessCode.id == claim.code_id).with_for_update())
    if code is None:
        raise HTTPException(404, "Access code not found")
    if code.max_uses is not None and code.uses >= code.max_uses:
        raise HTTPException(409, "This access code has reached its team limit")

    claim.redeemed_at = datetime.now(UTC)
    code.uses += 1
    db.commit()
    return Response(status_code=204)


@router.get("/{team_id}/members", response_model=list[MemberOut])
def list_members(team_id: uuid.UUID, member: CurrentMember, db: Session = Depends(get_db)) -> list[MemberOut]:
    own_team(member, team_id)
    members = db.scalars(
        select(TeamMember).where(TeamMember.team_id == team_id).order_by(TeamMember.created_at)
    ).all()
    return [member_out(m) for m in members]


def team_member_or_404(db: Session, team_id: uuid.UUID, user_id: uuid.UUID) -> TeamMember:
    target = db.scalar(
        select(TeamMember)
        .where(TeamMember.team_id == team_id, TeamMember.user_id == user_id)
        .with_for_update()
    )
    if target is None:
        raise HTTPException(404, "Member not found")
    if is_demo(target):
        raise HTTPException(409, "Demo teammates can't be changed or removed")
    return target


def keep_a_head_coach(db: Session, team_id: uuid.UUID, target: TeamMember) -> None:
    """Refuse to take away the team's last head coach."""
    if target.role != "head_coach":
        return
    # Lock the head coaches, so two changes at once can't remove both.
    head_coaches = db.scalars(
        select(TeamMember.id)
        .where(TeamMember.team_id == team_id, TeamMember.role == "head_coach")
        .with_for_update()
    ).all()
    if len(head_coaches) <= 1:
        raise HTTPException(409, "A team needs at least one head coach")


@router.patch("/{team_id}/members/{user_id}", response_model=MemberOut)
def change_role(
    team_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: MemberRoleIn,
    member: TeamManager,
    db: Session = Depends(get_db),
) -> MemberOut:
    own_team(member, team_id)
    target = team_member_or_404(db, team_id, user_id)
    if payload.role != "head_coach":
        keep_a_head_coach(db, team_id, target)
    if payload.role != target.role:
        ask_chat.clear_member_history(db, team_id, target.user_id)
    target.role = payload.role
    if payload.role != "player":
        target.player_id = None
    db.commit()
    return member_out(target)


@router.delete("/{team_id}/members/{user_id}", status_code=204)
def remove_member(
    team_id: uuid.UUID, user_id: uuid.UUID, member: TeamManager, db: Session = Depends(get_db)
) -> Response:
    own_team(member, team_id)
    target = team_member_or_404(db, team_id, user_id)
    keep_a_head_coach(db, team_id, target)
    ask_chat.clear_member_history(db, team_id, target.user_id)
    db.delete(target)
    db.commit()
    return Response(status_code=204)


@router.get("/{team_id}/invites", response_model=list[InviteOut])
def list_invites(team_id: uuid.UUID, member: TeamInviter, db: Session = Depends(get_db)) -> list[InviteOut]:
    """One active link per role, created when missing or expired. Coaches may copy them too."""
    own_team(member, team_id)
    links = [invite_out(*current_invite(db, team_id, role, member.user_id)) for role in INVITE_ROLES]
    db.commit()
    return links


@router.post("/{team_id}/invites/{role}/reset", response_model=InviteOut)
def reset_invite(
    team_id: uuid.UUID, role: InviteRole, member: TeamManager, db: Session = Depends(get_db)
) -> InviteOut:
    """Revoke the role's link and make a new one."""
    own_team(member, team_id)
    link = invite_out(*issue_invite(db, team_id, role, member.user_id))
    db.commit()
    return link
