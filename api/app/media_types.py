"""Accepted file types: extension -> (source kind, default MIME type)."""

from pathlib import PurePath

FILE_TYPES: dict[str, tuple[str, str]] = {
    "mp4": ("vod", "video/mp4"),
    "mov": ("vod", "video/quicktime"),
    "mkv": ("vod", "video/x-matroska"),
    "webm": ("vod", "video/webm"),
    "mp3": ("audio", "audio/mpeg"),
    "m4a": ("audio", "audio/mp4"),
    "wav": ("audio", "audio/wav"),
    # Audio-only WebM, which browsers record in-room (Record now, Voice note)
    "weba": ("audio", "audio/webm"),
    "pdf": ("pdf", "application/pdf"),
    "png": ("image", "image/png"),
    "jpg": ("image", "image/jpeg"),
    "jpeg": ("image", "image/jpeg"),
    "md": ("note", "text/markdown"),
    "txt": ("note", "text/plain"),
    "csv": ("sheet", "text/csv"),
    "xlsx": ("sheet", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
}


def extension(filename: str) -> str:
    """Lowercase extension without the dot, or an empty string."""
    return PurePath(filename).suffix.lower().lstrip(".")
