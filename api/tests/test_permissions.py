import uuid

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import models as m
from app.auth import Member, current_user_id
from app.main import app
from app.permissions import can, require, visible_action_items, visible_insights
from seed.seed import stable_id
from tests.conftest import DEV_TEAM_ID
from tests.test_uploads import quick_hash

JUNGLE = stable_id("player", "jungle")
MID = stable_id("player", "mid")


@pytest.fixture
def player(client_as) -> TestClient:
    return client_as("player")


def init(client: TestClient, filename: str, player_id: uuid.UUID | None = None):
    content = filename.encode() * 10
    body = {"filename": filename, "size_bytes": len(content), "mime": "", "quick_hash": quick_hash(content)}
    if player_id:
        body["player_id"] = str(player_id)
    return client.post("/uploads/init", json=body)


def test_players_upload_audio_images_and_notes_about_themselves(player: TestClient) -> None:
    response = init(player, "my-debrief.m4a")
    assert response.status_code == 200, response.text
    assert response.json()["source"]["player_id"] == str(JUNGLE)
    assert init(player, "my-notes.jpg", JUNGLE).status_code == 200
    assert init(player, "my-notes.md").status_code == 200


def test_players_cannot_upload_other_kinds_or_tag_others(player: TestClient) -> None:
    response = init(player, "scrim.mp4")
    assert response.status_code == 403
    assert response.json()["detail"] == "Players can upload audio, images and notes only"
    assert init(player, "stats.xlsx").status_code == 403
    assert init(player, "mid-debrief.m4a", MID).status_code == 403


def test_analysts_can_upload_allowed_files_without_player_tags(client_as) -> None:
    analyst = client_as("analyst")
    response = init(analyst, "analyst-notes.md")
    assert response.status_code == 200, response.text
    assert response.json()["source"]["player_id"] is None
    assert init(analyst, "analyst-vod.mp4").status_code == 403
    assert init(analyst, "tagged-notes.md", JUNGLE).status_code == 403


def test_head_coaches_tag_any_player_of_their_team(client: TestClient) -> None:
    response = init(client, "mid-vod.mp4", MID)
    assert response.status_code == 200
    assert response.json()["source"]["player_id"] == str(MID)
    assert init(client, "stranger.mp4", uuid.uuid4()).status_code == 404


def test_players_cannot_finish_or_cancel_a_head_coachs_upload(
    client: TestClient, player: TestClient
) -> None:
    upload = init(client, "coach-vod.mp4").json()
    body = {"source_id": upload["source"]["id"]}
    assert player.post("/uploads/abort", json=body).status_code == 404
    assert client.post("/uploads/abort", json=body).status_code == 200


def test_insight_and_action_item_filters(db_session: Session, client: TestClient) -> None:
    db_session.add(
        m.Insight(
            id=uuid.uuid4(), team_id=DEV_TEAM_ID, source_id=stable_id("source", "vod_alpha_g2"),
            text="Staff only", status="approved", visibility="staff_only",
        )
    )
    db_session.flush()
    coach = Member(uuid.uuid4(), DEV_TEAM_ID, "head_coach", None, "Head coach", None)
    jungle = Member(uuid.uuid4(), DEV_TEAM_ID, "player", JUNGLE, "Player Jungle", None)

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
    visible_ids = set(db_session.scalars(visible_insights(select(m.Insight.id), jungle)))
    approved_ids = set(
        db_session.scalars(
            select(m.Insight.id).where(
                m.Insight.team_id == DEV_TEAM_ID,
                m.Insight.status == "approved",
                m.Insight.visibility == "team",
            )
        )
    )
    assert visible_ids == approved_ids

    seen = db_session.scalars(visible_action_items(select(m.ActionItem), jungle)).all()
    assert seen and all(item.player_id == JUNGLE for item in seen)
    assert count(visible_action_items(select(m.ActionItem), coach)) > len(seen)


def test_player_without_a_roster_entry_sees_no_unassigned_tasks(db_session: Session) -> None:
    db_session.add(
        m.ActionItem(
            id=uuid.uuid4(),
            team_id=DEV_TEAM_ID,
            player_id=None,
            text="Private unassigned task",
            status="scheduled",
            priority="medium",
            kind="note",
            source="coach",
        )
    )
    db_session.flush()
    unlinked_player = Member(uuid.uuid4(), DEV_TEAM_ID, "player", None, "Unlinked player", None)

    assert db_session.scalars(visible_action_items(select(m.ActionItem), unlinked_player)).all() == []


@pytest.mark.parametrize(
    ("role", "expected"),
    [
        ("head_coach", {"manage_team", "manage_content", "view_staff_insights", "view_all_tasks"}),
        ("coach", {"manage_content", "view_staff_insights", "view_all_tasks"}),
        ("analyst", {"view_staff_insights", "view_all_tasks"}),
        ("player", set()),
    ],
)
def test_can_permissions_table(role: str, expected: set[str]) -> None:
    member = Member(
        uuid.uuid4(), DEV_TEAM_ID, role, JUNGLE if role == "player" else None, role, None
    )
    abilities = {"manage_team", "manage_content", "view_staff_insights", "view_all_tasks"}
    assert {ability for ability in abilities if can(member, ability)} == expected


def test_require_enforces_an_ability() -> None:
    head_coach = Member(uuid.uuid4(), DEV_TEAM_ID, "head_coach", None, "Head coach", None)
    player = Member(uuid.uuid4(), DEV_TEAM_ID, "player", JUNGLE, "Player Jungle", None)
    assert require("manage_content")(head_coach) is head_coach
    with pytest.raises(HTTPException) as error:
        require("manage_content")(player)
    assert error.value.status_code == 403


def test_analysts_can_read_staff_tasks_but_cannot_manage_them(client_as) -> None:
    analyst = client_as("analyst")
    assert analyst.get("/tasks", params={"view": "ai"}).json()["total"] == 2
    assert analyst.post("/tasks", json={"text": "A task"}).status_code == 403


def test_analysts_cannot_manually_process_sources(client_as) -> None:
    analyst = client_as("analyst")
    source_id = stable_id("source", "vod_alpha_g2")
    assert analyst.post(f"/sources/{source_id}/process").status_code == 404


def test_forged_role_header_does_not_grant_player_management(player: TestClient) -> None:
    response = player.post(
        "/tasks", json={"text": "A forged task"}, headers={"X-Ryze-Role": "coach"}
    )
    assert response.status_code == 403
    home = player.get("/stats/home", headers={"X-Ryze-Role": "coach"}).json()
    assert home["snapshot"] is None and home["for_you"] is not None


def test_me_shows_the_members_role_and_remembers_the_tour(player: TestClient) -> None:
    me = player.get("/me").json()
    assert me["team"]["name"] == "Team Ryze"
    assert me["role"] == "player"
    assert me["display_name"] == "Player Jungle"
    assert me["avatar_url"] == "/avatars/a1.svg"
    assert me["player"]["ign"] == "Player Jungle"
    assert not me["tour_done"]

    # A role in the body, as older web builds send it, changes nothing.
    me = player.post("/me/tour", json={"role": "coach"}).json()
    assert me["tour_done"] and me["role"] == "player"


def test_me_needs_a_team(client: TestClient) -> None:
    assert client.get("/me").json()["role"] == "head_coach"
    app.dependency_overrides[current_user_id] = lambda: uuid.uuid4()
    assert client.get("/me").status_code == 401
