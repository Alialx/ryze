"""Role invite links. Each team has at most one active link per role.

The plain token appears only in the link. The database keeps its SHA-256 hash, which is the
only way a link is looked up, and a copy encrypted with INVITE_SECRET so the head coach can
copy the same link again. An email invite can call issue_invite and invite_url later.
"""

import base64
import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Literal

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import TeamInvite

INVITE_ROLES = ("coach", "analyst", "player")
InviteRole = Literal["coach", "analyst", "player"]
INVITE_LIFETIME = timedelta(days=14)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _fernet() -> Fernet:
    key = hashlib.sha256(get_settings().invite_secret.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def invite_url(token: str) -> str:
    return f"{get_settings().web_base_url.rstrip('/')}/join/{token}"


def issue_invite(
    db: Session, team_id: uuid.UUID, role: str, created_by: uuid.UUID
) -> tuple[TeamInvite, str]:
    """Revoke the role's active link, if any, and create a new one. The caller commits."""
    if role not in INVITE_ROLES:
        raise ValueError(f"Can't invite the {role} role")
    now = datetime.now(UTC)
    db.execute(
        update(TeamInvite)
        .where(TeamInvite.team_id == team_id, TeamInvite.role == role, TeamInvite.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    db.flush()
    token = secrets.token_urlsafe(32)
    invite = TeamInvite(
        id=uuid.uuid4(),
        team_id=team_id,
        role=role,
        token_hash=hash_token(token),
        token_ciphertext=_fernet().encrypt(token.encode()).decode(),
        expires_at=now + INVITE_LIFETIME,
        created_by=created_by,
    )
    db.add(invite)
    db.flush()
    return invite, token


def _reveal(invite: TeamInvite) -> str | None:
    try:
        token = _fernet().decrypt(invite.token_ciphertext.encode()).decode()
    except InvalidToken:
        return None  # INVITE_SECRET changed since the link was made
    return token if hash_token(token) == invite.token_hash else None


def current_invite(
    db: Session, team_id: uuid.UUID, role: str, created_by: uuid.UUID
) -> tuple[TeamInvite, str]:
    """The role's active link, or a new one if there is none, it expired or can't be shown."""
    invite = db.scalar(
        select(TeamInvite).where(
            TeamInvite.team_id == team_id, TeamInvite.role == role, TeamInvite.revoked_at.is_(None)
        )
    )
    if invite is not None and invite.expires_at > datetime.now(UTC):
        token = _reveal(invite)
        if token is not None:
            return invite, token
    return issue_invite(db, team_id, role, created_by)


def find_invite(db: Session, token: str) -> TeamInvite | None:
    if not token or len(token) > 200:
        return None
    return db.scalar(select(TeamInvite).where(TeamInvite.token_hash == hash_token(token)))


def is_usable(invite: TeamInvite) -> bool:
    return invite.revoked_at is None and invite.expires_at > datetime.now(UTC)
