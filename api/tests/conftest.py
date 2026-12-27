import uuid
from collections.abc import Callable, Iterator
from concurrent.futures import Executor
from contextlib import contextmanager
from pathlib import Path

import pytest
from fastapi import Header
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.auth import current_user_id, optional_user_id
from app.config import get_settings
from app.db import get_db, get_engine
from app.main import app
from app.models import MEMBER_ROLES, TeamMember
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
    monkeypatch.setattr(settings, "patch_notes_enabled", False)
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


class InlineExecutor(Executor):
    """Runs each job at once, in the test's own thread."""

    def submit(self, fn, /, *args, **kwargs):
        fn(*args, **kwargs)


@pytest.fixture
def client_as(db_session: Session, monkeypatch: pytest.MonkeyPatch) -> Iterator[Callable[[str], TestClient]]:
    """Create a test client whose server-side membership has the requested role."""
    seed(db_session)
    app.dependency_overrides[get_db] = lambda: db_session

    def test_user_id(authorization: str | None = Header(default=None)) -> uuid.UUID:
        return uuid.UUID((authorization or "").removeprefix("Bearer test-"))

    app.dependency_overrides[current_user_id] = test_user_id

    def test_optional_user_id(authorization: str | None = Header(default=None)) -> uuid.UUID | None:
        return test_user_id(authorization) if authorization else None

    app.dependency_overrides[optional_user_id] = test_optional_user_id

    @contextmanager
    def test_session() -> Iterator[Session]:
        yield db_session  # the pipeline shares the rolled-back session; it isn't closed

    monkeypatch.setattr(runner, "open_session", test_session)
    monkeypatch.setattr(runner, "media_jobs", InlineExecutor())

    def make_client(role: str) -> TestClient:
        if role not in MEMBER_ROLES:
            raise ValueError(f"Unknown member role: {role}")
        user_id = uuid.uuid4()
        db_session.add(
            TeamMember(
                id=uuid.uuid4(),
                user_id=user_id,
                team_id=DEV_TEAM_ID,
                role=role,
                display_name={
                    "head_coach": "Head coach",
                    "coach": "Coach",
                    "analyst": "Analyst",
                    "player": "Player Jungle",
                }[role],
                avatar_url="/avatars/a1.svg",
                player_id=stable_id("player", "jungle") if role == "player" else None,
            )
        )
        db_session.commit()
        return TestClient(app, headers={"Authorization": f"Bearer test-{user_id}"})

    try:
        yield make_client
    finally:
        app.dependency_overrides.clear()


@pytest.fixture
def client(client_as) -> TestClient:
    """A head coach of the dev team, using the rolled-back test session."""
    return client_as("head_coach")
