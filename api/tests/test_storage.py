import uuid
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest
from botocore.stub import Stubber
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app
from app.routers import storage as storage_router
from app.services.storage import (
    InvalidPartsError,
    LocalStorage,
    R2Storage,
    StorageError,
    get_storage,
    signed_url,
)

KEY = "sources/abc/original.mp4"


@pytest.fixture
def r2(monkeypatch: pytest.MonkeyPatch) -> R2Storage:
    """R2Storage with made-up keys. Signing is offline, and other calls are stubbed."""
    settings = get_settings()
    monkeypatch.setattr(settings, "storage_backend", "r2")
    monkeypatch.setattr(settings, "r2_account_id", "test-account")
    monkeypatch.setattr(settings, "r2_access_key_id", "test-key")
    monkeypatch.setattr(settings, "r2_secret_access_key", "test-secret")
    monkeypatch.setattr(settings, "r2_bucket", "test-bucket")
    storage = get_storage()
    assert isinstance(storage, R2Storage)
    return storage


def test_local_files_and_usage(tmp_path: Path) -> None:
    storage = LocalStorage(tmp_path / "storage")
    assert storage.usage_bytes() == 0
    original = tmp_path / "in.mp4"
    original.write_bytes(b"12345")
    storage.upload_file(original, KEY, "video/mp4")
    assert storage.size(KEY) == 5
    assert storage.usage_bytes() == 5
    storage.download_file(KEY, tmp_path / "out.mp4")
    assert (tmp_path / "out.mp4").read_bytes() == b"12345"
    storage.delete(KEY)
    storage.delete(KEY)
    assert storage.size(KEY) is None
    storage.upload_bytes(b"picture", "boards/a/b.png", "image/png")
    assert storage.path("boards/a/b.png").read_bytes() == b"picture"


def test_r2_stores_pictures_from_memory(r2: R2Storage) -> None:
    with Stubber(r2.client) as stub:
        expected = {"Bucket": "test-bucket", "Key": "boards/a/b.png", "Body": b"picture", "ContentType": "image/png"}
        stub.add_response("put_object", {}, expected)
        r2.upload_bytes(b"picture", "boards/a/b.png", "image/png")
        stub.assert_no_pending_responses()


@pytest.mark.parametrize("key", ["../secret", "sources/../../secret", ".uploads/x", "C:/x", "/x"])
def test_local_keys_stay_inside_storage(tmp_path: Path, key: str) -> None:
    with pytest.raises(StorageError):
        LocalStorage(tmp_path / "storage").path(key)


def test_files_route_hides_everything_else(test_settings: Path) -> None:
    test_settings.mkdir()
    (test_settings / "private.txt").write_text("private")
    client = TestClient(app)
    assert client.get(signed_url("/files/private.txt", 60)).status_code == 404
    escaping = signed_url("/files/sources/../private.txt", 60).replace("..", "%2E%2E")
    assert client.get(escaping).status_code == 404


def test_files_need_a_valid_signature(test_settings: Path) -> None:
    file = test_settings / KEY
    file.parent.mkdir(parents=True)
    file.write_bytes(b"video")
    client = TestClient(app)
    good = LocalStorage(test_settings).get_url(KEY)
    assert client.get(good).content == b"video"
    assert client.get(f"/files/{KEY}").status_code == 403
    assert client.get(good.replace("abc", "abd")).status_code == 403
    assert client.get(signed_url(f"/files/{KEY}", -1)).status_code == 403


def test_usage_endpoint_warns_at_80_percent(
    client: TestClient, test_settings: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    file = test_settings / KEY
    file.parent.mkdir(parents=True)
    monkeypatch.setattr(storage_router, "FREE_TIER_BYTES", 100)

    file.write_bytes(b"a" * 79)
    assert client.get("/storage/usage").json() == {
        "backend": "local",
        "used_bytes": 79,
        "limit_bytes": 100,
        "warning": False,
    }
    file.write_bytes(b"a" * 80)
    assert client.get("/storage/usage").json()["warning"] is True


def test_r2_part_urls_are_presigned(r2: R2Storage) -> None:
    url = urlsplit(r2.part_url(uuid.uuid4(), KEY, "upload-1", 3))
    query = parse_qs(url.query)
    assert url.netloc == "test-account.r2.cloudflarestorage.com"
    assert url.path == f"/test-bucket/{KEY}"
    assert query["partNumber"] == ["3"]
    assert query["uploadId"] == ["upload-1"]
    assert query["X-Amz-Expires"] == ["43200"]
    # The browser sends only the bytes, so nothing but the host may be signed.
    assert query["X-Amz-SignedHeaders"] == ["host"]
    assert not any("checksum" in name.lower() for name in query)


def test_r2_playback_url_lasts_an_hour(r2: R2Storage) -> None:
    query = parse_qs(urlsplit(r2.get_url(KEY)).query)
    assert query["X-Amz-Expires"] == ["3600"]
    assert query["X-Amz-SignedHeaders"] == ["host"]


def test_r2_multipart_calls(r2: R2Storage) -> None:
    upload = {"Bucket": "test-bucket", "Key": KEY, "UploadId": "upload-1"}
    parts = {"Parts": [{"PartNumber": 1, "ETag": '"a"'}]}
    with Stubber(r2.client) as stub:
        stub.add_response(
            "create_multipart_upload",
            {"UploadId": "upload-1"},
            {"Bucket": "test-bucket", "Key": KEY, "ContentType": "video/mp4"},
        )
        stub.add_response("complete_multipart_upload", {}, {**upload, "MultipartUpload": parts})
        stub.add_client_error("complete_multipart_upload", "InvalidPart")
        stub.add_client_error("abort_multipart_upload", "NoSuchUpload")
        assert r2.start_upload(KEY, "video/mp4") == "upload-1"
        r2.complete_upload(KEY, "upload-1", [(1, '"a"')])
        with pytest.raises(InvalidPartsError):
            r2.complete_upload(KEY, "upload-1", [(1, '"b"')])
        r2.abort_upload(KEY, "upload-1")  # already gone, so nothing to do
        stub.assert_no_pending_responses()


def test_r2_size_usage_and_errors(r2: R2Storage) -> None:
    with Stubber(r2.client) as stub:
        stub.add_response("head_object", {"ContentLength": 7})
        stub.add_client_error("head_object", "404", http_status_code=404)
        stub.add_response("list_objects_v2", {"Contents": [{"Size": 3}, {"Size": 4}]})
        stub.add_client_error("list_objects_v2", "AccessDenied", http_status_code=403)
        assert r2.size(KEY) == 7
        assert r2.size(KEY) is None
        assert r2.usage_bytes() == 7
        with pytest.raises(StorageError, match="AccessDenied"):
            r2.usage_bytes()
