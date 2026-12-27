from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlparse

from pydantic import AliasChoices, Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Repo root is two levels above this file: ryze/api/app/config.py -> ryze/
REPO_ROOT = Path(__file__).resolve().parents[2]
API_DIR = REPO_ROOT / "api"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=REPO_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = ""
    # The project URL, used to check sign-in tokens. The web app's name for it works too.
    supabase_url: str = Field(
        default="", validation_alias=AliasChoices("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL")
    )
    use_stubs: bool = True
    # With stubs, each pipeline stage waits about this long, so the demo shows progress. 0 = no wait.
    stub_stage_seconds: float = 1.5

    deepgram_api_key: str = ""

    # Where uploaded media goes: a local folder for dev, or a private Cloudflare R2 bucket
    storage_backend: Literal["local", "r2"] = "local"
    storage_dir: str = "./storage"
    r2_account_id: str = ""
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""
    r2_bucket: str = ""

    # Upload limits, checked by POST /uploads/init. Template media does not count.
    max_file_mb: int = 500
    team_storage_gb: float = 2

    # Ask Ryze: questions answered from team records are unlimited. Questions that need the AI
    # model are limited per member per UTC day (0 turns the model off), and a model answer is
    # kept for the same member, question and evidence for ask_cache_minutes.
    ask_ai_questions_per_day: int = Field(default=2, ge=0)
    ask_cache_minutes: int = Field(default=30, ge=0)

    # GRID esports data. Off on the hosted demo, which has fictional teams only.
    grid_enabled: bool = False
    # Speech-to-text: Deepgram on the hosted demo, local Parakeet otherwise
    stt_engine: Literal["parakeet", "deepgram"] = "parakeet"

    # Reads League of Legends patch notes from Riot's public news pages, once a day
    patch_notes_enabled: bool = True

    discord_webhook_url: str = ""
    google_client_id: str = ""
    google_client_secret: str = ""

    # Browser origins allowed to call the API (the Next.js dev server)
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]

    # Invite links: the web app's address they open, and the secret that encrypts their tokens
    # so a head coach can copy the same link again. Set a long random INVITE_SECRET in production.
    web_base_url: str = "http://localhost:3000"
    invite_secret: str = "dev-invite-secret-change-me"

    @model_validator(mode="after")
    def require_private_invite_secret_for_public_web(self) -> "Settings":
        host = urlparse(self.web_base_url).hostname
        if host not in {"localhost", "127.0.0.1", "::1"} and self.invite_secret == "dev-invite-secret-change-me":
            raise ValueError("Set a private INVITE_SECRET when WEB_BASE_URL is not local")
        return self

    @property
    def storage_path(self) -> Path:
        """STORAGE_DIR resolved against the repo root when it is relative."""
        path = Path(self.storage_dir)
        return path if path.is_absolute() else (REPO_ROOT / path).resolve()


@lru_cache
def get_settings() -> Settings:
    return Settings()
