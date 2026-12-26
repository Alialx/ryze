"""Role invite links: get-or-create, reset, preview and redeem."""

import hashlib
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from app.auth import current_user_id
from app.config import get_settings
from app.main import app
from app.services.invites import issue_invite
from seed.seed import stable_id
from tests.conftest import DEV_TEAM_ID

JUNGLE = stable_id("player", "jungle")
MID = stable_id("player", "mid")


def client_for(user_id: uuid.UUID | None = None) -> TestClient:
    return TestClient(app, headers={"Authorization": f"Bearer test-{user_id or uuid.uuid4()}"})


def links(client: TestClient) -> dict[str, str]:
    response = client.get(f"/teams/{DEV_TEAM_ID}/invites")
    assert response.status_code == 200, response.text
    return {link["role"]: link["url"] for link in response.json()}


def token_of(url: str) -> str:
    return url.rsplit("/join/", 1)[1]


def test_one_stable_link_per_role(db_session: Session, client: TestClient) -> None:
    first = links(client)
    assert set(first) == {"coach", "analyst", "player"}
    base = get_settings().web_base_url.rstrip("/")
    assert all(url.startswith(f"{base}/join/") for url in first.values())
    assert links(client) == first

    # Only the hash and an encrypted copy are stored, never the plain token.
    token = token_of(first["coach"])
    row = db_session.scalar(
        select(m.TeamInvite).where(m.TeamInvite.token_hash == hashlib.sha256(token.encode()).hexdigest())
    )
    assert row is not None and token not in row.token_ciphertext
    expiry = row.expires_at - datetime.now(UTC)
    assert timedelta(days=13, hours=23) < expiry <= timedelta(days=14)


def test_reset_revokes_the_old_link(db_session: Session, client: TestClient) -> None:
    old = links(client)
    response = client.post(f"/teams/{DEV_TEAM_ID}/invites/coach/reset")
    assert response.status_code == 200
    new_url = response.json()["url"]
    assert new_url != old["coach"]
    assert links(client) == {**old, "coach": new_url}
    assert client.get(f"/invites/{token_of(old['coach'])}").status_code == 410
    assert client.get(f"/invites/{token_of(new_url)}").status_code == 200
    active = db_session.scalars(
        select(m.TeamInvite).where(m.TeamInvite.team_id == DEV_TEAM_ID, m.TeamInvite.revoked_at.is_(None))
    ).all()
    assert sorted(i.role for i in active) == ["analyst", "coach", "player"]


def test_head_coaches_cannot_be_invited(client: TestClient) -> None:
    assert client.post(f"/teams/{DEV_TEAM_ID}/invites/head_coach/reset").status_code == 422
    with pytest.raises(ValueError):
        issue_invite(None, DEV_TEAM_ID, "head_coach", uuid.uuid4())


def test_coaches_copy_links_but_cannot_reset_them(client: TestClient, client_as) -> None:
    coach = client_as("coach")
    assert links(coach) == links(client)
    assert coach.post(f"/teams/{DEV_TEAM_ID}/invites/coach/reset").status_code == 403


@pytest.mark.parametrize("role", ["analyst", "player"])
def test_analysts_and_players_cannot_see_or_reset_links(client_as, role: str) -> None:
    other = client_as(role)
    assert other.get(f"/teams/{DEV_TEAM_ID}/invites").status_code == 403
    assert other.post(f"/teams/{DEV_TEAM_ID}/invites/coach/reset").status_code == 403


def test_links_of_another_team_are_hidden(client: TestClient) -> None:
    assert client.get(f"/teams/{uuid.uuid4()}/invites").status_code == 404


def test_preview_works_signed_out_and_lists_the_roster_for_players(
    client: TestClient, client_as
) -> None:
    client_as("player")  # links the jungle player
    urls = links(client)
    signed_out = TestClient(app)
    preview = signed_out.get(f"/invites/{token_of(urls['player'])}").json()
    assert preview["team_name"] == "Team Ryze" and preview["role"] == "player"
    assert preview["already_member"] is False
    taken = {p["id"]: p["taken"] for p in preview["players"]}
    assert len(taken) == 5 and taken[str(JUNGLE)] and not taken[str(MID)]

    coach = signed_out.get(f"/invites/{token_of(urls['coach'])}").json()
    assert coach["role"] == "coach" and coach["players"] is None
    assert client.get(f"/invites/{token_of(urls['coach'])}").json()["already_member"] is True


