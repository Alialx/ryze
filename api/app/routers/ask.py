"""Ask Ryze endpoints: retrieval, AI limits, cache and saved chats.

Only GET /ask/chat is called by the browser. The rest are called by the Next.js Ask route
with the member's own sign-in token, so every query is scoped to that member's team and role.
"""

import json
import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import CurrentMember
from app.db import get_db
from app.models import Insight
from app.permissions import visible_insights
from app.services import ask_chat, ask_usage
from app.services.ask_chat import Scope
from app.services.ask_retrieval import MAX_EVIDENCE, MAX_EVIDENCE_CHARS, AskFilters, search

router = APIRouter(prefix="/ask", tags=["ask"])

CacheKey = Annotated[str, Path(pattern=r"^[0-9a-f]{64}$")]


class AskRetrieveIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    filters: AskFilters
    # The kind of answer and the tidied question. With it, the response carries a cache key
    # and any answer already kept for this member, question and evidence.
    cache_scope: str | None = Field(default=None, min_length=1, max_length=1100)
    # The chat this question follows on from: a question naming no player, opponent or file
    # carries on with the chat's, and with history the last few turns come back for the model.
    chat_id: uuid.UUID | None = None
    history: bool = False
    # The insight card the question is about ("Suggest" on a card): always the first record
    insight_id: uuid.UUID | None = None


class AskEvidenceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    citation_id: str = Field(min_length=1, max_length=128)
    kind: Literal["source", "action_item"]
    label: str = Field(max_length=200)
    text: str = Field(max_length=MAX_EVIDENCE_CHARS)
    insight_id: uuid.UUID | None = None
    action_item_id: uuid.UUID | None = None
    source_id: uuid.UUID | None = None
    source_kind: str | None = None
    vod_seconds: int | None = None
    score: int = 0


class AskResolvedOut(BaseModel):
    player_name: str | None = None
    opponent_name: str | None = None
    file_label: str | None = None


class AskScopeOut(BaseModel):
    player_id: uuid.UUID | None = None
    opponent_id: uuid.UUID | None = None
    file_id: uuid.UUID | None = None


class AskHistoryOut(BaseModel):
    question: str
    answer: str


class AiQuotaOut(BaseModel):
    used: int
    limit: int
    remaining: int
    resets_at: datetime


class AskRetrieveOut(BaseModel):
    evidence: list[AskEvidenceOut] = Field(max_length=MAX_EVIDENCE)
    strong: bool
    resolved: AskResolvedOut
    cache_key: str | None = None
    cached_answer: dict | None = None
    ai_quota: AiQuotaOut
    scope: AskScopeOut
    history: list[AskHistoryOut] = Field(default_factory=list, max_length=ask_chat.HISTORY_TURNS)


class AskClaimOut(BaseModel):
    # None when the member has no AI questions left today
    claim_id: uuid.UUID | None
    ai_quota: AiQuotaOut


class AskTurnIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    chat_id: uuid.UUID
    question: str = Field(min_length=1, max_length=1000)
    kind: Literal["help", "tasks", "lookup", "ai"]
    answer: dict
    scope: AskScopeOut | None = None


class AskTurnOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    chat_id: uuid.UUID
    question: str
    kind: str
    answer: dict
    created_at: datetime


class AskChatOut(BaseModel):
    chat_id: uuid.UUID | None
    turns: list[AskTurnOut]


class AskCacheIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    answer: dict


def quota_out(quota: ask_usage.AiQuota) -> AiQuotaOut:
    return AiQuotaOut(used=quota.used, limit=quota.limit, remaining=quota.remaining, resets_at=quota.resets_at)


