from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db, get_engine
from app.main import app
from seed.seed import seed


@pytest.fixture(autouse=True)
def test_settings(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Path:
    """Every test uses stubs and local storage in a temp folder, whatever .env says."""
    settings = get_settings()
    root = tmp_path / "storage"
    monkeypatch.setattr(settings, "use_stubs", True)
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
def client(db_session: Session) -> Iterator[TestClient]:
    """A test client whose requests use the rolled-back test session, with seed data loaded."""
    seed(db_session)
    app.dependency_overrides[get_db] = lambda: db_session
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
