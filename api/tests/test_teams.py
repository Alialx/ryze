"""Creating a team from a claimed access code, members and profiles."""

import uuid
from datetime import UTC, datetime, timedelta
from io import BytesIO
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image as PILImage
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app import models as m
from app.main import app
from app.services.images import MAX_IMAGE_BYTES
from tests.conftest import DEV_TEAM_ID

png_buffer = BytesIO()
PILImage.new("RGB", (2, 2), (90, 85, 237)).save(png_buffer, format="PNG")
PNG = png_buffer.getvalue()


def client_for(user_id: uuid.UUID) -> TestClient:
    return TestClient(app, headers={"Authorization": f"Bearer test-{user_id}"})


@pytest.fixture
def newcomer(db_session: Session, client_as) -> tuple[uuid.UUID, TestClient]:
    """A signed-in user with no team, and the seeded dev team as the template."""
    db_session.execute(text("UPDATE teams SET is_template = false WHERE is_template"))
    db_session.execute(text("UPDATE teams SET is_template = true WHERE id = :id"), {"id": DEV_TEAM_ID})
    db_session.commit()
    user_id = uuid.uuid4()
    return user_id, client_for(user_id)


def claim(
    db: Session,
    user_id: uuid.UUID,
    minutes_ago: int = 1,
    teams_per_code: int | None = None,
) -> m.AccessCode:
    code = m.AccessCode(
        id=uuid.uuid4(),
        code_hash="not-used-here",
        label=f"T{uuid.uuid4().hex[:8]}",
        max_uses=teams_per_code,
        expires_at=datetime.now(UTC) + timedelta(days=1),
    )
    db.add(code)
    db.flush()
    db.add(
        m.AccessCodeClaim(
            id=uuid.uuid4(),
            code_id=code.id,
            user_id=user_id,
            claimed_at=datetime.now(UTC) - timedelta(minutes=minutes_ago),
        )
    )
    db.commit()
    return code


def team_count(db: Session) -> int:
    return db.scalar(select(func.count()).select_from(m.Team))


def test_creating_a_team_needs_an_active_claim(db_session: Session, newcomer) -> None:
    user_id, client = newcomer
    before = team_count(db_session)
    response = client.post("/teams", data={"name": "Night Owls"})
    assert response.status_code == 403
    claim(db_session, user_id, minutes_ago=31)
    assert client.post("/teams", data={"name": "Night Owls"}).status_code == 403
    assert team_count(db_session) == before


def test_creating_a_team_copies_the_template_and_makes_a_head_coach(
    db_session: Session, newcomer
) -> None:
    user_id, client = newcomer
    code = claim(db_session, user_id)
    response = client.post("/teams", data={"name": "  Night   Owls "})
    assert response.status_code == 201, response.text
    me = response.json()
    assert me["role"] == "head_coach" and me["team"]["name"] == "Night Owls"
    assert me["team"]["logo_url"] is None
    assert me["avatar_url"] == "/avatars/a1.svg"

    team_id = uuid.UUID(me["team"]["id"])
    assert team_id != DEV_TEAM_ID
    template_players = db_session.scalar(
        select(func.count()).select_from(m.Player).where(m.Player.team_id == DEV_TEAM_ID)
    )
    copied = db_session.scalar(
        select(func.count()).select_from(m.Player).where(m.Player.team_id == team_id)
    )
    assert copied == template_players > 0
    db_session.refresh(code)
    access_claim = db_session.scalar(select(m.AccessCodeClaim).where(m.AccessCodeClaim.user_id == user_id))
    assert access_claim.team_id == team_id and access_claim.redeemed_at is None
    assert code.uses == 0
    member = db_session.scalar(select(m.TeamMember).where(m.TeamMember.user_id == user_id))
    assert (member.team_id, member.role, member.player_id) == (team_id, "head_coach", None)

    # The new head coach now works in their own team.
    assert client.get("/me").json()["team"]["id"] == str(team_id)
    assert client.post("/teams", data={"name": "Another"}).status_code == 409


