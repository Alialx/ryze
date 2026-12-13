"""What each role may see and do. FastAPI enforces these; the web app only reflects them.

Coach: everything in the team.
Player: approved insights the team can see, their own action items, and uploads of
audio, images and notes tagged to themselves.
"""

import uuid
from typing import Annotated, TypeVar

from fastapi import Depends, HTTPException
from sqlalchemy import Select

from app.auth import CurrentMember, Member
from app.models import ActionItem, Insight

PLAYER_UPLOAD_KINDS = ("audio", "image", "note")

S = TypeVar("S", bound=Select)


def require_coach(member: CurrentMember) -> Member:
    if member.role != "coach":
        raise HTTPException(403, "Only coaches can do this")
    return member


CoachMember = Annotated[Member, Depends(require_coach)]


def visible_insights(statement: S, member: Member) -> S:
    """Limit a query on insights to what this member may see. Add it to every insight query."""
    statement = statement.where(Insight.team_id == member.team_id)
    if member.role == "coach":
        return statement
    return statement.where(Insight.status == "approved", Insight.visibility == "team")


def visible_action_items(statement: S, member: Member) -> S:
    """Coaches see every action item; players see only their own."""
    statement = statement.where(ActionItem.team_id == member.team_id)
    if member.role == "coach":
        return statement
    return statement.where(ActionItem.player_id == member.player_id)


def upload_player_id(member: Member, kind: str, requested: uuid.UUID | None) -> uuid.UUID | None:
    """Check an upload against the member's role and return the player it is tagged to.

    Coaches may tag any player of their team (the caller checks the team). Players may
    upload only audio, images and notes, always tagged to themselves.
    """
    if member.role == "coach":
        return requested
    if kind not in PLAYER_UPLOAD_KINDS:
        raise HTTPException(403, "Players can upload audio, images and notes only")
    if member.player_id is None or (requested is not None and requested != member.player_id):
        raise HTTPException(403, "Players can upload files about themselves only")
    return member.player_id
