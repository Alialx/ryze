"""Ask Ryze limits and cache: AI-model questions per member per day, and reused model answers.

Questions answered from team records never touch these tables. Only a question that needs
the AI model claims a slot; the Next.js server confirms it once the model answered, or
releases it when the provider failed, so failures never count against the member.
"""

import hashlib
import json
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta

from sqlalchemy import delete, func, or_, select, text, update
from sqlalchemy.orm import Session

from app.auth import Member
from app.config import get_settings
from app.models import AskCache, AskUsage

# A pending claim older than this is from a request that died without releasing it.
PENDING_EXPIRY = timedelta(minutes=2)
MAX_CACHED_ANSWER_BYTES = 32_000


@dataclass(frozen=True)
class AiQuota:
    used: int
    limit: int
    resets_at: datetime

    @property
    def remaining(self) -> int:
        return max(self.limit - self.used, 0)


def _day_bounds(now: datetime) -> tuple[datetime, datetime]:
    """The current UTC day, which is also when OpenRouter's free-model counter resets."""
    start = datetime.combine(now.astimezone(UTC).date(), time.min, tzinfo=UTC)
    return start, start + timedelta(days=1)


def _counted_today(db: Session, member: Member, now: datetime) -> int:
    start, _ = _day_bounds(now)
    return db.scalar(
        select(func.count())
        .select_from(AskUsage)
        .where(
            AskUsage.user_id == member.account_id,
            AskUsage.created_at >= start,
            or_(AskUsage.status == "used", AskUsage.created_at > now - PENDING_EXPIRY),
        )
    ) or 0


def quota(db: Session, member: Member, now: datetime | None = None) -> AiQuota:
    now = now or datetime.now(UTC)
    _, resets_at = _day_bounds(now)
    return AiQuota(_counted_today(db, member, now), get_settings().ask_ai_questions_per_day, resets_at)


def claim(db: Session, member: Member, now: datetime | None = None) -> tuple[uuid.UUID | None, AiQuota]:
    """Take one of today's AI questions, or return None when none are left."""
    now = now or datetime.now(UTC)
    # One member's claims run one at a time, so two questions can't both take the last slot.
    db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"), {"key": f"ask:{member.account_id}"})
    current = quota(db, member, now)
    if current.remaining <= 0:
        db.rollback()
        return None, current
    claim_id = uuid.uuid4()
    db.add(AskUsage(id=claim_id, team_id=member.team_id, user_id=member.account_id, status="pending", created_at=now))
    db.commit()
    return claim_id, AiQuota(current.used + 1, current.limit, current.resets_at)


def confirm(db: Session, member: Member, claim_id: uuid.UUID) -> None:
    """Count the claimed question as used. Records it even if the pending row is gone."""
    updated = db.execute(
        update(AskUsage)
        .where(AskUsage.id == claim_id, AskUsage.user_id == member.account_id)
        .values(status="used")
    ).rowcount
    if not updated:
        db.add(AskUsage(id=claim_id, team_id=member.team_id, user_id=member.account_id, status="used"))
    db.commit()


def release(db: Session, member: Member, claim_id: uuid.UUID) -> None:
    """Give a claimed question back after the provider failed. Used questions stay counted."""
    db.execute(
        delete(AskUsage).where(
            AskUsage.id == claim_id, AskUsage.user_id == member.account_id, AskUsage.status == "pending"
        )
    )
    db.commit()


def cache_key(member: Member, scope: str, evidence_fingerprint: str) -> str:
    """Per member, so nobody can place an answer another member would see."""
    raw = "\x00".join((str(member.user_id), scope, evidence_fingerprint))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def cached_answer(db: Session, member: Member, key: str, now: datetime | None = None) -> dict | None:
    now = now or datetime.now(UTC)
    row = db.scalar(
        select(AskCache).where(
            AskCache.user_id == member.user_id, AskCache.cache_key == key, AskCache.expires_at > now
        )
    )
    return row.answer if row else None


def store_answer(db: Session, member: Member, key: str, answer: dict, now: datetime | None = None) -> bool:
    """Keep a model answer for ask_cache_minutes. Returns False when caching is off or it is too big."""
    minutes = get_settings().ask_cache_minutes
    if minutes <= 0 or len(json.dumps(answer)) > MAX_CACHED_ANSWER_BYTES:
        return False
    now = now or datetime.now(UTC)
    db.execute(delete(AskCache).where(AskCache.user_id == member.user_id, AskCache.expires_at <= now))
    db.execute(delete(AskCache).where(AskCache.user_id == member.user_id, AskCache.cache_key == key))
    db.add(
        AskCache(
            id=uuid.uuid4(), team_id=member.team_id, user_id=member.user_id, cache_key=key,
            answer=answer, expires_at=now + timedelta(minutes=minutes),
        )
    )
    db.commit()
    return True