def test_finishing_a_team_counts_the_code_once(db_session: Session, newcomer) -> None:
    user_id, client = newcomer
    code = claim(db_session, user_id)
    team_id = client.post("/teams", data={"name": "Night Owls"}).json()["team"]["id"]

    assert client.post(f"/teams/{team_id}/finish").status_code == 204
    assert client.post(f"/teams/{team_id}/finish").status_code == 204
    db_session.refresh(code)
    access_claim = db_session.scalar(
        select(m.AccessCodeClaim).where(m.AccessCodeClaim.user_id == user_id)
    )
    assert code.uses == 1 and access_claim.redeemed_at is not None


def test_finish_enforces_the_completed_team_cap(db_session: Session, newcomer) -> None:
    first_user, first_client = newcomer
    code = claim(db_session, first_user, teams_per_code=1)
    second_user = uuid.uuid4()
    db_session.add(
        m.AccessCodeClaim(
            id=uuid.uuid4(),
            code_id=code.id,
            user_id=second_user,
            claimed_at=datetime.now(UTC),
        )
    )
    db_session.commit()

    first_team = first_client.post("/teams", data={"name": "First Team"}).json()["team"]["id"]
    second_client = client_for(second_user)
    second_team = second_client.post("/teams", data={"name": "Second Team"}).json()["team"]["id"]
    assert first_client.post(f"/teams/{first_team}/finish").status_code == 204
    assert second_client.post(f"/teams/{second_team}/finish").status_code == 409
    db_session.refresh(code)
    assert code.uses == 1


def test_only_head_coaches_can_finish_team_setup(client: TestClient, client_as) -> None:
    player = client_as("player")
    assert player.post(f"/teams/{DEV_TEAM_ID}/finish").status_code == 403


def test_team_name_is_checked(db_session: Session, newcomer) -> None:
    user_id, client = newcomer
    claim(db_session, user_id)
    assert client.post("/teams", data={"name": "   "}).status_code == 422
    assert client.post("/teams", data={"name": "x" * 61}).status_code == 422


def test_logo_is_stored_under_the_team(db_session: Session, newcomer, test_settings: Path) -> None:
    user_id, client = newcomer
    claim(db_session, user_id)
    response = client.post(
        "/teams", data={"name": "Logo Team"}, files={"logo": ("logo.png", PNG, "image/png")}
    )
    assert response.status_code == 201, response.text
    team_id = response.json()["team"]["id"]
    team = db_session.get(m.Team, uuid.UUID(team_id))
    assert team.logo_url.startswith(f"storage:teams/{team_id}/logo-") and team.logo_url.endswith(".png")
    key = team.logo_url.removeprefix("storage:")
    assert (test_settings / key).read_bytes() == PNG
    url = response.json()["team"]["logo_url"]
    assert url.startswith(f"/files/{key}?expires=")
    assert client.get(url).content == PNG


@pytest.mark.parametrize(
    ("content", "status"),
    [
        (b"GIF89a" + b"\x00" * 64, 415),
        (b"\x89PNG\r\n\x1a\n" + b"\x00" * 64, 422),
        (b"\x89PNG\r\n\x1a\n" + b"\x00" * MAX_IMAGE_BYTES, 413),
    ],
)
def test_bad_logos_are_rejected(db_session: Session, newcomer, content: bytes, status: int) -> None:
    user_id, client = newcomer
    code = claim(db_session, user_id)
    before = team_count(db_session)
    response = client.post(
        "/teams", data={"name": "Bad Logo"}, files={"logo": ("logo.png", content, "image/png")}
    )
    assert response.status_code == status
    assert team_count(db_session) == before
    db_session.refresh(code)
    assert db_session.scalar(
        select(m.AccessCodeClaim).where(m.AccessCodeClaim.user_id == user_id)
    ).team_id is None


def test_members_list(client: TestClient, client_as) -> None:
    client_as("player")
    members = client.get(f"/teams/{DEV_TEAM_ID}/members").json()
    assert {x["role"] for x in members} == {"head_coach", "player"}
    assert all(x["avatar_url"] == "/avatars/a1.svg" for x in members)
    assert client.get(f"/teams/{uuid.uuid4()}/members").status_code == 404


def me_id(client: TestClient) -> str:
    return client.headers["Authorization"].removeprefix("Bearer test-")


