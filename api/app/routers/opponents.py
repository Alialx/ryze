from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import CurrentMember
from app.db import get_db
from app.models import Opponent
from app.schemas import OpponentOut

router = APIRouter(prefix="/opponents", tags=["opponents"])


@router.get("", response_model=list[OpponentOut])
def list_opponents(member: CurrentMember, db: Session = Depends(get_db)) -> list[Opponent]:
    return list(
        db.scalars(
            select(Opponent).where(Opponent.team_id == member.team_id).order_by(Opponent.name)
        )
    )
