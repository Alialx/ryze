import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Source
from app.services.storage import LocalStorage, original_key, review_key
from tests.conftest import DEV_TEAM_ID


@pytest.fixture
def vod(client: TestClient, db_session: Session, test_settings: Path) -> Source:
    source_id = uuid.uuid4()
    key = original_key(source_id, "mp4")
    source = Source(
        id=source_id,
        team_id=DEV_TEAM_ID,
        kind="vod",
        filename="scrim.mp4",
        object_key=key,
        status="ready",
    )
    db_session.add(source)
    db_session.commit()
    path = test_settings / key
    path.parent.mkdir(parents=True)
    path.write_bytes(b"0123456789")
    return source


def test_playback_falls_back_to_the_original(client: TestClient, vod: Source) -> None:
    body = client.get(f"/vods/{vod.id}/playback").json()
    assert body["expires_in"] == 3600
    assert client.get(body["url"]).content == b"0123456789"


def test_playback_prefers_the_review_copy(
    client: TestClient, vod: Source, db_session: Session, test_settings: Path, tmp_path: Path
) -> None:
    review = tmp_path / "review.mp4"
    review.write_bytes(b"review")
    vod.review_key = review_key(vod.id)
    db_session.commit()
    LocalStorage(test_settings).upload_file(review, vod.review_key, "video/mp4")
    url = client.get(f"/vods/{vod.id}/playback").json()["url"]
    assert client.get(url).content == b"review"


def test_seeking_uses_range_requests(client: TestClient, vod: Source) -> None:
    url = client.get(f"/vods/{vod.id}/playback").json()["url"]
    response = client.get(url, headers={"Range": "bytes=2-4"})
    assert response.status_code == 206
    assert response.content == b"234"
    assert response.headers["content-range"] == "bytes 2-4/10"


def test_playback_not_found(client: TestClient, vod: Source, db_session: Session) -> None:
    assert client.get(f"/vods/{uuid.uuid4()}/playback").status_code == 404
    # Seeded VODs have no real file.
    seeded = db_session.query(Source).filter(Source.team_id == DEV_TEAM_ID, Source.filename == "scrim-team-alpha-g2.mp4").one()
    response = client.get(f"/vods/{seeded.id}/playback")
    assert response.status_code == 404
    assert response.json()["detail"] == "This VOD has no video file"


def test_local_files_are_off_with_r2(
    client: TestClient, vod: Source, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "storage_backend", "r2")
    assert client.get(f"/files/{vod.object_key}").status_code == 404
    assert client.get(f"/vods/{vod.id}/playback").status_code == 404
