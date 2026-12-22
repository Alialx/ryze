import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.auth import current_member, current_user_id
from app.config import get_settings
from app.pipeline.runner import fail_interrupted, open_session
from app.routers import (
    ask,
    events,
    home,
    invites,
    me,
    opponents,
    players,
    search,
    sources,
    storage,
    tasks,
    teams,
    uploads,
    vods,
)
from app.services.storage import InvalidPartsError, StorageError

logger = logging.getLogger(__name__)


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
    yield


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
    home.router,
    events.calendar_router,
    events.router,
    tasks.router,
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
