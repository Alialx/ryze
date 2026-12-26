"""File storage for uploaded media.

Storage is the interface; LocalStorage (dev and tests) and R2Storage (Cloudflare R2)
implement it. STORAGE_BACKEND picks one for new uploads, and each source records the
backend its files are in.
"""

import hashlib
import hmac
import os
import secrets
import shutil
import time
import uuid
from abc import ABC, abstractmethod
from collections.abc import Iterator
from contextlib import contextmanager
from functools import lru_cache
from pathlib import Path
from typing import Any

import boto3
from boto3.exceptions import Boto3Error
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.config import get_settings

PART_SIZE = 16 * 1024 * 1024
MAX_PARTS = 10_000  # S3 and R2 limit
PART_URL_SECONDS = 12 * 60 * 60  # a large VOD can take hours on a slow connection
PLAYBACK_URL_SECONDS = 60 * 60


# Signs local file URLs, like R2's presigned ones. New on every start, so a restart ends old links.
_URL_KEY = secrets.token_bytes(32)


def _signature(path: str, expires: int) -> str:
    return hmac.new(_URL_KEY, f"{path}:{expires}".encode(), hashlib.sha256).hexdigest()


def signed_url(path: str, lifetime: int) -> str:
    expires = int(time.time()) + lifetime
    return f"{path}?expires={expires}&signature={_signature(path, expires)}"


def valid_signature(path: str, expires: int, signature: str) -> bool:
    expected = _signature(path, expires)
    return expires > time.time() and hmac.compare_digest(expected.encode(), signature.encode())


class StorageError(Exception):
    """The storage backend failed or is not configured."""


class InvalidPartsError(StorageError):
    """The uploaded parts do not match what storage received."""


def original_key(source_id: uuid.UUID, ext: str) -> str:
    return f"sources/{source_id}/original.{ext}"


def review_key(source_id: uuid.UUID) -> str:
    return f"vods/{source_id}/review.mp4"


def poster_key(source_id: uuid.UUID) -> str:
    return f"vods/{source_id}/poster.jpg"


class Storage(ABC):
    name: str

    @abstractmethod
    def start_upload(self, key: str, mime: str) -> str:
        """Start a multipart upload and return its upload id."""

    @abstractmethod
    def part_url(self, source_id: uuid.UUID, key: str, upload_id: str, part_number: int) -> str:
        """URL the browser PUTs one part to. A relative URL is served by this API."""

    @abstractmethod
    def complete_upload(self, key: str, upload_id: str, parts: list[tuple[int, str]]) -> None:
        """Join (part_number, etag) parts, given in order, into the object."""

    @abstractmethod
    def abort_upload(self, key: str, upload_id: str) -> None:
        """Discard an unfinished upload. Does nothing if it is already gone."""

    @abstractmethod
    def get_url(self, key: str) -> str:
        """URL to read an object, with range support. A relative URL is served by this API."""

    def media_input(self, key: str) -> str:
        """What ffmpeg opens to read an object without copying all of it first."""
        return self.get_url(key)

    @abstractmethod
    def size(self, key: str) -> int | None:
        """Object size in bytes, or None if it does not exist."""

    @abstractmethod
    def upload_file(self, path: Path, key: str, mime: str) -> None:
        """Store a file from disk. Used by the pipeline."""

    @abstractmethod
    def upload_bytes(self, data: bytes, key: str, mime: str) -> None:
        """Store something small that is already in memory, such as a picture."""

    @abstractmethod
    def download_file(self, key: str, path: Path) -> None:
        """Copy an object to disk. Used by the pipeline."""

    @abstractmethod
    def delete(self, key: str) -> None:
        """Delete an object. Does nothing if it does not exist."""

    @abstractmethod
    def usage_bytes(self) -> int:
        """Total size of every stored object."""


