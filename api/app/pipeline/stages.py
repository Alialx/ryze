"""The pipeline's stages. Each one reads and adds to the Job; the runner runs them in order.

A stage raises PipelineError with a message people can read when a file can't be processed.
"""

import csv
import json
import re
import shutil
import subprocess
import zipfile
from collections.abc import Iterable
from dataclasses import dataclass, field
from itertools import islice
from pathlib import Path

from openpyxl import load_workbook
from pypdf import PdfReader
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.media_types import FILE_TYPES, extension
from app.models import Insight, Source, Transcript, VodMarker
from app.services.embedder import get_embedder
from app.services.llm import Card, TagContext, Tags, get_llm
from app.services.ocr import get_ocr
from app.services.storage import get_storage, poster_key, review_key
from app.services.transcriber import get_transcriber

MAX_SHEET_ROWS = 200
MAX_SHEET_COLUMNS = 50
MAX_SHEETS = 20
MAX_DOCUMENT_BYTES = 20 * 1024 * 1024
MAX_EXTRACTED_TEXT_CHARS = 1_000_000
MAX_CSV_HEADER_BYTES = 64 * 1024
MAX_XLSX_ENTRIES = 512
MAX_XLSX_UNCOMPRESSED_BYTES = 64 * 1024 * 1024
MAX_XLSX_ENTRY_BYTES = 16 * 1024 * 1024
MAX_PDF_PAGES = 100
# What spreadsheet programs export for a cell without a value
EMPTY_CELLS = frozenset(("", "NA", "N/A", "n/a", "#N/A", "#NA", "<NA>", "NaN", "nan", "NULL", "null", "None"))
POSTER_WIDTH = 640
POSTER_TIMEOUT = 60
# Only real video files are opened, not playlists that point at other files or addresses
VIDEO_FORMATS = ("-format_whitelist", "mov,mp4,matroska,webm")
FFMPEG_TIMEOUT = 60 * 60  # an hour, for long VODs
# A VOD within these limits plays smoothly as it is, so it isn't encoded again
REVIEW_HEIGHT = 720
REVIEW_FPS = 30
READY_BITRATE = 5_000_000  # bits per second
READY_H264 = ("Constrained Baseline", "Baseline", "Main", "High")
READY_AAC = ("LC", "HE-AAC", "HE-AACv2")
KEYFRAME_WINDOW = 20  # seconds; seeking is slow when there are fewer than two keyframes in it


class PipelineError(Exception):
    """A problem with the file, explained for the person who uploaded it."""


@dataclass
class Job:
    db: Session
    source: Source
    workdir: Path
    glossary: dict[str, str]  # lowercase alias -> term
    context: TagContext
    original: Path | None = None
    audio: Path | None = None
    text: str = ""
    segments: list[dict] | None = None
    cards: list[Card] = field(default_factory=list)
    tags: list[Tags] = field(default_factory=list)
    embeddings: list[list[float]] = field(default_factory=list)

    @property
    def ext(self) -> str:
        return extension(self.source.filename)


# --- detect_kind -----------------------------------------------------------------------

def _looks_like(ext: str, head: bytes) -> bool:
    """A quick check of the first bytes, so a renamed or damaged file fails early and clearly."""
    if ext == "pdf":
        return head.startswith(b"%PDF")
    if ext == "png":
        return head.startswith(b"\x89PNG\r\n\x1a\n")
    if ext in ("jpg", "jpeg"):
        return head.startswith(b"\xff\xd8\xff")
    if ext == "xlsx":
        return head.startswith(b"PK\x03\x04")
    if ext in ("mp4", "mov", "m4a"):
        return head[4:8] in (b"ftyp", b"moov", b"mdat", b"wide", b"free", b"skip")
    if ext in ("mkv", "webm"):
        return head.startswith(b"\x1a\x45\xdf\xa3")
    if ext == "wav":
        return head.startswith(b"RIFF") and head[8:12] == b"WAVE"
    if ext == "mp3":
        return head.startswith(b"ID3") or (len(head) > 1 and head[0] == 0xFF and head[1] & 0xE0 == 0xE0)
    if ext in ("md", "txt", "csv"):
        return b"\x00" not in head
    return False


