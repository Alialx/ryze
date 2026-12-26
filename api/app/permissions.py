"""What each role may see and do. FastAPI enforces these; the web app only reflects them."""

import uuid
from typing import Annotated, TypeVar

from fastapi import Depends, HTTPException
from sqlalchemy import Select, false

from app.auth import CurrentMember, Member
from app.models import ActionItem, Insight

PLAYER_UPLOAD_KINDS = ("audio", "image", "note")

S = TypeVar("S", bound=Select)


ABILITY_ROLES = {
    "manage_team": frozenset({"head_coach"}),
    "invite_members": frozenset({"coach"}),
    "manage_content": frozenset({"coach"}),
    "view_staff_insights": frozenset({"coach", "analyst"}),
    "view_all_tasks": frozenset({"coach", "analyst"}),
}


def can(member: Member, ability: str) -> bool:
    return member.role == "head_coach" or member.role in ABILITY_ROLES.get(ability, ())


def require(ability: str):
    def check(member: CurrentMember) -> Member:
        if not can(member, ability):
            raise HTTPException(403, "You don't have permission to do this")
        return member

    return check


ManageContentMember = Annotated[Member, Depends(require("manage_content"))]


def visible_insights(statement: S, member: Member) -> S:
    """Limit a query on insights to what this member may see. Add it to every insight query."""
    statement = statement.where(Insight.team_id == member.team_id)
    if can(member, "view_staff_insights"):
        return statement
    return statement.where(Insight.status == "approved", Insight.visibility == "team")


def visible_action_items(statement: S, member: Member) -> S:
    """Staff can see every action item; players see only their own."""
    statement = statement.where(ActionItem.team_id == member.team_id)
    if can(member, "view_all_tasks"):
        return statement
    if member.player_id is None:
        return statement.where(false())
    return statement.where(ActionItem.player_id == member.player_id)


def upload_player_id(member: Member, kind: str, requested: uuid.UUID | None) -> uuid.UUID | None:
    """Check an upload against the member's role and return the player it is tagged to.

    Content managers may tag any player of their team (the caller checks the team).
    Analysts may upload audio, images and notes without tagging a player; players may
    upload those kinds only and are always tagged to themselves.
    """
    if can(member, "manage_content"):
        return requested
    if member.role == "analyst":
        if kind not in PLAYER_UPLOAD_KINDS:
            raise HTTPException(403, "Analysts can upload audio, images and notes only")
        if requested is not None:
            raise HTTPException(403, "Analysts can't tag uploads to a player")
        return None
    if kind not in PLAYER_UPLOAD_KINDS:
        raise HTTPException(403, "Players can upload audio, images and notes only")
    if member.player_id is None or (requested is not None and requested != member.player_id):
        raise HTTPException(403, "Players can upload files about themselves only")
    return member.player_id
