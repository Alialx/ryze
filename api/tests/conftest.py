from collections.abc import Iterator

import pytest
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_engine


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
