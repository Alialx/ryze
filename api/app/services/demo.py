"""Demo teammates: who a head coach becomes when they view the app as another role.

Each is a real team member with their own name and picture, so what they draw, upload and ask
is saved as theirs, but nobody can sign in as them. They are added the first time they're needed.
Their ids are worked out from the team and role, which is also how they are recognised.
"""

import uuid

from sqlalchemy import exists, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import ActionItem, Player, TeamMember

VIEW_ROLES = ("coach", "analyst", "player")
_NAMES = {"coach": "Demo coach", "analyst": "Demo analyst", "player": "Demo player"}
_AVATARS = {"coach": "/avatars/a3.svg", "analyst": "/avatars/a5.svg", "player": "/avatars/a7.svg"}
_NAMESPACE = uuid.UUID("5b0f4a52-8a35-4b0e-9d5c-0c6f2f1c7e11")


def demo_user_id(team_id: uuid.UUID, role: str) -> uuid.UUID:
    return uuid.uuid5(_NAMESPACE, f"{team_id}:{role}")


def demo_user_ids(team_id: uuid.UUID) -> set[uuid.UUID]:
    return {demo_user_id(team_id, role) for role in VIEW_ROLES}


def is_demo(member: TeamMember) -> bool:
    return member.user_id in demo_user_ids(member.team_id)


def _sample_player(db: Session, team_id: uuid.UUID) -> Player | None:
    """The first roster entry with action items, so the player's view isn't empty."""
    has_items = exists().where(ActionItem.player_id == Player.id)
    return db.scalar(select(Player).where(Player.team_id == team_id).order_by(has_items.desc(), Player.ign, Player.id).limit(1))


def demo_member(db: Session, team_id: uuid.UUID, role: str) -> TeamMember:
    """The team's demo teammate with this role, added if they aren't there yet."""
    user_id = demo_user_id(team_id, role)
    find = select(TeamMember).where(TeamMember.user_id == user_id)
    member = db.scalar(find)
    if member is None:
        player = _sample_player(db, team_id) if role == "player" else None
        # A page sends several requests at once, and each may try to add them.
        db.execute(
            insert(TeamMember)
            .values(
                id=uuid.uuid4(),
                team_id=team_id,
                user_id=user_id,
                role=role,
                display_name=(player.ign if player else _NAMES[role])[:60],
                avatar_url=_AVATARS[role],
                player_id=player.id if player else None,
                tour_done=True,
            )
            .on_conflict_do_nothing(index_elements=[TeamMember.user_id])
        )
        db.commit()
        member = db.scalars(find).one()
    return member
