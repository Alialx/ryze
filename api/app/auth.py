"""Who is calling: a verified Supabase user, acting in one role for one team.

Every router in main.py requires current_member, and every query on a team's tables
must filter by member.team_id.
"""

import logging
import uuid
from dataclasses import dataclass
from functools import lru_cache
from typing import Annotated

import jwt
from fastapi import Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.models import Membership

logger = logging.getLogger(__name__)

# Clocks on this computer and at Supabase can differ by a few seconds.
CLOCK_LEEWAY_SECONDS = 30


@dataclass(frozen=True)
class Member:
    user_id: uuid.UUID
    team_id: uuid.UUID
    role: str  # "coach" or "player"
    player_id: uuid.UUID | None  # who they are, in the player role


@lru_cache
def jwks_client(supabase_url: str) -> jwt.PyJWKClient:
    """Supabase's public signing keys, cached between requests."""
    return jwt.PyJWKClient(f"{supabase_url}/auth/v1/.well-known/jwks.json", timeout=10)


def current_user_id(authorization: Annotated[str | None, Header()] = None) -> uuid.UUID:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(401, "Sign in to continue")
    supabase_url = get_settings().supabase_url.rstrip("/")
    if not supabase_url:
        raise HTTPException(503, "Sign-in is not set up. Set SUPABASE_URL in .env")
    try:
        key = jwks_client(supabase_url).get_signing_key_from_jwt(token).key
        claims = jwt.decode(
            token,
            key,
            algorithms=["ES256", "RS256"],
            audience="authenticated",
            issuer=f"{supabase_url}/auth/v1",
            leeway=CLOCK_LEEWAY_SECONDS,
            options={"require": ["exp", "sub"]},
        )
        return uuid.UUID(claims["sub"])
    except jwt.PyJWKClientConnectionError as error:
        raise HTTPException(503, "Could not reach Supabase to check your sign-in") from error
    except (jwt.PyJWTError, ValueError) as error:
        logger.warning("Rejected a sign-in token: %s", type(error).__name__)
        raise HTTPException(401, "Your sign-in has expired. Sign in again") from error


def current_member(
    user_id: Annotated[uuid.UUID, Depends(current_user_id)],
    db: Annotated[Session, Depends(get_db)],
    x_ryze_role: Annotated[str | None, Header()] = None,
) -> Member:
    memberships = db.scalars(
        select(Membership)
        .where(Membership.user_id == user_id)
        .order_by(Membership.created_at.desc(), Membership.id)
    ).all()
    if not memberships:
        # 401, so the web app sends them to the access code screen
        raise HTTPException(401, "Enter an access code to continue")
    # redeem_access_code keeps each user in one team.
    team_id = memberships[0].team_id
    for membership in memberships:
        if membership.team_id == team_id and membership.role == x_ryze_role:
            return Member(user_id, team_id, membership.role, membership.player_id)
    raise HTTPException(403, "Choose a role you have in this team")


CurrentMember = Annotated[Member, Depends(current_member)]
