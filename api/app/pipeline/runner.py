"""Runs a source through its stages in the background, saving progress as it goes.

After each stage starts, sources.stage is saved and published, so progress streams can
show it. Any failure sets status=failed with a readable message; stage keeps the stage
that failed. The temp folder is always deleted.
"""

import logging
import random
import tempfile
import time
import uuid
from collections.abc import Callable, Iterator
from concurrent.futures import Executor, ThreadPoolExecutor
from contextlib import AbstractContextManager, contextmanager
from pathlib import Path

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_session_factory
from app.models import GlossaryTerm, Opponent, Player, Source
from app.pipeline.progress import broker
from app.pipeline.stages import Job, PipelineError, stages_for
from app.services.llm import TagContext

logger = logging.getLogger(__name__)

GENERIC_ERROR = "Something went wrong while processing this file. Try processing it again."
INTERRUPTED_ERROR = "Processing was interrupted. Try processing it again."

# Videos and recordings wait their turn: ffmpeg already uses every core, so two at once
# finish no sooner and need twice the memory and disk. Tests replace this to run them inline.
media_jobs: Executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="media")


@contextmanager
def _new_session() -> Iterator[Session]:
    session = get_session_factory()()
    try:
        yield session
    finally:
        session.close()


# Tests replace this so the pipeline uses their rolled-back session.
open_session: Callable[[], AbstractContextManager[Session]] = _new_session


def progress_event(source: Source) -> dict:
    return {"status": source.status, "stage": source.stage, "error": source.error}


def _set(db: Session, source: Source, **values: object) -> None:
    for key, value in values.items():
        setattr(source, key, value)
    db.commit()
    broker.publish(source.id, progress_event(source))


def _pause() -> None:
    """With stubs, give each stage a moment, so the demo shows progress."""
    settings = get_settings()
    if settings.use_stubs and settings.stub_stage_seconds > 0:
        time.sleep(settings.stub_stage_seconds * random.uniform(0.67, 1.33))


def _job(db: Session, source: Source, workdir: Path) -> Job:
    glossary: dict[str, str] = {}
    for term in db.scalars(select(GlossaryTerm).where(GlossaryTerm.team_id == source.team_id)):
        for alias in term.aliases:
            glossary[alias.lower()] = term.term
    players = {p.ign: p.id for p in db.scalars(select(Player).where(Player.team_id == source.team_id))}
    opponents = {o.name: o.id for o in db.scalars(select(Opponent).where(Opponent.team_id == source.team_id))}
    return Job(
        db=db,
        source=source,
        workdir=workdir,
        glossary=glossary,
        context=TagContext(players=players, opponents=opponents, is_vod=source.kind == "vod"),
    )


def start_pipeline(source_id: uuid.UUID, kind: str) -> None:
    """Process a queued source, called as a FastAPI background task. Media stays queued until its turn."""
    if kind in ("vod", "audio"):
        media_jobs.submit(_run_media, source_id)
    else:
        run_pipeline(source_id)


def _run_media(source_id: uuid.UUID) -> None:
    try:
        run_pipeline(source_id)
    except Exception:  # nobody waits for the result, so it would be lost
        logger.exception("Processing source %s stopped unexpectedly", source_id)


def run_pipeline(source_id: uuid.UUID) -> None:
    """Process one queued source."""
    with open_session() as db:
        source = db.get(Source, source_id)
        if source is None or source.status != "queued":
            return
        stage_name = "detect_kind"
        try:
            with tempfile.TemporaryDirectory(prefix="ryze-pipeline-") as folder:
                job = _job(db, source, Path(folder))
                _set(db, source, status="processing", stage=stage_name, error=None)
                for stage in stages_for(source.kind):
                    stage_name = stage.__name__
                    if source.stage != stage_name:
                        _set(db, source, stage=stage_name)
                    _pause()
                    stage(job)
                _set(db, source, status="ready", stage=None)
        except Exception as error:
            message = str(error) if isinstance(error, PipelineError) else GENERIC_ERROR
            if not isinstance(error, PipelineError):
                logger.exception("Processing source %s failed in %s", source_id, stage_name)
            db.rollback()
            source = db.get(Source, source_id)
            if source is not None:
                _set(db, source, status="failed", stage=stage_name, error=message)


def fail_interrupted(db: Session) -> int:
    """At start-up, fail files a stopped server left queued or processing, so none hang."""
    result = db.execute(
        update(Source)
        .where(Source.status.in_(("queued", "processing")))
        .values(status="failed", stage="interrupted", error=INTERRUPTED_ERROR)
    )
    db.commit()
    return result.rowcount
