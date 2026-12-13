import uuid

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import models as m
from app.auth import Member, current_user_id
from app.main import app
from app.permissions import require_coach, visible_action_items, visible_insights
from seed.seed import stable_id
from tests.conftest import DEV_TEAM_ID
from tests.test_uploads import quick_hash

JUNGLE = stable_id("player", "jungle")
MID = stable_id("player", "mid")
PLAYER = {"X-Ryze-Role": "player"}


def user_id() -> uuid.UUID:
    return app.dependency_overrides[current_user_id]()


@pytest.fixture
def player(client: TestClient, db_session: Session) -> TestClient:
    """The same user as client, who is also Player Jungle in the dev team."""
    db_session.add(
        m.Membership(id=uuid.uuid4(), user_id=user_id(), team_id=DEV_TEAM_ID, role="player", player_id=JUNGLE)
    )
    db_session.commit()
    return client


def init(client: TestClient, filename: str, player_id: uuid.UUID | None = None, headers=None):
    content = filename.encode() * 10
    body = {"filename": filename, "size_bytes": len(content), "mime": "", "quick_hash": quick_hash(content)}
    if player_id:
        body["player_id"] = str(player_id)
    return client.post("/uploads/init", json=body, headers=headers)


def test_players_upload_audio_images_and_notes_about_themselves(player: TestClient) -> None:
    response = init(player, "my-debrief.m4a", headers=PLAYER)
    assert response.status_code == 200, response.text
    assert response.json()["source"]["player_id"] == str(JUNGLE)
    assert init(player, "my-notes.jpg", JUNGLE, headers=PLAYER).status_code == 200
    assert init(player, "my-notes.md", headers=PLAYER).status_code == 200


def test_players_cannot_upload_other_kinds_or_tag_others(player: TestClient) -> None:
    response = init(player, "scrim.mp4", headers=PLAYER)
    assert response.status_code == 403
    assert response.json()["detail"] == "Players can upload audio, images and notes only"
    assert init(player, "stats.xlsx", headers=PLAYER).status_code == 403
    assert init(player, "mid-debrief.m4a", MID, headers=PLAYER).status_code == 403


def test_coaches_tag_any_player_of_their_team(client: TestClient) -> None:
    response = init(client, "mid-vod.mp4", MID)
    assert response.status_code == 200
    assert response.json()["source"]["player_id"] == str(MID)
    assert init(client, "stranger.mp4", uuid.uuid4()).status_code == 404


def test_players_cannot_finish_or_cancel_a_coachs_upload(player: TestClient) -> None:
    upload = init(player, "coach-vod.mp4").json()
    body = {"source_id": upload["source"]["id"]}
    assert player.post("/uploads/abort", json=body, headers=PLAYER).status_code == 404
    assert player.post("/uploads/abort", json=body).status_code == 200


def test_insight_and_action_item_filters(db_session: Session, client: TestClient) -> None:
    db_session.add(
        m.Insight(
            id=uuid.uuid4(), team_id=DEV_TEAM_ID, source_id=stable_id("source", "vod_alpha_g2"),
            text="Staff only", status="approved", visibility="staff_only",
        )
    )
    db_session.flush()
    coach = Member(uuid.uuid4(), DEV_TEAM_ID, "coach", None)
    jungle = Member(uuid.uuid4(), DEV_TEAM_ID, "player", JUNGLE)

    def count(statement):
        return db_session.scalar(select(func.count()).select_from(statement.subquery()))

    everything = count(select(m.Insight).where(m.Insight.team_id == DEV_TEAM_ID))
    approved_team = count(
        select(m.Insight).where(
            m.Insight.team_id == DEV_TEAM_ID, m.Insight.status == "approved", m.Insight.visibility == "team"
        )
    )
    assert count(visible_insights(select(m.Insight), coach)) == everything
    assert count(visible_insights(select(m.Insight), jungle)) == approved_team < everything

    seen = db_session.scalars(visible_action_items(select(m.ActionItem), jungle)).all()
    assert seen and all(item.player_id == JUNGLE for item in seen)
    assert count(visible_action_items(select(m.ActionItem), coach)) > len(seen)


def test_require_coach() -> None:
    assert require_coach(Member(uuid.uuid4(), DEV_TEAM_ID, "coach", None)).role == "coach"
    with pytest.raises(HTTPException) as error:
        require_coach(Member(uuid.uuid4(), DEV_TEAM_ID, "player", JUNGLE))
    assert error.value.status_code == 403


def test_me_lists_roles_and_remembers_the_tour(player: TestClient) -> None:
    me = player.get("/me").json()
    assert me["team_name"] == "Team Ryze"
    assert [r["role"] for r in me["roles"]] == ["coach", "player"]
    assert me["roles"][1]["player"]["ign"] == "Player Jungle"
    assert not any(r["tour_done"] for r in me["roles"])

    me = player.post("/me/tour", json={"role": "player"}).json()
    assert [r["tour_done"] for r in me["roles"]] == [False, True]


def test_me_needs_a_team_and_a_role_you_hold(client: TestClient) -> None:
    assert client.post("/me/tour", json={"role": "player"}).status_code == 403
    app.dependency_overrides[current_user_id] = lambda: uuid.uuid4()
    assert client.get("/me").status_code == 401
