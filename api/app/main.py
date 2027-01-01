import logging
import threading
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.auth import current_member, current_user_id
from app.config import get_settings
from app.pipeline import runner
from app.pipeline.runner import fail_interrupted, open_session
from app.routers import (
    ask,
    boards,
    drafts,
    drawings,
    events,
    home,
    insights,
    invites,
    me,
    opponents,
    patches,
    players,
    search,
    sources,
    team_comps,
    storage,
    tasks,
    teams,
    uploads,
    vods,
)
from app.services.patch_notes import check_if_due
from app.services.storage import InvalidPartsError, StorageError

logger = logging.getLogger(__name__)


def clear_abandoned_uploads() -> None:
    try:
        with open_session() as db:
            count = uploads.clear_abandoned(db)
        if count:
            logger.warning("Cleared %s abandoned upload(s)", count)
    except Exception:
        logger.exception("Could not clear abandoned uploads")


def check_patch_notes() -> None:
    try:
        with open_session() as db:
            check_if_due(db)
    except Exception:
        logger.exception("Could not check for new patch notes")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # Background processing doesn't survive a restart: fail what it left unfinished.
    if get_settings().database_url:
        try:
            with open_session() as db:
                count = fail_interrupted(db)
            if count:
                logger.warning("Marked %s interrupted file(s) as failed", count)
        except Exception:
            logger.exception("Could not check for interrupted processing")
        # In its own thread, so slow storage doesn't delay the start
        threading.Thread(target=clear_abandoned_uploads, daemon=True).start()
        threading.Thread(target=check_patch_notes, daemon=True).start()
    yield
    # Files still waiting are failed at the next start, instead of holding up the exit.
    runner.media_jobs.shutdown(wait=False, cancel_futures=True)


app = FastAPI(title="Ryze API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["ETag"],  # the browser reads each uploaded part's ETag
)

# Everything needs a signed-in team member, except /health, invite links and the local file routes,
# which check a signed URL because video tags and direct uploads cannot send headers.
for router in (
    players.router,
    opponents.router,
    uploads.router,
    vods.router,
    storage.router,
    search.router,
    ask.router,
    sources.router,
    insights.router,
    home.router,
    events.calendar_router,
    events.router,
    tasks.router,
    drawings.router,
    boards.router,
    drafts.router,
    team_comps.router,
    patches.router,
):
    app.include_router(router, dependencies=[Depends(current_member)])
# /me and /teams need a signed-in user; creating a team needs no membership yet, and the
# member and invite routes check membership and abilities themselves.
app.include_router(me.router, dependencies=[Depends(current_user_id)])
app.include_router(teams.router, dependencies=[Depends(current_user_id)])
# Invite links: the preview is public and redeeming checks sign-in itself.
app.include_router(invites.router)
app.include_router(uploads.signed_router)
app.include_router(storage.signed_router)


@app.exception_handler(StorageError)
def storage_error(request: Request, error: StorageError) -> JSONResponse:
    status = 400 if isinstance(error, InvalidPartsError) else 502
    return JSONResponse({"detail": str(error)}, status_code=status)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
