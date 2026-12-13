"""Build the template team that every judge's access code copies.

Run from the api/ folder:  uv run python -m scripts.build_template

It loads template/data/*.json into the "Ryze Demo" team (fictional names, no GRID data)
and uploads the files in template/media/ to storage under template/, once. Copies made
when a code is redeemed share these files and never upload media again.

Running it again replaces the template's rows. Teams already copied are not changed.
Media files are optional: add them to template/media/ and run the script again.
"""

from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app import models as m
from app.db import get_session_factory
from app.services.storage import Storage, get_storage
from seed.seed import load_data, seed, stable_id

TEMPLATE_DIR = Path(__file__).resolve().parents[1] / "template"
DATA_DIR = TEMPLATE_DIR / "data"
MEDIA_DIR = TEMPLATE_DIR / "media"


@dataclass
class MediaReport:
    uploaded: list[str]
    already_stored: list[str]
    missing: list[str]


def template_team_id():
    return stable_id("team", load_data(DATA_DIR).team["key"])


def attach_media(session: Session, storage: Storage, media_dir: Path = MEDIA_DIR) -> MediaReport:
    """Upload each template source's file, if it is in media_dir, and record its real size."""
    report = MediaReport([], [], [])
    sources = session.scalars(select(m.Source).where(m.Source.team_id == template_team_id())).all()
    for source in sources:
        source.storage_backend = storage.name
        path = media_dir / source.filename
        stored_size = storage.size(source.object_key)
        if path.is_file():
            size = path.stat().st_size
            if stored_size == size:
                report.already_stored.append(source.filename)
            else:
                storage.upload_file(path, source.object_key, source.mime or "application/octet-stream")
                report.uploaded.append(source.filename)
            source.size_bytes = size
        elif stored_size is not None:
            source.size_bytes = stored_size
            report.already_stored.append(source.filename)
        else:
            report.missing.append(source.filename)
    session.flush()
    return report


def build_template(session: Session, storage: Storage, now: datetime | None = None) -> tuple[dict, MediaReport]:
    """Load the template rows and media. Does not commit."""
    counts = seed(session, now=now, data_dir=DATA_DIR)
    # Copies move their dates forward by the days since this moment.
    session.execute(
        update(m.Team).where(m.Team.id == template_team_id()).values(created_at=now or datetime.now(UTC))
    )
    return counts, attach_media(session, storage)


def main() -> None:
    storage = get_storage()
    with get_session_factory()() as session:
        counts, media = build_template(session, storage)
        session.commit()
    print("Template team built:")
    for table, count in counts.items():
        print(f"  {table:<15} {count}")
    print(f"\nMedia in {storage.name} storage under template/:")
    for name in media.uploaded:
        print(f"  uploaded        {name}")
    for name in media.already_stored:
        print(f"  already there   {name}")
    for name in media.missing:
        print(f"  missing         {name}")
    if media.missing:
        print(f"\nAdd the missing files to {MEDIA_DIR} and run this again.")


if __name__ == "__main__":
    main()
