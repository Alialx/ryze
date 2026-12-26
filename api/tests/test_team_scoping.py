import time
import uuid
from pathlib import Path
from types import SimpleNamespace

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import Header
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import auth
from app import models as m
from app.config import get_settings
from app.db import get_db
from app.main import app
from app.services.storage import original_key
from tests.conftest import DEV_TEAM_ID
from tests.test_uploads import complete, init, put_parts, quick_hash

SUPABASE_URL = "https://test-project.supabase.co"
KEY = ec.generate_private_key(ec.SECP256R1())


def make_token(user_id: uuid.UUID, key=KEY, **changes) -> str:
    claims = {
        "sub": str(user_id),
        "aud": "authenticated",
        "iss": f"{SUPABASE_URL}/auth/v1",
        "exp": int(time.time()) + 60,
        **changes,
    }
    return jwt.encode(claims, key, algorithm="ES256")


@pytest.fixture(autouse=True)
def signing_key(monkeypatch: pytest.MonkeyPatch) -> None:
    """Tokens are checked for real, against a local key instead of Supabase's."""
    monkeypatch.setattr(get_settings(), "supabase_url", SUPABASE_URL)
    key = SimpleNamespace(key=KEY.public_key())
    client = SimpleNamespace(get_signing_key_from_jwt=lambda token: key)
    monkeypatch.setattr(auth, "jwks_client", lambda url: client)


@pytest.fixture
def other(client: TestClient, db_session: Session) -> TestClient:
    """A coach of a second team with one player, one opponent and one VOD."""
    team_id, user_id = uuid.uuid4(), uuid.uuid4()
    db_session.add(m.Team(id=team_id, name="Other team"))
    db_session.flush()
    db_session.add_all(
        [
            m.Player(id=uuid.uuid4(), team_id=team_id, ign="Other Mid", role="mid"),
            m.Opponent(id=uuid.uuid4(), team_id=team_id, name="Team Delta"),
            m.TeamMember(
                id=uuid.uuid4(),
                user_id=user_id,
                team_id=team_id,
                role="head_coach",
                display_name="Head coach",
            ),
        ]
    )
    db_session.commit()
    second = TestClient(app, headers={"Authorization": f"Bearer {make_token(user_id)}"})
    # The first client keeps its fixed user; this one goes through the real token check.
    dev_user = app.dependency_overrides[auth.current_user_id]
    app.dependency_overrides[auth.current_user_id] = pick_user(dev_user)
    return second


def pick_user(dev_user):
    def user(authorization: str | None = Header(default=None)) -> uuid.UUID:
        if authorization and authorization.startswith("Bearer test-"):
            return dev_user(authorization)
        return auth.current_user_id(authorization) if authorization else dev_user()

    return user


def test_lists_only_show_your_team(client: TestClient, other: TestClient) -> None:
    assert [p["ign"] for p in other.get("/players").json()] == ["Other Mid"]
    assert [o["name"] for o in other.get("/opponents").json()] == ["Team Delta"]
    assert len(client.get("/players").json()) == 5
    assert "Team Delta" not in [o["name"] for o in client.get("/opponents").json()]


def test_another_teams_vod_is_not_found(
    client: TestClient, other: TestClient, db_session: Session, test_settings: Path
) -> None:
    vod_id = uuid.uuid4()
    key = original_key(vod_id, "mp4")
    db_session.add(
        m.Source(id=vod_id, team_id=DEV_TEAM_ID, kind="vod", filename="a.mp4", object_key=key)
    )
    db_session.commit()
    (test_settings / key).parent.mkdir(parents=True)
    (test_settings / key).write_bytes(b"video")
    assert client.get(f"/vods/{vod_id}/playback").status_code == 200
    assert other.get(f"/vods/{vod_id}/playback").status_code == 404


