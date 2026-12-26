import hashlib
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Source
from app.routers import uploads
from app.services.storage import PART_SIZE, PART_URL_SECONDS, LocalStorage, StorageError, signed_url


@pytest.fixture(autouse=True)
def no_processing(monkeypatch: pytest.MonkeyPatch) -> None:
    """These tests are about uploading, so completed files stay queued instead of processing."""
    monkeypatch.setattr("app.routers.uploads.start_pipeline", lambda source_id, kind: None)


def quick_hash(content: bytes) -> str:
    """The same hash the browser computes: size, first 8 MB, last 8 MB."""
    eight_mb = 8 * 1024 * 1024
    data = str(len(content)).encode() + content[:eight_mb] + content[-eight_mb:]
    return hashlib.sha256(data).hexdigest()


def init(
    client: TestClient,
    content: bytes,
    filename: str = "scrim.mp4",
    mime: str = "video/mp4",
    *,
    title: str | None = None,
    description: str | None = None,
    tags: list[str] | None = None,
):
    body = {
        "filename": filename,
        "size_bytes": len(content),
        "mime": mime,
        "quick_hash": quick_hash(content),
    }
    if title is not None:
        body["title"] = title
    if description is not None:
        body["description"] = description
    if tags is not None:
        body["tags"] = tags
    return client.post(
        "/uploads/init",
        json=body,
    )


def put_parts(client: TestClient, upload: dict, content: bytes) -> list[dict]:
    parts = []
    for part in upload["parts"]:
        start = (part["part_number"] - 1) * upload["part_size"]
        response = client.put(part["url"], content=content[start : start + upload["part_size"]])
        assert response.status_code == 200, response.text
        parts.append({"part_number": part["part_number"], "etag": response.headers["etag"]})
    return parts


def complete(client: TestClient, upload: dict, parts: list[dict], process: bool = True):
    return client.post(
        "/uploads/complete",
        json={"source_id": upload["source"]["id"], "parts": parts, "process": process},
    )


def stored_files(root: Path) -> list[Path]:
    return [p for p in root.rglob("*") if p.is_file()]


def test_upload_in_two_parts(client: TestClient, db_session: Session, test_settings: Path) -> None:
    content = b"a" * PART_SIZE + b"the second part"
    upload = init(client, content).json()
    assert upload["duplicate"] is False
    assert upload["part_size"] == PART_SIZE
    assert [p["part_number"] for p in upload["parts"]] == [1, 2]
    assert upload["source"]["status"] == "uploading"
    assert upload["source"]["kind"] == "vod"

    # Parts can finish in any order.
    response = complete(client, upload, put_parts(client, upload, content)[::-1])
    assert response.status_code == 200
    assert response.json()["status"] == "queued"

    source = db_session.get(Source, uuid.UUID(upload["source"]["id"]))
    assert source is not None
    assert source.object_key == f"sources/{source.id}/original.mp4"
    assert source.storage_backend == "local"
    assert source.upload_id is None
    # Only the joined file is left, with no parts behind it.
    assert stored_files(test_settings) == [test_settings / source.object_key]
    assert (test_settings / source.object_key).read_bytes() == content


def test_storage_mime_comes_from_the_allowed_extension(
    client: TestClient, db_session: Session
) -> None:
    content = b"notes"
    upload = init(client, content, filename="notes.md", mime="text/html").json()
    response = complete(client, upload, put_parts(client, upload, content))
    assert response.status_code == 200
    assert response.json()["mime"] == "text/markdown"
    source = db_session.get(Source, uuid.UUID(upload["source"]["id"]))
    assert source.mime == "text/markdown"


@pytest.mark.parametrize("role", ["analyst", "player"])
def test_non_coaches_cannot_disable_processing(client_as, role: str) -> None:
    member = client_as(role)
    content = f"{role} notes".encode()
    upload = init(member, content, filename="notes.md").json()
    parts = put_parts(member, upload, content)
    rejected = complete(member, upload, parts, process=False)
    assert rejected.status_code == 403
    assert complete(member, upload, parts).status_code == 200


def test_analyst_duplicate_ownership_uses_user_id(client_as, db_session: Session) -> None:
    first = client_as("analyst")
    second = client_as("analyst")
    content = b"identical analyst notes"
    upload = init(first, content, filename="notes.md").json()
    assert complete(first, upload, put_parts(first, upload, content)).status_code == 200
    source = db_session.get(Source, uuid.UUID(upload["source"]["id"]))
    assert source.uploaded_by == "Analyst"
    assert source.uploaded_by_user_id is not None

    duplicate = init(second, content, filename="notes.md")
    assert duplicate.status_code == 409


