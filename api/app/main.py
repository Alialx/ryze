from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.routers import opponents, players, storage, uploads, vods
from app.services.storage import InvalidPartsError, StorageError

app = FastAPI(title="Ryze API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["ETag"],  # the browser reads each uploaded part's ETag
)

app.include_router(players.router)
app.include_router(opponents.router)
app.include_router(uploads.router)
app.include_router(vods.router)
app.include_router(storage.router)


@app.exception_handler(StorageError)
def storage_error(request: Request, error: StorageError) -> JSONResponse:
    status = 400 if isinstance(error, InvalidPartsError) else 502
    return JSONResponse({"detail": str(error)}, status_code=status)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