def detect_kind(job: Job) -> None:
    """Fetch the original into the temp folder and check it is what its name says."""
    if job.ext not in FILE_TYPES or FILE_TYPES[job.ext][0] != job.source.kind:
        raise PipelineError("Ryze can't read this type of file.")
    job.original = job.workdir / f"original.{job.ext}"
    get_storage(job.source.storage_backend).download_file(job.source.object_key, job.original)
    with job.original.open("rb") as file:
        head = file.read(64)
    if not head:
        raise PipelineError("This file is empty.")
    if not _looks_like(job.ext, head):
        raise PipelineError(f"This doesn't look like a real .{job.ext} file. It may be damaged.")


# --- prepare_media (VODs and audio) ----------------------------------------------------

def _tool(name: str) -> str:
    path = shutil.which(name)
    if path is None:
        raise PipelineError(
            f"{name} isn't installed on the server, so Ryze can't process video or audio yet."
        )
    return path


def _run(args: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(args, capture_output=True, text=True, timeout=FFMPEG_TIMEOUT, check=False)


def _probe(path: Path) -> tuple[float | None, bool]:
    """Length in seconds, and whether the file has an audio track."""
    result = _run([
        _tool("ffprobe"), "-v", "error",
        "-show_entries", "format=duration:stream=codec_type",
        "-of", "default=noprint_wrappers=1", str(path),
    ])
    if result.returncode != 0:
        return None, False
    duration = None
    has_audio = False
    for line in result.stdout.splitlines():
        key, _, value = line.partition("=")
        if key == "duration" and value not in ("", "N/A"):
            duration = float(value)
        if key == "codec_type" and value == "audio":
            has_audio = True
    return duration, has_audio


def _browser_ready(path: Path, duration: float) -> bool:
    """Whether every browser can play these streams well. Anything missing or unusual counts as no."""
    result = _run([
        _tool("ffprobe"), "-v", "error", "-show_entries",
        "format=bit_rate:stream=codec_type,codec_name,profile,pix_fmt,height,avg_frame_rate,field_order",
        "-of", "json", str(path),
    ])
    try:
        found = json.loads(result.stdout)
        videos = [s for s in found["streams"] if s["codec_type"] == "video"]
        sounds = [s for s in found["streams"] if s["codec_type"] == "audio"]
        video = videos[0]
        frames, seconds = map(int, video["avg_frame_rate"].split("/"))
        ready = (
            result.returncode == 0
            and len(videos) == 1
            and video["codec_name"] == "h264"
            and video["profile"] in READY_H264
            and video["pix_fmt"] == "yuv420p"
            and video["field_order"] == "progressive"
            and video["height"] <= REVIEW_HEIGHT
            and 0 < frames <= (REVIEW_FPS + 0.01) * seconds
            and all(s["codec_name"] == "aac" and s["profile"] in READY_AAC for s in sounds)
            and int(found["format"]["bit_rate"]) <= READY_BITRATE
        )
    except (ValueError, KeyError, IndexError):
        return False
    if not ready or duration <= KEYFRAME_WINDOW:
        return ready
    packets = _run([
        _tool("ffprobe"), "-v", "error", "-select_streams", "v:0", "-read_intervals", f"%+{KEYFRAME_WINDOW}",
        "-show_entries", "packet=flags", "-of", "csv=p=0", str(path),
    ])
    return sum(line.startswith("K") for line in packets.stdout.splitlines()) >= 2


def probe_vod(media: str) -> float | None:
    """A VOD's length in seconds. media is a path or an address."""
    result = subprocess.run(
        [_tool("ffprobe"), "-v", "error", *VIDEO_FORMATS, "-show_entries", "format=duration", "-of", "csv=p=0", media],
        capture_output=True, text=True, timeout=POSTER_TIMEOUT, check=False,
    )
    try:
        return float(result.stdout.strip())
    except ValueError:
        return None


def write_poster(media: str, duration: float, picture: Path) -> bool:
    """Save a still from a fifth of the way in, past the loading screens."""
    result = subprocess.run(
        [
            _tool("ffmpeg"), "-y", "-v", "error", *VIDEO_FORMATS, "-ss", f"{duration / 5:.2f}", "-i", media,
            "-frames:v", "1", "-vf", f"scale='min({POSTER_WIDTH},iw)':-2", "-q:v", "4", str(picture),
        ],
        capture_output=True, text=True, timeout=POSTER_TIMEOUT, check=False,
    )
    return result.returncode == 0 and picture.exists()


def prepare_media(job: Job) -> None:
    assert job.original is not None
    ffmpeg = _tool("ffmpeg")
    noun = "video" if job.source.kind == "vod" else "recording"
    duration, has_audio = _probe(job.original)
    if duration is None:
        raise PipelineError(f"Ryze couldn't read this {noun}. It may be damaged.")
    job.source.duration_seconds = round(duration)

    if job.source.kind == "vod":
        _prepare_vod(job, ffmpeg, duration)

    if has_audio:
        job.audio = job.workdir / "audio.wav"
        result = _run([
            ffmpeg, "-y", "-v", "error", "-i", str(job.original),
            "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(job.audio),
        ])
        if result.returncode != 0:
            raise PipelineError(f"Ryze couldn't get the sound out of this {noun}.")
    elif job.source.kind == "audio":
        raise PipelineError("This recording has no sound Ryze can read.")


def _prepare_vod(job: Job, ffmpeg: str, duration: float) -> None:
    assert job.original is not None
    storage = get_storage(job.source.storage_backend)

    def encode(to: Path) -> bool:
        return _run([
            ffmpeg, "-y", "-v", "error", "-i", str(job.original),
            "-vf", f"scale=-2:'min({REVIEW_HEIGHT},ih)'", "-fpsmax", str(REVIEW_FPS),
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
            "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(to),
        ]).returncode == 0

    def repack(to: Path) -> bool:
        """The same picture and sound in an MP4, which takes seconds."""
        return _run([
            ffmpeg, "-y", "-v", "error", "-i", str(job.original), "-map", "0:v:0", "-map", "0:a:0?",
            "-c", "copy", "-movflags", "+faststart", str(to),
        ]).returncode == 0

    # The VOD screen plays the 720p review copy, or the original when there is none.
    ready = _browser_ready(job.original, duration)
    if ready and job.ext == "mp4":
        playable = job.original
    else:
        playable = job.workdir / "review.mp4"
        # Each is the other's fallback
        tries = (repack, encode) if ready else (encode, repack)
        if not any(make(playable) for make in tries):
            raise PipelineError("Ryze couldn't make a playable copy of this video. It may be damaged.")
        key = review_key(job.source.id)
        storage.upload_file(playable, key, "video/mp4")
        job.source.review_key = key

    if not job.source.poster_key:
        picture = job.workdir / "poster.jpg"
        if write_poster(str(playable), duration, picture):
            key = poster_key(job.source.id)
            storage.upload_file(picture, key, "image/jpeg")
            job.source.poster_key = key


# --- extract (documents and images) ----------------------------------------------------

def _read_text(path: Path) -> str:
    raw = path.read_bytes()
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return raw.decode("cp1252", errors="replace")


@dataclass
class Sheet:
    columns: list[str]
    rows: list[list[str]]  # empty cells are ""


def _sheet(header: Iterable[object], rows: Iterable[Iterable[object]]) -> Sheet:
    def text(cell: object) -> str:
        return "" if cell is None else str(cell).strip()

    return Sheet([text(name) for name in header], [[text(cell) for cell in row] for row in rows])


def _read_csv(path: Path) -> Sheet:
    """A bounded number of rows and columns, with each cell just as it was written."""
    with path.open("r", encoding="utf-8-sig", errors="replace", newline="") as file:
        if len(file.readline(MAX_CSV_HEADER_BYTES + 1)) > MAX_CSV_HEADER_BYTES:
            raise PipelineError("This spreadsheet has an oversized header.")
        file.seek(0)
        lines = csv.reader(file)
        try:
            header = next(lines, [])
        except csv.Error as error:
            raise PipelineError("This spreadsheet has an invalid header.") from error
        if not header or len(header) > MAX_SHEET_COLUMNS:
            raise PipelineError(f"Spreadsheets can have up to {MAX_SHEET_COLUMNS} columns.")
        sheet = _sheet(header, (row[:MAX_SHEET_COLUMNS] for row in islice(filter(None, lines), MAX_SHEET_ROWS)))
    sheet.rows = [["" if cell in EMPTY_CELLS else cell for cell in row] for row in sheet.rows]
    return sheet


def _check_xlsx_archive(path: Path) -> None:
    """Reject archives with too many entries or excessive expanded size before parsing."""
    try:
        with zipfile.ZipFile(path) as archive:
            entries = archive.infolist()
            expanded = sum(entry.file_size for entry in entries)
            if len(entries) > MAX_XLSX_ENTRIES or expanded > MAX_XLSX_UNCOMPRESSED_BYTES:
                raise PipelineError("This spreadsheet is too large or complex to process.")
            if any(entry.file_size > MAX_XLSX_ENTRY_BYTES for entry in entries):
                raise PipelineError("This spreadsheet is too large or complex to process.")
    except (zipfile.BadZipFile, OSError) as error:
        raise PipelineError("This spreadsheet is damaged or incomplete.") from error


def _read_xlsx(path: Path) -> dict[str, Sheet]:
    _check_xlsx_archive(path)
    try:
        workbook = load_workbook(path, read_only=True, data_only=True, keep_links=False)
    except Exception as error:
        raise PipelineError("This spreadsheet is damaged or incomplete.") from error

    try:
        if len(workbook.worksheets) > MAX_SHEETS:
            raise PipelineError(f"Spreadsheets can have up to {MAX_SHEETS} sheets.")
        sheets: dict[str, Sheet] = {}
        for sheet in workbook.worksheets:
            rows = list(
                sheet.iter_rows(
                    max_row=MAX_SHEET_ROWS + 1,
                    max_col=MAX_SHEET_COLUMNS,
                    values_only=True,
                )
            )
            if rows:
                sheets[sheet.title] = _sheet(rows[0], rows[1:])
        return sheets
    finally:
        workbook.close()


def _sheet_text(sheets: dict[str, Sheet]) -> str:
    """Each row as a sentence of "column: value" pairs, so it reads like notes."""
    lines = []
    for name, sheet in sheets.items():
        sentences = []
        for row in sheet.rows:
            names = sheet.columns + [""] * (len(row) - len(sheet.columns))
            pairs = [f"{names[n] or f'Column {n + 1}'}: {cell}" for n, cell in enumerate(row) if cell]
            if pairs:
                sentences.append(", ".join(pairs) + ".")
        if sentences and len(sheets) > 1:
            lines.append(f"{name}.")
        lines += sentences
    return "\n".join(lines)


def extract(job: Job) -> None:
    assert job.original is not None
    kind = job.source.kind
    try:
        if job.original.stat().st_size > MAX_DOCUMENT_BYTES:
            raise PipelineError("This document is too large to process.")
        if kind == "pdf":
            reader = PdfReader(job.original)
            if len(reader.pages) > MAX_PDF_PAGES:
                raise PipelineError(f"PDFs can have up to {MAX_PDF_PAGES} pages.")
            pages = []
            text_size = 0
            for page in reader.pages:
                page_text = page.extract_text() or ""
                text_size += len(page_text)
                if text_size > MAX_EXTRACTED_TEXT_CHARS:
                    raise PipelineError("This file contains too much text to process.")
                pages.append(page_text)
            job.text = "\n".join(pages)
        elif kind == "sheet":
            if job.ext == "csv":
                sheets = {"Sheet": _read_csv(job.original)}
            else:
                sheets = _read_xlsx(job.original)
            job.text = _sheet_text(sheets)
        elif kind == "note":
            job.text = _read_text(job.original)
        elif kind == "image":
            job.text = get_ocr().read(job.original)
    except PipelineError:
        raise
    except Exception as error:
        raise PipelineError(f"Ryze couldn't read this .{job.ext} file. It may be damaged.") from error
    job.text = job.text.strip()
    if len(job.text) > MAX_EXTRACTED_TEXT_CHARS:
        raise PipelineError("This file contains too much text to process.")
    if not job.text:
        raise PipelineError("Ryze found no text in this file.")


# --- transcribe (VODs and audio) -------------------------------------------------------

def transcribe(job: Job) -> None:
    if job.audio is None:
        job.segments = []  # a video without sound: nothing to transcribe
        return
    segments = get_transcriber().transcribe(job.audio, job.source.duration_seconds)
    job.segments = [{"start": s.start, "end": s.end, "text": s.text.strip()} for s in segments]
    job.text = " ".join(s["text"] for s in job.segments)


# --- correct_with_glossary -------------------------------------------------------------

def glossary_pattern(glossary: dict[str, str]) -> re.Pattern | None:
    """One pattern for every alias, longest first, so "void grubs" wins over "grub"."""
    if not glossary:
        return None
    aliases = sorted(glossary, key=len, reverse=True)
    return re.compile(r"(?<!\w)(" + "|".join(re.escape(a) for a in aliases) + r")(?!\w)", re.IGNORECASE)


def correct(text: str, glossary: dict[str, str], pattern: re.Pattern | None) -> str:
    if pattern is None:
        return text
    return pattern.sub(lambda match: glossary[match.group(0).lower()], text)


def correct_with_glossary(job: Job) -> None:
    """Replace misheard or misspelled esports words with the team's glossary terms."""
    pattern = glossary_pattern(job.glossary)
    job.text = correct(job.text, job.glossary, pattern)
    if job.segments:
        for segment in job.segments:
            segment["text"] = correct(segment["text"], job.glossary, pattern)


# --- split_into_insights, tag, embed ---------------------------------------------------

def split_into_insights(job: Job) -> None:
    job.cards = get_llm().split_into_cards(job.text, job.segments) if job.text else []


def tag(job: Job) -> None:
    llm = get_llm()
    job.tags = []
    for card in job.cards:
        tags = llm.tag(card, job.context)
        # A file about a player is about that player, whatever the card says.
        if job.source.player_id and job.source.player_id not in tags.player_ids:
            tags.player_ids.insert(0, job.source.player_id)
        job.tags.append(tags)


def embed(job: Job) -> None:
    job.embeddings = get_embedder().embed([card.text for card in job.cards]) if job.cards else []


# --- save ------------------------------------------------------------------------------

def save(job: Job) -> None:
    """Write the transcript, insight cards and VOD markers. Replaces earlier AI output."""
    db, source = job.db, job.source
    old = select(Insight.id).where(Insight.source_id == source.id, Insight.author == "ai")
    db.execute(delete(VodMarker).where(VodMarker.insight_id.in_(old)))
    db.execute(delete(Insight).where(Insight.id.in_(old)))
    db.execute(delete(Transcript).where(Transcript.source_id == source.id))

    if job.segments:
        db.add(Transcript(team_id=source.team_id, source_id=source.id, text=job.text, segments=job.segments))

    for card, tags, embedding in zip(job.cards, job.tags, job.embeddings, strict=True):
        insight = Insight(
            team_id=source.team_id,
            source_id=source.id,
            text=card.text,
            summary=card.summary,
            player_ids=tags.player_ids,
            opponent_id=tags.opponent_id,
            phase=tags.phase,
            topic=tags.topic,
            vod_seconds=card.vod_seconds if source.kind == "vod" else None,
            author="ai",
            status="suggested",
            visibility="team",
            embedding=embedding,
        )
        db.add(insight)
        if source.kind == "vod" and card.vod_seconds is not None:
            db.flush()
            db.add(
                VodMarker(
                    team_id=source.team_id,
                    source_id=source.id,
                    seconds=card.vod_seconds,
                    kind="note",
                    label=card.summary,
                    insight_id=insight.id,
                )
            )


MEDIA_STAGES = (detect_kind, prepare_media, transcribe, correct_with_glossary, split_into_insights, tag, embed, save)
DOCUMENT_STAGES = (detect_kind, extract, correct_with_glossary, split_into_insights, tag, embed, save)


def stages_for(kind: str) -> tuple:
    return MEDIA_STAGES if kind in ("vod", "audio") else DOCUMENT_STAGES