class LocalStorage(Storage):
    """Objects are files under STORAGE_DIR; unfinished parts live in .uploads/."""

    name = "local"
    # template/ holds the template team's shared media; teams/ and avatars/ hold logos and pictures;
    # boards/ holds pictures pasted onto whiteboards
    PREFIXES = ("sources", "vods", "template", "teams", "avatars", "boards")

    def __init__(self, root: Path) -> None:
        self.root = root.resolve()

    def path(self, key: str) -> Path:
        path = (self.root / key).resolve()
        if not any(path.is_relative_to(self.root / prefix) for prefix in self.PREFIXES):
            raise StorageError("Invalid object key")
        return path

    def _upload_dir(self, upload_id: str) -> Path:
        # Parsing as a UUID keeps the id from pointing anywhere else on disk.
        return self.root / ".uploads" / uuid.UUID(upload_id).hex

    def start_upload(self, key: str, mime: str) -> str:
        upload_id = uuid.uuid4().hex
        self._upload_dir(upload_id).mkdir(parents=True)
        return upload_id

    def part_url(self, source_id: uuid.UUID, key: str, upload_id: str, part_number: int) -> str:
        return signed_url(f"/uploads/{source_id}/parts/{part_number}", PART_URL_SECONDS)

    def part_path(self, upload_id: str, part_number: int) -> Path:
        return self._upload_dir(upload_id) / f"{part_number:05d}"

    def complete_upload(self, key: str, upload_id: str, parts: list[tuple[int, str]]) -> None:
        target = self.path(key)
        joined = self._upload_dir(upload_id) / "joined"
        try:
            with open(joined, "wb") as out:
                for number, etag in parts:
                    digest = hashlib.md5(usedforsecurity=False)
                    with open(self.part_path(upload_id, number), "rb") as part:
                        while chunk := part.read(1024 * 1024):
                            digest.update(chunk)
                            out.write(chunk)
                    if digest.hexdigest() != etag.strip('"'):
                        raise InvalidPartsError(f"Part {number} does not match its ETag")
        except FileNotFoundError as error:
            raise InvalidPartsError("A part is missing") from error
        target.parent.mkdir(parents=True, exist_ok=True)
        os.replace(joined, target)
        self.abort_upload(key, upload_id)  # the parts are no longer needed

    def abort_upload(self, key: str, upload_id: str) -> None:
        shutil.rmtree(self._upload_dir(upload_id), ignore_errors=True)

    def get_url(self, key: str) -> str:
        return signed_url(f"/files/{key}", PLAYBACK_URL_SECONDS)

    def media_input(self, key: str) -> str:
        return str(self.path(key))

    def size(self, key: str) -> int | None:
        path = self.root / key
        return path.stat().st_size if path.is_file() else None

    def upload_file(self, path: Path, key: str, mime: str) -> None:
        target = self.path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, target)

    def upload_bytes(self, data: bytes, key: str, mime: str) -> None:
        target = self.path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    def download_file(self, key: str, path: Path) -> None:
        shutil.copyfile(self.path(key), path)

    def delete(self, key: str) -> None:
        self.path(key).unlink(missing_ok=True)

    def usage_bytes(self) -> int:
        return sum(
            file.stat().st_size
            for prefix in self.PREFIXES
            for file in (self.root / prefix).rglob("*")
            if file.is_file()
        )


@contextmanager
def _r2_errors() -> Iterator[None]:
    """Turn boto3 errors into StorageError, keeping only the error code in the message."""
    try:
        yield
    except ClientError as error:
        code = _error_code(error)
        if code in ("InvalidPart", "InvalidPartOrder", "EntityTooSmall", "NoSuchUpload"):
            raise InvalidPartsError(f"R2 rejected the upload ({code})") from error
        raise StorageError(f"R2 request failed ({code})") from error
    except (BotoCoreError, Boto3Error) as error:
        raise StorageError(f"R2 request failed ({type(error).__name__})") from error


def _error_code(error: ClientError) -> str:
    return error.response.get("Error", {}).get("Code", "unknown")


