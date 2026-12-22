"""The processing pipeline with stubs and local storage, from upload to insight cards."""

import io
import shutil
import subprocess
import tempfile
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook
from PIL import Image as PILImage
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Insight, Source, Transcript, VodMarker
from app.pipeline import runner, stages
from app.pipeline.progress import broker
from app.routers.uploads import team_upload_bytes
from tests.conftest import DEV_TEAM_ID
from tests.test_permissions import JUNGLE, player  # noqa: F401  (fixture)
from tests.test_uploads import init, put_parts

NOTE = b"Ori was strong in lane. Team Alpha invaded early without wards.\nWe threw barron at 31 minutes, call it earlier."


def pdf_with_text(text: str) -> bytes:
    """A one-page PDF with real text, built by hand with a valid cross-reference table."""
    content = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode()
    objects = [
        b"<</Type/Catalog/Pages 2 0 R>>",
        b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
        b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
        b"<</Length " + str(len(content)).encode() + b">>stream\n" + content + b"\nendstream",
        b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{number} 0 obj\n".encode() + body + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode()
    out += b"".join(f"{offset:010d} 00000 n \n".encode() for offset in offsets)
    out += f"trailer<</Size {len(objects) + 1}/Root 1 0 R>>\nstartxref\n{xref}\n%%EOF\n".encode()
    return bytes(out)


def xlsx() -> bytes:
    book = Workbook()
    sheet = book.active
    sheet.append(["Player", "Deaths", "Note"])
    sheet.append(["Player Jungle", 6, "Died to the invade"])
    sheet.append(["Player Mid", 2, "Good roams"])
    sheet.append(["Player Bot", 4, "Lost lane to Team Alpha"])
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


png_buffer = io.BytesIO()
PILImage.new("RGB", (2, 2), (90, 85, 237)).save(png_buffer, format="PNG")
PNG = png_buffer.getvalue()


def upload(client: TestClient, content: bytes, filename: str, mime: str = "", process: bool = True):
    """Upload a file in full and return the response from /uploads/complete."""
    response = client.post(
        "/uploads/init",
        json={"filename": filename, "size_bytes": len(content), "mime": mime,
              "quick_hash": init.__globals__["quick_hash"](content)},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    parts = put_parts(client, body, content)
    return client.post(
        "/uploads/complete",
        json={"source_id": body["source"]["id"], "parts": parts, "process": process},
    )


def source_row(db: Session, source_id: str) -> Source:
    db.expire_all()
    return db.get(Source, uuid.UUID(source_id))


def insights_of(db: Session, source_id: str) -> list[Insight]:
    return list(db.scalars(select(Insight).where(Insight.source_id == uuid.UUID(source_id))))


@pytest.mark.parametrize(
    ("filename", "content"),
    [
        ("debrief-notes.md", NOTE),
        ("scrim-notes.txt", NOTE),
        ("review.pdf", pdf_with_text("Ward the river before drake. Team Alpha invades early. Mid should rotate bot.")),
        ("stats.xlsx", xlsx()),
        ("stats.csv", b"Player,Deaths\nPlayer Jungle,6\nPlayer Mid,2\nPlayer Top,3\n"),
        ("notebook.png", PNG),
    ],
)
def test_each_document_type_ends_ready_with_insights(
    client: TestClient, db_session: Session, filename: str, content: bytes
) -> None:
    response = upload(client, content, filename)
    assert response.status_code == 200, response.text
    source = source_row(db_session, response.json()["id"])
    assert (source.status, source.stage, source.error) == ("ready", None, None)
    cards = insights_of(db_session, response.json()["id"])
    assert len(cards) == 3
    for card in cards:
        assert (card.author, card.status, card.visibility) == ("ai", "suggested", "team")
        assert card.embedding is not None and len(card.embedding) == 384
        assert card.vod_seconds is None


def test_the_glossary_corrects_text_and_tags_are_picked(client: TestClient, db_session: Session) -> None:
    source_id = upload(client, NOTE, "notes.md").json()["id"]
    texts = " ".join(card.text for card in insights_of(db_session, source_id))
    assert "Orianna was strong" in texts and "threw baron" in texts and "Ori " not in texts
    alpha = next(c for c in insights_of(db_session, source_id) if "Team Alpha" in c.text)
    assert alpha.opponent_id is not None and alpha.topic == "vision"


def test_correction_prefers_longer_aliases() -> None:
    glossary = {"grub": "grubs", "void grubs": "grubs", "ori": "Orianna"}
    pattern = stages.glossary_pattern(glossary)
    assert stages.correct("Take VOID GRUBS, then grub. Origin stays.", glossary, pattern) == (
        "Take grubs, then grubs. Origin stays."
    )


def test_stages_are_published_in_order(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    events: list[dict] = []
    monkeypatch.setattr(broker, "publish", lambda source_id, event: events.append(event))
    upload(client, NOTE, "notes.md")
    assert [e["stage"] for e in events] == [
        "detect_kind", "extract", "correct_with_glossary", "split_into_insights", "tag", "embed", "save", None,
    ]
    assert events[0]["status"] == "processing" and events[-1]["status"] == "ready"


def test_store_only_keeps_the_file_and_can_be_processed_later(client: TestClient, db_session: Session) -> None:
    response = upload(client, NOTE, "notes.md", process=False)
    assert response.json()["status"] == "stored"
    source_id = response.json()["id"]
    assert insights_of(db_session, source_id) == []

    processed = client.post(f"/sources/{source_id}/process")
    assert processed.status_code == 202, processed.text
    assert source_row(db_session, source_id).status == "ready"
    assert len(insights_of(db_session, source_id)) == 3
    # A ready file isn't processed twice.
    assert client.post(f"/sources/{source_id}/process").status_code == 409


def test_players_store_and_process_their_own_notes(
    client: TestClient, player: TestClient, db_session: Session  # noqa: F811
) -> None:
    upload_body = init(player, NOTE, filename="mine.md").json()
    parts = put_parts(player, upload_body, NOTE)
    rejected = player.post(
        "/uploads/complete",
        json={"source_id": upload_body["source"]["id"], "parts": parts, "process": False},
    )
    assert rejected.status_code == 403
    processed = player.post(
        "/uploads/complete",
        json={"source_id": upload_body["source"]["id"], "parts": parts, "process": True},
    )
    assert processed.status_code == 200
    source_id = processed.json()["id"]
    assert processed.json()["status"] == "queued"
    assert source_row(db_session, source_id).status == "ready"
    cards = insights_of(db_session, source_id)
    assert cards and all(card.player_ids[0] == JUNGLE for card in cards)
    # Suggested cards stay hidden from players until a coach approves them.
    assert player.get(f"/sources/{source_id}").json()["insights"] == []
    for card in cards:
        card.status = "approved"
    db_session.commit()
    assert len(player.get(f"/sources/{source_id}").json()["insights"]) == 3
    assert player.post(f"/sources/{source_id}/process").status_code == 409

    coach_source = upload(client, NOTE + b" Head coach.", "coach.md").json()["id"]
    assert player.post(f"/sources/{coach_source}/process").status_code == 404


def test_a_damaged_file_fails_clearly_and_leaves_no_temp_files(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    temp = tmp_path / "temp"
    temp.mkdir()
    monkeypatch.setattr(tempfile, "tempdir", str(temp))

    renamed = upload(client, b"just some text, not a pdf", "fake.pdf").json()["id"]
    source = source_row(db_session, renamed)
    assert (source.status, source.stage) == ("failed", "detect_kind")
    assert source.error == "This doesn't look like a real .pdf file. It may be damaged."

    broken = upload(client, b"PK\x03\x04" + b"broken" * 20, "broken.xlsx").json()["id"]
    source = source_row(db_session, broken)
    assert (source.status, source.stage) == ("failed", "extract")
    assert source.error == "This spreadsheet is damaged or incomplete."
    assert list(temp.iterdir()) == []

    # The original stays, so it still counts toward storage and can be tried again.
    assert team_upload_bytes(db_session, DEV_TEAM_ID, None) >= source.size_bytes
    assert client.post(f"/sources/{broken}/process").status_code == 202
    assert source_row(db_session, broken).status == "failed"


def extraction_job(path: Path, kind: str, filename: str) -> stages.Job:
    return stages.Job(
        db=None,
        source=SimpleNamespace(kind=kind, filename=filename),
        workdir=path.parent,
        glossary={},
        context=None,
        original=path,
    )


def test_csv_extraction_bounds_rows_and_columns(tmp_path: Path) -> None:
    rows = "\n".join(f"entry-{index}" for index in range(stages.MAX_SHEET_ROWS + 5))
    path = tmp_path / "rows.csv"
    path.write_text(f"Notes\n{rows}", encoding="utf-8")
    job = extraction_job(path, "sheet", path.name)
    stages.extract(job)
    assert f"entry-{stages.MAX_SHEET_ROWS - 1}" in job.text
    assert f"entry-{stages.MAX_SHEET_ROWS}" not in job.text

    columns = ",".join(f"column-{index}" for index in range(stages.MAX_SHEET_COLUMNS + 1))
    path.write_text(f"{columns}\n{columns}", encoding="utf-8")
    with pytest.raises(stages.PipelineError, match="up to 50 columns"):
        stages.extract(extraction_job(path, "sheet", path.name))


def test_xlsx_expansion_is_checked_before_workbook_loading(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = tmp_path / "large.xlsx"
    path.write_bytes(b"not parsed by openpyxl")

    class Archive:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return None

        def infolist(self):
            return [SimpleNamespace(file_size=stages.MAX_XLSX_UNCOMPRESSED_BYTES + 1)]

    monkeypatch.setattr(stages.zipfile, "ZipFile", lambda _path: Archive())
    with pytest.raises(stages.PipelineError, match="too large or complex"):
        stages.extract(extraction_job(path, "sheet", path.name))


def test_pdf_page_count_and_text_size_are_bounded(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pdf = tmp_path / "many.pdf"
    pdf.write_bytes(b"%PDF-1.4")
    monkeypatch.setattr(
        stages,
        "PdfReader",
        lambda _path: SimpleNamespace(pages=[None] * (stages.MAX_PDF_PAGES + 1)),
    )
    with pytest.raises(stages.PipelineError, match="up to 100 pages"):
        stages.extract(extraction_job(pdf, "pdf", pdf.name))

    note = tmp_path / "long.txt"
    note.write_text("x" * (stages.MAX_EXTRACTED_TEXT_CHARS + 1), encoding="utf-8")
    with pytest.raises(stages.PipelineError, match="too much text"):
        stages.extract(extraction_job(note, "note", note.name))


def test_unexpected_errors_get_a_generic_message(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    def explode(job):
        raise ValueError("internal detail")

    monkeypatch.setattr(stages, "DOCUMENT_STAGES", (stages.detect_kind, explode))
    source = source_row(db_session, upload(client, NOTE, "notes.md").json()["id"])
    assert (source.status, source.stage, source.error) == ("failed", "explode", runner.GENERIC_ERROR)


def test_video_without_ffmpeg_explains_itself(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(stages.shutil, "which", lambda name: None)
    source = source_row(db_session, upload(client, b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 40, "scrim.mp4").json()["id"])
    assert source.status == "failed"
    assert source.error == "ffmpeg isn't installed on the server, so Ryze can't process video or audio yet."


def test_interrupted_files_are_failed_at_start_up(client: TestClient, db_session: Session) -> None:
    source_id = upload(client, NOTE, "notes.md", process=False).json()["id"]
    source = source_row(db_session, source_id)
    source.status, source.stage = "processing", "transcribe"
    db_session.commit()
    assert runner.fail_interrupted(db_session) >= 1
    source = source_row(db_session, source_id)
    assert (source.status, source.error) == ("failed", runner.INTERRUPTED_ERROR)


needs_ffmpeg = pytest.mark.skipif(
    not (shutil.which("ffmpeg") and shutil.which("ffprobe")), reason="ffmpeg is not installed"
)


def make_media(tmp_path: Path, name: str, args: list[str]) -> bytes:
    path = tmp_path / name
    subprocess.run(["ffmpeg", "-y", "-v", "error", *args, str(path)], check=True)
    return path.read_bytes()


@needs_ffmpeg
def test_a_vod_gets_a_review_copy_thumbnails_transcript_and_markers(
    client: TestClient, db_session: Session, tmp_path: Path, test_settings: Path
) -> None:
    content = make_media(tmp_path, "scrim.mkv", [
        "-f", "lavfi", "-i", "testsrc=duration=65:size=320x240:rate=10",
        "-f", "lavfi", "-i", "sine=frequency=440:duration=65", "-shortest",
    ])
    source_id = upload(client, content, "scrim.mkv").json()["id"]
    source = source_row(db_session, source_id)
    assert source.status == "ready", source.error
    assert source.duration_seconds == 65
    assert (test_settings / source.review_key).stat().st_size > 0
    assert (test_settings / source.thumbs_key).stat().st_size > 0
    transcript = db_session.scalar(select(Transcript).where(Transcript.source_id == source.id))
    assert transcript is not None and "Orianna" in transcript.text
    cards = insights_of(db_session, source_id)
    assert len(cards) == 3 and all(c.vod_seconds is not None for c in cards)
    markers = db_session.scalar(select(func.count()).select_from(VodMarker).where(VodMarker.source_id == source.id))
    assert markers == 3


@needs_ffmpeg
def test_audio_is_transcribed(client: TestClient, db_session: Session, tmp_path: Path) -> None:
    content = make_media(tmp_path, "debrief.wav", ["-f", "lavfi", "-i", "sine=frequency=300:duration=20"])
    source = source_row(db_session, upload(client, content, "debrief.wav").json()["id"])
    assert source.status == "ready", source.error
    assert source.duration_seconds == 20 and source.review_key is None
    assert len(insights_of(db_session, str(source.id))) == 3
