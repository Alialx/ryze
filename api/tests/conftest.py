import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.auth import current_user_id
from app.config import get_settings
from app.db import get_db, get_engine
from app.main import app
from app.models import Membership
from app.pipeline import runner
from seed.seed import seed, stable_id

DEV_TEAM_ID = stable_id("team", "ryze")


@pytest.fixture(autouse=True)
def test_settings(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Path:
    """Every test uses stubs and local storage in a temp folder, whatever .env says."""
    settings = get_settings()
    root = tmp_path / "storage"
    monkeypatch.setattr(settings, "use_stubs", True)
    monkeypatch.setattr(settings, "stub_stage_seconds", 0)
    monkeypatch.setattr(settings, "storage_backend", "local")
    monkeypatch.setattr(settings, "storage_dir", str(root))
    return root


@pytest.fixture
def db_session() -> Iterator[Session]:
    """A session inside a transaction that is always rolled back, so tests never change real data.

    Skips when DATABASE_URL is not set. When it is set but the database cannot be
    reached, the test fails, so a broken connection is never hidden.
    """
    if not get_settings().database_url:
        pytest.skip("DATABASE_URL is not set")

    connection = get_engine().connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()


@pytest.fixture
def client(db_session: Session, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    """A coach of the dev team, using the rolled-back test session with seed data loaded."""
    seed(db_session)
    user_id = uuid.uuid4()
    db_session.add(Membership(id=uuid.uuid4(), user_id=user_id, team_id=DEV_TEAM_ID, role="coach"))
    db_session.commit()
    app.dependency_overrides[current_user_id] = lambda: user_id
    app.dependency_overrides[get_db] = lambda: db_session

    @contextmanager
    def test_session() -> Iterator[Session]:
        yield db_session  # the pipeline shares the rolled-back session; it isn't closed

    monkeypatch.setattr(runner, "open_session", test_session)
    try:
        yield TestClient(app, headers={"X-Ryze-Role": "coach"})
    finally:
        app.dependency_overrides.clear()
