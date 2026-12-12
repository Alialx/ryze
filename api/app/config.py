from functools import lru_cache
from pathlib import Path
from typing import Literal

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
    use_stubs: bool = True

    openrouter_api_key: str = ""
    deepgram_api_key: str = ""

    # Where uploaded media goes: a local folder for dev, or a private Cloudflare R2 bucket
    storage_backend: Literal["local", "r2"] = "local"
    storage_dir: str = "./storage"
    r2_account_id: str = ""
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""
    r2_bucket: str = ""

    discord_webhook_url: str = ""
    google_client_id: str = ""
    google_client_secret: str = ""

    # Browser origins allowed to call the API (the Next.js dev server)
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]

    @property
    def storage_path(self) -> Path:
        """STORAGE_DIR resolved against the repo root when it is relative."""
        path = Path(self.storage_dir)
        return path if path.is_absolute() else (REPO_ROOT / path).resolve()


@lru_cache
def get_settings() -> Settings:
    return Settings()
