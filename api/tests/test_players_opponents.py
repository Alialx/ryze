from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.db import get_db
from app.main import app
from seed.seed import seed


@pytest.fixture
def client(db_session: Session) -> Iterator[TestClient]:
    """A test client whose requests use the rolled-back test session, with seed data loaded."""
    seed(db_session)
    app.dependency_overrides[get_db] = lambda: db_session
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


def test_players_are_listed_in_lane_order(client: TestClient) -> None:
    response = client.get("/players")
    assert response.status_code == 200
    players = response.json()
    assert [p["role"] for p in players] == ["top", "jungle", "mid", "bot", "support"]
    assert players[0]["ign"] == "Player Top"
    assert set(players[0]) == {"id", "ign", "role"}


def test_opponents_are_listed_by_name(client: TestClient) -> None:
    response = client.get("/opponents")
    assert response.status_code == 200
    assert [o["name"] for o in response.json()] == ["Team Alpha", "Team Bravo", "Team Charlie"]


def test_cors_allows_the_web_app(client: TestClient) -> None:
    response = client.get("/health", headers={"Origin": "http://localhost:3000"})
    assert response.headers.get("access-control-allow-origin") == "http://localhost:3000"
