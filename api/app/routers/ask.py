"""Ask Ryze. Until Step 9 this is the brief's stub: a fixed answer citing 2 insights.

The citations come from insights the asker may see, so a player never gets a
staff-only or unapproved card, even from the stub.
"""

from fastapi import APIRouter, Depends
from sqlalchemy import case, or_, select
from sqlalchemy.orm import Session

from app.auth import CurrentMember
from app.db import get_db
from app.models import Insight, Source
from app.permissions import visible_insights
from app.routers.search import contains
from app.schemas import AskIn, AskOut, CitationOut

router = APIRouter(tags=["ask"])

STUB_ANSWER = (
    "This is a placeholder answer while Ryze's AI is being built. "
    "These notes look related to your question:"
)


@router.post("/ask", response_model=AskOut)
def ask(payload: AskIn, member: CurrentMember, db: Session = Depends(get_db)) -> AskOut:
    # Prefer insights that share a word with the question, then the newest approved ones.
    words = [w for w in payload.question.lower().split() if len(w) > 3][:8]
    matches = or_(*(Insight.text.ilike(contains(w)) for w in words)) if words else None
    order = [case((matches, 0), else_=1)] if matches is not None else []
    rows = db.execute(
        visible_insights(select(Insight, Source.kind), member)
        .join(Source, Source.id == Insight.source_id)
        .order_by(*order, case((Insight.status == "approved", 0), else_=1), Insight.created_at.desc())
        .limit(2)
    ).all()
    if not rows:
        return AskOut(answer="Ryze doesn't have any notes to answer from yet.", citations=[])
    return AskOut(
        answer=STUB_ANSWER,
        citations=[
            CitationOut(
                insight_id=insight.id,
                source_id=insight.source_id,
                source_kind=kind,
                label=insight.summary or insight.text[:80],
                vod_seconds=insight.vod_seconds,
            )
            for insight, kind in rows
        ],
    )