@router.post("/retrieve", response_model=AskRetrieveOut)
def ask_retrieve(
    payload: AskRetrieveIn,
    member: CurrentMember,
    db: Session = Depends(get_db),
) -> AskRetrieveOut:
    """Evidence the member may see, ranked, with their AI quota and any cached answer, in one call."""
    carry = ask_chat.previous_scope(db, member, payload.chat_id) if payload.chat_id else None
    insight = None
    if payload.insight_id:
        insight = db.scalar(visible_insights(select(Insight), member).where(Insight.id == payload.insight_id))
        if insight is None:
            raise HTTPException(404, "Insight not found")
    result = search(db, member, payload.filters, carry, insight)
    history = ask_chat.history(db, member, payload.chat_id) if payload.chat_id and payload.history else []
    # Earlier turns change the answer, so they are part of what a cached answer must match.
    cache_scope = (
        f"{payload.cache_scope}|{json.dumps(history, sort_keys=True)}" if payload.cache_scope and history else payload.cache_scope
    )
    key = ask_usage.cache_key(member, cache_scope, result.fingerprint) if cache_scope else None
    return AskRetrieveOut(
        evidence=[
            AskEvidenceOut(
                citation_id=item.citation_id,
                kind=item.kind,
                label=item.label[:200],
                text=item.text[:MAX_EVIDENCE_CHARS],
                insight_id=item.insight_id,
                action_item_id=item.action_item_id,
                source_id=item.source_id,
                source_kind=item.source_kind,
                vod_seconds=item.vod_seconds,
                score=item.score,
            )
            for item in result.evidence
        ],
        strong=result.strong,
        resolved=AskResolvedOut(
            player_name=result.resolved.player_name,
            opponent_name=result.resolved.opponent_name,
            file_label=result.resolved.file_label,
        ),
        cache_key=key,
        cached_answer=ask_usage.cached_answer(db, member, key) if key and result.evidence else None,
        ai_quota=quota_out(ask_usage.quota(db, member)),
        scope=AskScopeOut(
            player_id=result.resolved.player_id,
            opponent_id=result.resolved.opponent_id,
            file_id=result.resolved.file_id,
        ),
        history=[AskHistoryOut(**turn) for turn in history],
    )


@router.get("/quota", response_model=AiQuotaOut)
def ask_quota(member: CurrentMember, db: Session = Depends(get_db)) -> AiQuotaOut:
    return quota_out(ask_usage.quota(db, member))


@router.post("/quota/claim", response_model=AskClaimOut)
def ask_quota_claim(member: CurrentMember, db: Session = Depends(get_db)) -> AskClaimOut:
    """Take one of today's AI questions before calling the model."""
    claim_id, quota = ask_usage.claim(db, member)
    return AskClaimOut(claim_id=claim_id, ai_quota=quota_out(quota))


@router.post("/quota/{claim_id}/confirm", response_model=AiQuotaOut)
def ask_quota_confirm(claim_id: uuid.UUID, member: CurrentMember, db: Session = Depends(get_db)) -> AiQuotaOut:
    """The model answered: the claimed question counts."""
    ask_usage.confirm(db, member, claim_id)
    return quota_out(ask_usage.quota(db, member))


@router.post("/quota/{claim_id}/release", status_code=204)
def ask_quota_release(claim_id: uuid.UUID, member: CurrentMember, db: Session = Depends(get_db)) -> Response:
    """The provider failed: give the claimed question back."""
    ask_usage.release(db, member, claim_id)
    return Response(status_code=204)


@router.put("/cache/{cache_key}", status_code=204)
def ask_cache_store(
    cache_key: CacheKey, payload: AskCacheIn, member: CurrentMember, db: Session = Depends(get_db)
) -> Response:
    """Keep a model answer for this member. Keys are per member, so it reaches nobody else."""
    ask_usage.store_answer(db, member, cache_key, payload.answer)
    return Response(status_code=204)


@router.get("/chat", response_model=AskChatOut)
def ask_chat_latest(member: CurrentMember, db: Session = Depends(get_db)) -> AskChatOut:
    """The member's latest chat, oldest turn first. Chats are private to the member."""
    chat_id, turns = ask_chat.latest_chat(db, member)
    return AskChatOut(chat_id=chat_id, turns=[AskTurnOut.model_validate(turn) for turn in turns])


@router.post("/chat/turns", response_model=AskTurnOut, status_code=201)
def ask_chat_save(payload: AskTurnIn, member: CurrentMember, db: Session = Depends(get_db)) -> AskTurnOut:
    """Save an answered question to the member's chat (called by the Next.js Ask route)."""
    scope = payload.scope or AskScopeOut()
    turn = ask_chat.save_turn(
        db, member, payload.chat_id, payload.question, payload.kind, payload.answer,
        Scope(scope.player_id, scope.opponent_id, scope.file_id),
    )
    if turn is None:
        raise HTTPException(status_code=413, detail="That answer is too long to save.")
    return AskTurnOut.model_validate(turn)
