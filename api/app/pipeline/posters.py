"""One thumbnail for each VOD, made once and kept in storage.

New VODs get theirs just after upload, processed or not. Older ones get theirs the first
time someone lists them. ffmpeg jumps to the moment it needs, so it reads only a small
part of the video, straight from storage.
"""

import logging
import tempfile
import threading
import uuid
from pathlib import Path

from sqlalchemy import update

from app.media_types import FILE_TYPES
from app.models import Source
from app.pipeline import runner, stages
from app.services.storage import get_storage, poster_key

logger = logging.getLogger(__name__)

# One at a time, so a long list of older VODs doesn't slow the server down.
_working = threading.Lock()
# Each VOD is tried once until the server restarts, so a video ffmpeg can't read isn't tried on every visit.
_tried: set[uuid.UUID] = set()


def claim(source_ids: list[uuid.UUID]) -> list[uuid.UUID]:
    """The VODs nobody has tried yet, which the caller must now pass to make_posters."""
    new = [source_id for source_id in source_ids if source_id not in _tried]
    _tried.update(new)
    return new


def make_posters(source_ids: list[uuid.UUID]) -> None:
    """Called as a FastAPI background task. A VOD without a thumbnail still works, so failures are only logged."""
    with _working:
        for source_id in source_ids:
            try:
                _make(source_id)
            except Exception:
                logger.warning("Could not make a thumbnail for VOD %s", source_id, exc_info=True)


def _make(source_id: uuid.UUID) -> None:
    with runner.open_session() as db:
        source = db.get(Source, source_id)
        if source is None or source.kind != "vod" or source.poster_key:
            return
        storage = get_storage(source.storage_backend)
        original, review = source.object_key, source.review_key
        db.rollback()  # don't hold a connection while ffmpeg works

        video = next((key for key in (review, original) if key and storage.size(key) is not None), None)
        if video is None:
            return
        media = storage.media_input(video)
        # The video's own length: the saved one can be wrong for the template team's VODs
        length = stages.probe_vod(media) or 0
        with tempfile.TemporaryDirectory(prefix="ryze-poster-") as folder:
            picture = Path(folder) / "poster.jpg"
            if not (stages.write_poster(media, length, picture) or stages.write_poster(media, 0, picture)):
                logger.warning("ffmpeg could not make a thumbnail for VOD %s", source_id)
                return
            key = poster_key(source_id)
            storage.upload_file(picture, key, FILE_TYPES["jpg"][1])
        # Not if the file was uploaded again meanwhile
        db.execute(
            update(Source)
            .where(Source.id == source_id, Source.object_key == original, Source.status != "uploading")
            .values(poster_key=key)
        )
        db.commit()
