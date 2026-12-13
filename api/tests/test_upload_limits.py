import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import models as m
from app.config import get_settings
from tests.conftest import DEV_TEAM_ID
from tests.test_uploads import quick_hash

MB = 1024**2


def init(client: TestClient, size: int, name: str = "scrim.mp4"):
    return client.post(
        "/uploads/init",
        json={"filename": name, "size_bytes": size, "mime": "", "quick_hash": quick_hash(name.encode() + str(size).encode())},
    )


def add_source(db: Session, size: int, key: str, status: str = "ready") -> None:
    db.add(
        m.Source(
            id=uuid.uuid4(), team_id=DEV_TEAM_ID, kind="vod", filename="x.mp4", object_key=key,
            size_bytes=size, status=status,
        )
    )
    db.commit()


def test_files_over_500_mb_are_refused(client: TestClient) -> None:
    response = init(client, 501 * MB)
    assert response.status_code == 413
    assert response.json()["detail"] == "Files can be up to 500 MB. This one is 501 MB."
    assert init(client, 500 * MB).status_code == 200


def test_a_team_stops_at_2_gb(client: TestClient, db_session: Session) -> None:
    add_source(db_session, int(1.8 * 1024 * MB), "sources/old/original.mp4")
    response = init(client, 300 * MB)
    assert response.status_code == 413
    assert response.json()["detail"] == "Your team has used 1.8 GB of its 2.0 GB. This file doesn't fit."
    assert init(client, 100 * MB).status_code == 200


@pytest.mark.parametrize(
    ("key", "status"), [("template/scrim.mp4", "ready"), ("seed/scrim.mp4", "ready"), ("sources/a/original.mp4", "failed")]
)
def test_template_seed_and_failed_files_do_not_count(
    client: TestClient, db_session: Session, key: str, status: str
) -> None:
    add_source(db_session, 1900 * MB, key, status)
    assert init(client, 400 * MB).status_code == 200


def test_limits_come_from_settings(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "max_file_mb", 1)
    assert init(client, 2 * MB).status_code == 413