def test_completing_twice_is_harmless(client: TestClient) -> None:
    upload = init(client, b"video").json()
    parts = put_parts(client, upload, b"video")
    assert complete(client, upload, parts).status_code == 200
    again = complete(client, upload, parts)
    assert again.status_code == 200
    assert again.json()["status"] == "queued"


def test_duplicate_returns_the_existing_source(client: TestClient, db_session: Session) -> None:
    first = init(client, b"video").json()
    complete(client, first, put_parts(client, first, b"video"))
    before = db_session.scalar(select(func.count()).select_from(Source))

    second = init(client, b"video", filename="renamed.mp4").json()
    assert second["duplicate"] is True
    assert second["source"]["id"] == first["source"]["id"]
    assert second["source"]["filename"] == "scrim.mp4"
    assert second["upload_id"] is None and second["parts"] == []
    assert db_session.scalar(select(func.count()).select_from(Source)) == before


def test_metadata_is_saved_with_a_stored_upload(client: TestClient, db_session: Session) -> None:
    content = b"review notes"
    upload = init(
        client,
        content,
        filename="review.md",
        mime="text/markdown",
        title="Final review",
        description="Notes from the last scrim",
        tags=["scrim", "review"],
    ).json()

    response = complete(client, upload, put_parts(client, upload, content), process=False)
    assert response.status_code == 200
    assert response.json()["status"] == "stored"
    assert response.json()["title"] == "Final review"
    assert response.json()["description"] == "Notes from the last scrim"
    assert response.json()["tags"] == ["scrim", "review"]

    source = db_session.get(Source, uuid.UUID(upload["source"]["id"]))
    assert source is not None
    assert (source.title, source.description, source.tags) == (
        "Final review",
        "Notes from the last scrim",
        ["scrim", "review"],
    )


def test_duplicate_upload_updates_existing_metadata(client: TestClient) -> None:
    content = b"same notes"
    first = init(client, content, filename="notes.md", mime="text/markdown", title="Old title").json()
    complete(client, first, put_parts(client, first, content), process=False)

    duplicate = init(
        client,
        content,
        filename="renamed.md",
        mime="text/markdown",
        title="New title",
        description="Updated context",
        tags=["updated"],
    ).json()

    assert duplicate["duplicate"] is True
    assert duplicate["source"]["id"] == first["source"]["id"]
    assert duplicate["source"]["title"] == "New title"
    assert duplicate["source"]["description"] == "Updated context"
    assert duplicate["source"]["tags"] == ["updated"]


def test_abort_then_retry(client: TestClient, test_settings: Path) -> None:
    upload = init(client, b"video").json()
    parts = put_parts(client, upload, b"video")
    source_id = upload["source"]["id"]

    aborted = client.post("/uploads/abort", json={"source_id": source_id})
    assert aborted.status_code == 200
    assert aborted.json()["status"] == "failed"
    assert aborted.json()["error"] == "Upload cancelled"
    assert stored_files(test_settings) == []
    assert complete(client, upload, parts).status_code == 409
    assert client.put(upload["parts"][0]["url"], content=b"video").status_code == 409

    # The same file can be uploaded again, on the same source.
    retry = init(client, b"video").json()
    assert retry["duplicate"] is False
    assert retry["source"]["id"] == source_id
    assert retry["source"]["error"] is None
    assert complete(client, retry, put_parts(client, retry, b"video")).json()["status"] == "queued"


def test_abandoned_upload_restarts(client: TestClient) -> None:
    first = init(client, b"video").json()
    second = init(client, b"video").json()
    assert second["duplicate"] is False
    assert second["source"]["id"] == first["source"]["id"]
    assert second["upload_id"] != first["upload_id"]


def started(db: Session, upload: dict, days_ago: float) -> Source:
    """The upload's row, as if it had been started that long ago."""
    source = db.get(Source, uuid.UUID(upload["source"]["id"]))
    source.created_at = datetime.now(UTC) - timedelta(days=days_ago)
    db.commit()
    return source


def test_abandoned_uploads_are_cleared(client: TestClient, db_session: Session, test_settings: Path) -> None:
    old, recent, done = ([name * 20, f"{name}.mp4"] for name in ("old", "recent", "done"))
    rows = {}
    for (content, filename), days in ((old, 1.1), (recent, 0.9), (done, 30)):
        upload = init(client, content.encode(), filename=filename).json()
        parts = put_parts(client, upload, content.encode())
        if filename == "done.mp4":
            assert complete(client, upload, parts).status_code == 200
        rows[filename] = started(db_session, upload, days)
    assert len(stored_files(test_settings)) == 3

    assert uploads.clear_abandoned(db_session) == 1
    assert [rows[name].status for name in ("old.mp4", "recent.mp4", "done.mp4")] == ["failed", "uploading", "queued"]
    assert rows["old.mp4"].error == "This upload never finished. Upload the file again."
    left = stored_files(test_settings)
    assert len(left) == 2 and test_settings / rows["done.mp4"].object_key in left
    assert uploads.clear_abandoned(db_session) == 0
    # The same file can be uploaded again
    assert init(client, old[0].encode(), filename="old.mp4").json()["duplicate"] is False


