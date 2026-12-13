from fastapi import APIRouter, Depends
from sqlalchemy import case, select
from sqlalchemy.orm import Session

from app.auth import CurrentMember
from app.db import get_db
from app.models import ROLES, Player
from app.schemas import PlayerOut

router = APIRouter(prefix="/players", tags=["players"])

# Sort by lane order (top, jungle, mid, bot, support), not alphabetically.
ROLE_ORDER = case({role: n for n, role in enumerate(ROLES)}, value=Player.role)


@router.get("", response_model=list[PlayerOut])
def list_players(member: CurrentMember, db: Session = Depends(get_db)) -> list[Player]:
    return list(
        db.scalars(
            select(Player)
            .where(Player.team_id == member.team_id)
            .order_by(ROLE_ORDER, Player.ign)
        )
    )