class R2Storage(Storage):
    """A private Cloudflare R2 bucket, through its S3-compatible API."""

    name = "r2"

    def __init__(self, client: Any, bucket: str) -> None:
        self.client = client
        self.bucket = bucket

    def start_upload(self, key: str, mime: str) -> str:
        with _r2_errors():
            return self.client.create_multipart_upload(
                Bucket=self.bucket, Key=key, ContentType=mime
            )["UploadId"]

    def part_url(self, source_id: uuid.UUID, key: str, upload_id: str, part_number: int) -> str:
        with _r2_errors():
            return self.client.generate_presigned_url(
                "upload_part",
                Params={
                    "Bucket": self.bucket,
                    "Key": key,
                    "UploadId": upload_id,
                    "PartNumber": part_number,
                },
                ExpiresIn=PART_URL_SECONDS,
            )

    def complete_upload(self, key: str, upload_id: str, parts: list[tuple[int, str]]) -> None:
        with _r2_errors():
            self.client.complete_multipart_upload(
                Bucket=self.bucket,
                Key=key,
                UploadId=upload_id,
                MultipartUpload={"Parts": [{"PartNumber": n, "ETag": etag} for n, etag in parts]},
            )

    def abort_upload(self, key: str, upload_id: str) -> None:
        with _r2_errors():
            try:
                self.client.abort_multipart_upload(Bucket=self.bucket, Key=key, UploadId=upload_id)
            except ClientError as error:
                if _error_code(error) != "NoSuchUpload":
                    raise

    def get_url(self, key: str) -> str:
        with _r2_errors():
            return self.client.generate_presigned_url(
                "get_object",
                Params={"Bucket": self.bucket, "Key": key},
                ExpiresIn=PLAYBACK_URL_SECONDS,
            )

    def size(self, key: str) -> int | None:
        with _r2_errors():
            try:
                return self.client.head_object(Bucket=self.bucket, Key=key)["ContentLength"]
            except ClientError as error:
                if _error_code(error) in ("404", "NoSuchKey", "NotFound"):
                    return None
                raise

    def upload_file(self, path: Path, key: str, mime: str) -> None:
        with _r2_errors():
            self.client.upload_file(str(path), self.bucket, key, ExtraArgs={"ContentType": mime})

    def upload_bytes(self, data: bytes, key: str, mime: str) -> None:
        with _r2_errors():
            self.client.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=mime)

    def download_file(self, key: str, path: Path) -> None:
        with _r2_errors():
            self.client.download_file(self.bucket, key, str(path))

    def delete(self, key: str) -> None:
        with _r2_errors():
            self.client.delete_object(Bucket=self.bucket, Key=key)

    def usage_bytes(self) -> int:
        with _r2_errors():
            pages = self.client.get_paginator("list_objects_v2").paginate(Bucket=self.bucket)
            return sum(item["Size"] for page in pages for item in page.get("Contents", []))


@lru_cache
def _r2_client(account_id: str, access_key_id: str, secret_access_key: str) -> Any:
    return boto3.client(
        "s3",
        endpoint_url=f"https://{account_id}.r2.cloudflarestorage.com",
        region_name="auto",
        aws_access_key_id=access_key_id,
        aws_secret_access_key=secret_access_key,
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            # Otherwise boto3 adds checksums to presigned URLs that the browser never sends.
            request_checksum_calculation="when_required",
            response_checksum_validation="when_required",
        ),
    )


@lru_cache(maxsize=2048)
def _steady_url(backend: str, key: str, half_hour: int) -> str:
    return get_storage(backend).get_url(key)


def steady_url(backend: str, key: str) -> str:
    """A signed URL that stays the same for up to half an hour, so browsers don't load a picture again."""
    return _steady_url(backend, key, int(time.time() // (PLAYBACK_URL_SECONDS / 2)))


def get_storage(backend: str | None = None) -> Storage:
    """The storage for a source's backend, or the configured one for new uploads."""
    settings = get_settings()
    if (backend or settings.storage_backend) == "local":
        return LocalStorage(settings.storage_path)

    required = ("r2_account_id", "r2_access_key_id", "r2_secret_access_key", "r2_bucket")
    missing = [name.upper() for name in required if not getattr(settings, name)]
    if missing:
        raise StorageError(f"R2 is not configured. Set {', '.join(missing)} in .env")
    client = _r2_client(
        settings.r2_account_id, settings.r2_access_key_id, settings.r2_secret_access_key
    )
    return R2Storage(client, settings.r2_bucket)