def test_unknown_and_expired_links(db_session: Session, client: TestClient) -> None:
    assert client.get("/invites/not-a-real-token").status_code == 404
    token = token_of(links(client)["analyst"])
    invite = db_session.scalar(
        select(m.TeamInvite).where(
            m.TeamInvite.team_id == DEV_TEAM_ID,
            m.TeamInvite.role == "analyst",
            m.TeamInvite.revoked_at.is_(None),
        )
    )
    invite.expires_at = datetime.now(UTC) - timedelta(minutes=1)
    db_session.commit()
    assert client.get(f"/invites/{token}").status_code == 410
    assert client_for().post(f"/invites/{token}/redeem", data={"display_name": "Late"}).status_code == 410
    # The head coach's list replaces the expired link.
    assert token_of(links(client)["analyst"]) != token


@pytest.mark.parametrize("role", ["coach", "analyst"])
def test_redeem_joins_with_the_links_role(client: TestClient, role: str) -> None:
    token = token_of(links(client)[role])
    user_id = uuid.uuid4()
    joiner = client_for(user_id)
    response = joiner.post(f"/invites/{token}/redeem", data={"display_name": " Sam ", "avatar_path": "/avatars/a3.svg"})
    assert response.status_code == 200, response.text
    me = response.json()
    assert (me["role"], me["display_name"], me["avatar_url"]) == (role, "Sam", "/avatars/a3.svg")
    assert me["team"]["id"] == str(DEV_TEAM_ID) and me["player"] is None
    assert joiner.get("/me").json()["role"] == role

    # Opening the link again is a no-op, and the preview says so.
    assert joiner.get(f"/invites/{token}").json()["already_member"] is True
    again = joiner.post(f"/invites/{token}/redeem", data={"display_name": "Other"}).json()
    assert (again["role"], again["display_name"]) == (role, "Sam")


def test_redeem_defaults_to_the_first_placeholder_and_checks_input(client: TestClient) -> None:
    token = token_of(links(client)["coach"])
    assert client_for().post(f"/invites/{token}/redeem", data={"display_name": "  "}).status_code == 422
    assert client_for().post(
        f"/invites/{token}/redeem", data={"display_name": "Kai", "avatar_path": "/elsewhere.svg"}
    ).status_code == 422
    assert client_for().post(
        f"/invites/{token}/redeem", data={"display_name": "Kai", "player_id": str(MID)}
    ).status_code == 422
    me = client_for().post(f"/invites/{token}/redeem", data={"display_name": "Kai"}).json()
    assert me["avatar_url"] == "/avatars/a1.svg"


def test_players_pick_a_free_roster_entry(client: TestClient, client_as) -> None:
    client_as("player")  # takes the jungle player
    token = token_of(links(client)["player"])
    joiner = client_for()
    assert joiner.post(f"/invites/{token}/redeem", data={"display_name": "Mia"}).status_code == 422
    assert joiner.post(
        f"/invites/{token}/redeem", data={"display_name": "Mia", "player_id": str(uuid.uuid4())}
    ).status_code == 422
    assert joiner.post(
        f"/invites/{token}/redeem", data={"display_name": "Mia", "player_id": str(JUNGLE)}
    ).status_code == 409
    me = joiner.post(
        f"/invites/{token}/redeem", data={"display_name": "Mia", "player_id": str(MID)}
    ).json()
    assert me["role"] == "player" and me["player"]["id"] == str(MID)
    # The roster entry is now taken for the next player.
    preview = client.get(f"/invites/{token}").json()
    assert {p["id"]: p["taken"] for p in preview["players"]}[str(MID)] is True


def test_members_of_another_team_cannot_join(db_session: Session, client: TestClient) -> None:
    other_team = m.Team(id=uuid.uuid4(), name="Other Team")
    user_id = uuid.uuid4()
    db_session.add(other_team)
    db_session.flush()
    db_session.add(
        m.TeamMember(
            id=uuid.uuid4(), team_id=other_team.id, user_id=user_id, role="head_coach", display_name="Other"
        )
    )
    db_session.commit()
    token = token_of(links(client)["coach"])
    outsider = client_for(user_id)
    assert outsider.get(f"/invites/{token}").json()["already_member"] is False
    response = outsider.post(f"/invites/{token}/redeem", data={"display_name": "Other"})
    assert response.status_code == 409
    assert outsider.get("/me").json()["team"]["id"] == str(other_team.id)


def test_redeem_needs_sign_in(client: TestClient) -> None:
    token = token_of(links(client)["coach"])
    app.dependency_overrides.pop(current_user_id)
    response = TestClient(app).post(f"/invites/{token}/redeem", data={"display_name": "Nobody"})
    assert response.status_code == 401
