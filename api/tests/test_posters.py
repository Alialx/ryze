"""Each VOD's thumbnail: made once, saved, and served with the list."""

import shutil
import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Source
from app.pipeline import posters, stages
from app.services.storage import LocalStorage, original_key
from tests.conftest import DEV_TEAM_ID
from tests.test_pipeline import source_row, upload

pytestmark = pytest.mark.skipif(
    not (shutil.which("ffmpeg") and shutil.which("ffprobe")), reason="ffmpeg is not installed"
)


@pytest.fixture(autouse=True)
def nothing_tried(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(posters, "_tried", set())


@pytest.fixture
def video(tmp_path: Path) -> bytes:
    path = tmp_path / "scrim.mp4"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=duration=10:size=1280x720:rate=5", str(path)],
        check=True,
    )
    return path.read_bytes()


@pytest.fixture
def made(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """Counts how often ffmpeg makes a thumbnail."""
    calls: list[str] = []
    write = stages.write_poster

    def counting(media: str, duration: float, picture: Path) -> bool:
        calls.append(media)
        return write(media, duration, picture)

    monkeypatch.setattr(stages, "write_poster", counting)
    return calls


def listed(client: TestClient, source_id) -> dict:
    return next(v for v in client.get("/vods").json() if v["id"] == str(source_id))


def test_a_stored_vod_gets_a_thumbnail_once(client: TestClient, client_as, video: bytes, made: list[str]) -> None:
    source_id = upload(client, video, "scrim.mp4", process=False).json()["id"]
    assert len(made) == 1
    vod = listed(client, source_id)
    picture = client.get(vod["thumbnail_url"])
    assert picture.status_code == 200 and picture.content.startswith(b"\xff\xd8\xff")
    assert len(picture.content) < 200_000
    # The same address again, so the browser doesn't load it again
    assert listed(client_as("player"), source_id)["thumbnail_url"] == vod["thumbnail_url"]
    assert len(made) == 1


def test_an_older_vod_gets_one_when_it_is_listed(
    client: TestClient, db_session: Session, video: bytes, made: list[str], tmp_path: Path, test_settings: Path
) -> None:
    # The saved length is wrong, as the template team's can be
    source = Source(
        team_id=DEV_TEAM_ID, kind="vod", filename="old.mp4", object_key="", status="ready", duration_seconds=2040
    )
    db_session.add(source)
    db_session.flush()
    source.object_key = original_key(source.id, "mp4")
    db_session.commit()
    file = tmp_path / "old.mp4"
    file.write_bytes(video)
    LocalStorage(test_settings).upload_file(file, source.object_key, "video/mp4")
    assert listed(client, source.id)["thumbnail_url"] is None
    assert listed(client, source.id)["thumbnail_url"] is not None
    assert len(made) == 1


def test_a_file_that_is_not_a_video_is_tried_once(
    client: TestClient, db_session: Session, made: list[str], tmp_path: Path
) -> None:
    secret = tmp_path / "secret.ts"
    playlist = f"#EXTM3U\n#EXT-X-TARGETDURATION:5\n#EXTINF:5,\n{secret.as_posix()}\n#EXT-X-ENDLIST\n".encode()
    source_id = upload(client, playlist, "fake.mp4", process=False).json()["id"]
    for _ in range(3):
        assert listed(client, source_id)["thumbnail_url"] is None
    assert len(made) <= 4  # after the upload and once from the list, each at two moments
    assert source_row(db_session, source_id).status == "stored"  # it can still be opened


def test_uploading_a_failed_file_again_makes_a_new_thumbnail(
    client: TestClient, db_session: Session, video: bytes, made: list[str]
) -> None:
    source_id = upload(client, video, "scrim.mp4", process=False).json()["id"]
    source = source_row(db_session, source_id)
    source.status, source.stage = "failed", "transcribe"
    db_session.commit()
    upload(client, video, "scrim.mp4", process=False)
    assert len(made) == 2 and listed(client, source_id)["thumbnail_url"]
