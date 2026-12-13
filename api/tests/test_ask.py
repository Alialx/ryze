import uuid

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from seed.seed import stable_id
from tests.conftest import DEV_TEAM_ID
from tests.test_permissions import PLAYER, player  # noqa: F401  (fixture)


def test_ask_returns_the_stub_answer_with_two_citations(client: TestClient) -> None:
    body = client.post("/ask", json={"question": "What did we note about Team Alpha?"}).json()
    assert body["answer"].startswith("This is a placeholder answer")
    assert len(body["citations"]) == 2
    for citation in body["citations"]:
        assert set(citation) == {"insight_id", "source_id", "source_kind", "label", "vod_seconds"}


def test_players_are_only_cited_insights_they_may_see(
    player: TestClient, db_session: Session  # noqa: F811
) -> None:
    for n in range(3):
        db_session.add(
            m.Insight(
                id=uuid.uuid4(), team_id=DEV_TEAM_ID, source_id=stable_id("source", "vod_alpha_g2"),
                text=f"Quokkaword secret {n}", status="approved", visibility="staff_only",
            )
        )
    db_session.commit()
    coach = player.post("/ask", json={"question": "quokkaword"}).json()
    assert all(c["label"].startswith("Quokkaword") for c in coach["citations"])
    cited = player.post("/ask", json={"question": "quokkaword"}, headers=PLAYER).json()["citations"]
    ids = [uuid.UUID(c["insight_id"]) for c in cited]
    rows = db_session.scalars(select(m.Insight).where(m.Insight.id.in_(ids))).all()
    assert rows and all(i.visibility == "team" and i.status == "approved" for i in rows)


def test_empty_questions_are_refused(client: TestClient) -> None:
    assert client.post("/ask", json={"question": ""}).status_code == 422