def test_an_old_file_being_uploaded_again_is_not_abandoned(client: TestClient, db_session: Session) -> None:
    content = b"from last week"
    source = started(db_session, init(client, content).json(), 7)
    again = init(client, content).json()
    assert again["source"]["id"] == str(source.id)
    assert uploads.clear_abandoned(db_session) == 0
    assert complete(client, again, put_parts(client, again, content)).status_code == 200


def test_abandoned_uploads_wait_when_storage_fails_or_is_another_one(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    source = started(db_session, init(client, b"stuck").json(), 2)

    def broken(*_args) -> None:
        raise StorageError("no connection")

    with monkeypatch.context() as patch:
        patch.setattr(LocalStorage, "abort_upload", broken)
        assert uploads.clear_abandoned(db_session) == 0
    source.storage_backend = "r2"
    db_session.commit()
    assert uploads.clear_abandoned(db_session) == 0
    assert source.status == "uploading"


def test_nobody_can_still_be_uploading_when_an_upload_counts_as_abandoned() -> None:
    assert uploads.ABANDONED_AFTER.total_seconds() > PART_URL_SECONDS


def test_abort_after_complete_is_refused(client: TestClient) -> None:
    upload = init(client, b"video").json()
    complete(client, upload, put_parts(client, upload, b"video"))
    response = client.post("/uploads/abort", json={"source_id": upload["source"]["id"]})
    assert response.status_code == 409


def test_bad_parts_are_refused_and_can_be_fixed(client: TestClient) -> None:
    content = b"a" * PART_SIZE + b"b"
    upload = init(client, content).json()
    parts = put_parts(client, upload, content)

    assert complete(client, upload, parts[:1]).status_code == 400
    wrong = [parts[0], {"part_number": 2, "etag": '"wrong"'}]
    assert complete(client, upload, wrong).status_code == 400
    assert complete(client, upload, parts).status_code == 200


def test_wrong_size_fails_the_source(client: TestClient, test_settings: Path) -> None:
    upload = init(client, b"video").json()
    parts = put_parts(client, upload, b"vid")
    assert complete(client, upload, parts).status_code == 400
    assert stored_files(test_settings) == []
    assert init(client, b"video").json()["duplicate"] is False


def test_local_part_limits(client: TestClient) -> None:
    upload = init(client, b"video").json()
    url = upload["parts"][0]["url"]
    assert client.put(url, content=b"a" * (PART_SIZE + 1)).status_code == 413
    path = f"/uploads/{upload['source']['id']}/parts"
    assert client.put(signed_url(f"{path}/2", 60), content=b"a").status_code == 400
    assert client.put(f"{path}/1", content=b"a").status_code == 403
    unknown = signed_url(f"/uploads/{uuid.uuid4()}/parts/1", 60)
    assert client.put(unknown, content=b"a").status_code == 404


@pytest.mark.parametrize(
    ("filename", "kind", "mime"),
    [("debrief.m4a", "audio", "audio/mp4"), ("Notes.MD", "note", "text/markdown")],
)
def test_kind_and_mime_come_from_the_extension(
    client: TestClient, filename: str, kind: str, mime: str
) -> None:
    source = init(client, b"content", filename=filename, mime="").json()["source"]
    assert (source["kind"], source["mime"]) == (kind, mime)


def test_invalid_requests(client: TestClient) -> None:
    assert init(client, b"x", filename="tool.exe").status_code == 415
    assert init(client, b"x", filename="no-extension").status_code == 415
    assert init(client, b"").status_code == 422
    missing = {"source_id": str(uuid.uuid4())}
    assert client.post("/uploads/abort", json=missing).status_code == 404


def test_r2_without_keys_explains_itself(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "storage_backend", "r2")
    monkeypatch.setattr(get_settings(), "r2_bucket", "")
    response = init(client, b"video")
    assert response.status_code == 502
    assert "R2_BUCKET" in response.json()["detail"]


def test_browser_can_read_the_etag(client: TestClient) -> None:
    upload = init(client, b"video").json()
    response = client.put(
        upload["parts"][0]["url"], content=b"video", headers={"Origin": "http://localhost:3000"}
    )
    assert response.headers["access-control-expose-headers"] == "ETag"