def test_uploads_stay_in_their_team(client: TestClient, other: TestClient) -> None:
    mine = init(client, b"video").json()
    parts = put_parts(client, mine, b"video")
    source = {"source_id": mine["source"]["id"]}
    assert complete(other, mine, parts).status_code == 404
    assert other.post("/uploads/abort", json=source).status_code == 404
    assert complete(client, mine, parts).status_code == 200

    # The same file in another team is a new upload, not a link to this one.
    theirs = init(other, b"video").json()
    assert theirs["duplicate"] is False
    assert theirs["source"]["id"] != mine["source"]["id"]


def test_failed_retry_keeps_shared_template_files(
    client: TestClient, db_session: Session, test_settings: Path
) -> None:
    """A cloned source's file belongs to every team, so one team cannot delete it."""
    shared = test_settings / "sources" / "template" / "original.mp4"
    shared.parent.mkdir(parents=True)
    shared.write_bytes(b"shared")
    db_session.add(
        m.Source(
            id=uuid.uuid4(),
            team_id=DEV_TEAM_ID,
            kind="vod",
            filename="a.mp4",
            object_key="sources/template/original.mp4",
            quick_hash=quick_hash(b"shared"),
            status="failed",
        )
    )
    db_session.commit()
    assert init(client, b"shared").json()["duplicate"] is False
    assert shared.read_bytes() == b"shared"


def test_role_header_cannot_change_the_server_membership(other: TestClient) -> None:
    for role in (None, "player", "admin"):
        headers = {"X-Ryze-Role": role} if role else None
        response = other.get("/players", headers=headers)
        assert response.status_code == 200
        assert [player["ign"] for player in response.json()] == ["Other Mid"]


def test_signed_in_without_a_team(db_session: Session) -> None:
    app.dependency_overrides[get_db] = lambda: db_session
    try:
        response = TestClient(app).get(
            "/players", headers={"Authorization": f"Bearer {make_token(uuid.uuid4())}"}
        )
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 401
    assert response.json()["detail"] == "Enter an access code to continue"


def test_token_checks() -> None:
    user_id = uuid.uuid4()
    assert auth.current_user_id(f"Bearer {make_token(user_id)}") == user_id
    other_key = ec.generate_private_key(ec.SECP256R1())
    unsigned = jwt.encode({"sub": str(user_id), "aud": "authenticated"}, None, algorithm="none")
    for header in (
        None,
        "Basic abc",
        "Bearer not-a-token",
        f"Bearer {unsigned}",
        f"Bearer {make_token(user_id, key=other_key)}",
        f"Bearer {make_token(user_id, exp=int(time.time()) - 60)}",
        f"Bearer {make_token(user_id, aud='anon')}",
        f"Bearer {make_token(user_id, iss='https://evil.example/auth/v1')}",
    ):
        with pytest.raises(auth.HTTPException) as error:
            auth.current_user_id(header)
        assert error.value.status_code == 401


def test_small_clock_differences_are_allowed() -> None:
    """A new token looks like it is from the future when this computer's clock runs behind."""
    user_id = uuid.uuid4()
    now = int(time.time())
    assert auth.current_user_id(f"Bearer {make_token(user_id, iat=now + 5)}") == user_id
    with pytest.raises(auth.HTTPException):
        auth.current_user_id(f"Bearer {make_token(user_id, iat=now + 600)}")


def test_every_route_needs_a_member() -> None:
    """New routers must be added with the current_member dependency."""
    open_paths = {
        "/health",
        "/files/{key}",
        "/invites/{token}",
        "/uploads/{source_id}/parts/{part_number}",
    }
    paths = app.openapi()["paths"]
    assert len(paths) >= 9
    client = TestClient(app)
    app.dependency_overrides[get_db] = lambda: None
    try:
        for path, methods in paths.items():
            if path in open_paths:
                continue
            for method in methods:
                url = path.replace("{vod_id}", str(uuid.uuid4()))
                assert client.request(method, url).status_code == 401, (method, path)
    finally:
        app.dependency_overrides.clear()
