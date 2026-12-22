import pytest
from pydantic import ValidationError

from app.config import Settings


def test_public_web_origin_rejects_the_development_invite_secret() -> None:
    with pytest.raises(ValidationError):
        Settings(
            web_base_url="https://ryze.example",
            invite_secret="dev-invite-secret-change-me",
        )


def test_local_web_origin_keeps_the_development_default() -> None:
    settings = Settings(web_base_url="http://localhost:3000")

    assert settings.invite_secret == "dev-invite-secret-change-me"