def add_saved_ask_data(db_session: Session, user_id: uuid.UUID) -> None:
    now = datetime.now(UTC)
    db_session.add_all(
        [
            m.AskTurn(
                id=uuid.uuid4(),
                team_id=DEV_TEAM_ID,
                user_id=user_id,
                chat_id=uuid.uuid4(),
                question="What did the staff discuss?",
                kind="ai",
                answer={"answer": "Staff-only conversation", "claims": []},
                created_at=now,
            ),
            m.AskCache(
                id=uuid.uuid4(),
                team_id=DEV_TEAM_ID,
                user_id=user_id,
                cache_key="a" * 64,
                answer={"answer": "Staff-only cached answer"},
                expires_at=now + timedelta(days=1),
            ),
        ]
    )
    db_session.commit()


def assert_no_saved_ask_data(db_session: Session, user_id: uuid.UUID) -> None:
    turns = db_session.scalar(
        select(func.count()).select_from(m.AskTurn).where(m.AskTurn.team_id == DEV_TEAM_ID, m.AskTurn.user_id == user_id)
    )
    cached = db_session.scalar(
        select(func.count()).select_from(m.AskCache).where(m.AskCache.team_id == DEV_TEAM_ID, m.AskCache.user_id == user_id)
    )
    assert turns == 0 and cached == 0


def test_the_last_head_coach_cannot_be_demoted_or_removed(client: TestClient, client_as) -> None:
    myself = me_id(client)
    url = f"/teams/{DEV_TEAM_ID}/members/{myself}"
    assert client.patch(url, json={"role": "coach"}).status_code == 409
    assert client.delete(url).status_code == 409

    # With a second head coach, either one can step down.
    other = client_as("head_coach")
    assert client.patch(url, json={"role": "coach"}).json()["role"] == "coach"
    assert client.get("/me").json()["role"] == "coach"
    other_url = f"/teams/{DEV_TEAM_ID}/members/{me_id(other)}"
    assert other.patch(other_url, json={"role": "analyst"}).status_code == 409
    assert other.delete(url).status_code == 204
    assert client.get("/me").status_code == 401


def test_only_head_coaches_manage_members(client: TestClient, client_as, db_session: Session) -> None:
    coach, player = client_as("coach"), client_as("player")
    player_url = f"/teams/{DEV_TEAM_ID}/members/{me_id(player)}"
    assert coach.patch(player_url, json={"role": "coach"}).status_code == 403
    assert coach.delete(player_url).status_code == 403
    assert client.patch(f"/teams/{DEV_TEAM_ID}/members/{uuid.uuid4()}", json={"role": "coach"}).status_code == 404
    assert client.patch(player_url, json={"role": "boss"}).status_code == 422

    player_id = uuid.UUID(me_id(player))
    add_saved_ask_data(db_session, player_id)
    # Leaving the player role drops the roster link.
    assert client.patch(player_url, json={"role": "analyst"}).json()["role"] == "analyst"
    assert_no_saved_ask_data(db_session, player_id)
    me = player.get("/me").json()
    assert me["role"] == "analyst" and me["player"] is None
    add_saved_ask_data(db_session, player_id)
    assert client.delete(player_url).status_code == 204
    assert_no_saved_ask_data(db_session, player_id)
    assert player.get("/me").status_code == 401


def test_profile_updates(client: TestClient, test_settings: Path) -> None:
    me = client.patch("/me/profile", data={"display_name": "  Coach   Kim "}).json()
    assert me["display_name"] == "Coach Kim"
    assert client.patch("/me/profile", data={"display_name": ""}).status_code == 422
    assert client.patch("/me/profile", data={"avatar_path": "/avatars/a4.svg"}).json()["avatar_url"] == "/avatars/a4.svg"
    assert client.patch("/me/profile", data={"avatar_path": "https://example.com/x.png"}).status_code == 422

    uploaded = client.patch("/me/profile", files={"avatar_file": ("me.png", PNG, "image/png")}).json()
    assert uploaded["avatar_url"].startswith(f"/files/avatars/{me_id(client)}/avatar-")
    stored = next((test_settings / "avatars" / me_id(client)).iterdir())
    # Choosing a placeholder again deletes the uploaded file.
    client.patch("/me/profile", data={"avatar_path": "/avatars/a2.svg"})
    assert not stored.exists()
    assert client.patch(
        "/me/profile", files={"avatar_file": ("me.txt", b"hello", "text/plain")}
    ).status_code == 415
