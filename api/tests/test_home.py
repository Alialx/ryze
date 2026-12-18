from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import models as m
from app.patch import CURRENT_PATCH
from seed.seed import stable_id
from tests.conftest import DEV_TEAM_ID
from tests.test_permissions import JUNGLE, PLAYER, player  # noqa: F401 (fixture)
from tests.test_tasks import TODAY


def stats(client: TestClient, headers=None) -> dict:
    response = client.get("/stats/home", params={"today": TODAY}, headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def test_coach_counts_snapshot_and_highlights(client: TestClient, db_session: Session) -> None:
    body = stats(client)
    suggested_insights = db_session.scalar(
        select(func.count()).where(m.Insight.team_id == DEV_TEAM_ID, m.Insight.status == "suggested")
    )
    assert body["counts"] == {
        "due_today": 1,  # the AI suggestion due today doesn't count until approved
        "open_action_items": 6,
        "to_review": suggested_insights + 2,
    }

    snapshot = body["snapshot"]
    assert snapshot["vod_hours"] == {"value": round(2040 / 3600, 1), "previous": 0}
    assert snapshot["insights_this_week"]["value"] == 20
    assert snapshot["patch_changes"] == {
        "value": CURRENT_PATCH.champions_changed, "previous": CURRENT_PATCH.previous, "label": CURRENT_PATCH.label
    }
    assert body["for_you"] is None

    highlights = body["highlights"]
    assert highlights["title"] == "Scrim vs Team Alpha"
    assert highlights["source_id"] == str(stable_id("source", "debrief_alpha"))
    assert len(highlights["takeaways"]) == 3
    assert body["latest_vod_id"] == str(stable_id("source", "vod_alpha_g2"))


def test_player_home_counts_only_their_items(player: TestClient) -> None:  # noqa: F811
    body = stats(player, headers=PLAYER)
    assert body["counts"]["open_action_items"] == 1
    assert body["counts"]["due_today"] == 0
    assert body["snapshot"] is None
    assert body["for_you"] and len(body["for_you"]) <= 5
    assert body["latest_vod_id"] is None  # no VOD is tagged to Player Jungle


def test_calendar_lists_the_week_and_up_next(client: TestClient) -> None:
    start = datetime.now(UTC) - timedelta(days=2)
    body = client.get("/calendar/upcoming", params={"start": start.isoformat(), "days": 10}).json()
    assert body["connected"] is True
    assert len(body["events"]) == 8
    starts = [e["starts_at"] for e in body["events"]]
    assert starts == sorted(starts)
    sync = next(e for e in body["events"] if e["type"] == "weekly_sync")
    assert sync["title"] == "Weekly sync" and sync["meeting_url"].startswith("https://")
    assert [p["ign"] for p in sync["participants"]][:2] == ["Player Top", "Player Jungle"]
    up_next = body["up_next"]
    assert datetime.fromisoformat(up_next["ends_at"]) > datetime.now(UTC)


def test_coaches_add_events_and_read_a_meeting_brief(client: TestClient) -> None:
    starts = datetime.now(UTC) + timedelta(hours=1)
    body = {
        "type": "one_on_one", "title": "Check-in", "starts_at": starts.isoformat(),
        "ends_at": (starts + timedelta(minutes=30)).isoformat(), "participant_player_ids": [str(JUNGLE)],
    }
    response = client.post("/events", json=body)
    assert response.status_code == 201, response.text
    event = response.json()
    assert event["participants"][0]["ign"] == "Player Jungle"

    brief = client.get(f"/events/{event['id']}/brief").json()
    assert brief["about"] == "Notes about Player Jungle"
    assert brief["insights"]

    alpha = client.get(f"/events/{stable_id('event', 'review_alpha')}/brief").json()
    assert alpha["about"] == "Notes about Team Alpha" and alpha["insights"]

    assert client.post("/events", json={**body, "ends_at": body["starts_at"]}).status_code == 422
    assert client.post("/events", json={**body, "meeting_url": "javascript:alert(1)"}).status_code == 422


def test_players_cannot_add_events(player: TestClient) -> None:  # noqa: F811
    starts = datetime.now(UTC)
    body = {"type": "scrim", "title": "x", "starts_at": starts.isoformat(),
            "ends_at": (starts + timedelta(hours=1)).isoformat()}
    assert player.post("/events", json=body, headers=PLAYER).status_code == 403
