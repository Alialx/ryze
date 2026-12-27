import uuid
from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from seed.seed import stable_id
from tests.conftest import DEV_TEAM_ID
from tests.test_permissions import MID, player  # noqa: F401 (fixture)

# Seed dates are days from today in the seed's timezone
TODAY = datetime.now(ZoneInfo("Asia/Kuala_Lumpur")).date().isoformat()


def tasks(client: TestClient, **params) -> dict:
    response = client.get("/tasks", params={"today": TODAY, **params})
    assert response.status_code == 200, response.text
    return response.json()


def find(body: dict, text: str) -> dict:
    return next(t for t in body["items"] if t["text"] == text)


def test_coaches_see_tasks_and_ai_suggestions_first(client: TestClient) -> None:
    body = tasks(client)
    assert body["total"] == 10
    assert [t["status"] for t in body["items"][:2]] == ["suggested", "suggested"]
    assert body["items"][-1]["status"] == "completed"
    suggestion = find(body, "Send Player Jungle his scrim takeaways")
    assert suggestion["source"] == "ai" and suggestion["kind"] == "message"
    assert suggestion["player"]["ign"] == "Player Jungle"
    assert suggestion["related"] == {
        "kind": "event", "id": str(stable_id("event", "scrim_alpha")), "label": "Scrim vs Team Alpha",
        "opponent_id": str(stable_id("opponent", "alpha")),
    }
    vod_task = find(body, "Review two lane trades from G2 with the coach")
    assert vod_task["related"]["kind"] == "vod" and vod_task["overdue"] is True


def test_views_filters_and_search(client: TestClient) -> None:
    assert {t["text"] for t in tasks(client, view="ai")["items"]} == {
        "Send Player Jungle his scrim takeaways",
        "Schedule a 1:1 with Player Top about laning",
    }
    assert [t["text"] for t in tasks(client, view="overdue")["items"]] == [
        "Review two lane trades from G2 with the coach"
    ]
    assert tasks(client, view="mine")["total"] == 0
    assert tasks(client, status="completed")["total"] == 2
    still_open = tasks(client, open_only=True)
    assert still_open["total"] == 8 and all(t["status"] != "completed" for t in still_open["items"])
    assert tasks(client, player_id=str(MID))["total"] == 2
    assert tasks(client, q="player top")["total"] == 2  # matches the player's name
    assert tasks(client, q="drake")["total"] == 1
    assert tasks(client, q="100%")["total"] == 0
    assert len(tasks(client, limit=5)["items"]) == 5


def test_coaches_add_approve_dismiss_and_edit(client: TestClient) -> None:
    response = client.post(
        "/tasks",
        json={"text": " Message the team about Friday ", "player_id": str(MID), "kind": "message",
              "priority": "high", "opponent_id": str(stable_id("opponent", "bravo"))},
    )
    assert response.status_code == 201, response.text
    added = response.json()
    assert added["text"] == "Message the team about Friday" and added["status"] == "scheduled"
    assert added["source"] == "coach" and added["related"]["label"] == "Team Bravo"
    assert [t["id"] for t in tasks(client, view="mine")["items"]] == [added["id"]]

    suggestion = find(tasks(client, view="ai"), "Send Player Jungle his scrim takeaways")
    approved = client.patch(f"/tasks/{suggestion['id']}", json={"status": "scheduled"}).json()
    assert approved["status"] == "scheduled" and approved["source"] == "ai"

    other = find(tasks(client, view="ai"), "Schedule a 1:1 with Player Top about laning")
    assert client.patch(f"/tasks/{other['id']}", json={"status": "dismissed"}).status_code == 200
    assert tasks(client, view="ai")["total"] == 0
    # Undo brings a removed suggestion back as it was
    assert client.patch(f"/tasks/{other['id']}", json={"status": "suggested"}).status_code == 200
    assert [t["id"] for t in tasks(client, view="ai")["items"]] == [other["id"]]

    edited = client.patch(f"/tasks/{added['id']}", json={"due_date": None, "priority": "low", "text": "Ping"})
    assert edited.json()["priority"] == "low" and edited.json()["due_date"] is None
    assert client.patch(f"/tasks/{added['id']}", json={"priority": None}).status_code == 422
    assert client.patch(f"/tasks/{added['id']}", json={"status": "suggested"}).status_code == 422
    assert client.post("/tasks", json={"text": "x", "player_id": str(uuid.uuid4())}).status_code == 404


def test_players_see_and_tick_only_their_own_tasks(player: TestClient, db_session: Session) -> None:  # noqa: F811
    body = tasks(player)
    # Player Jungle's own task; the AI suggestion about them stays with the coach
    assert [t["text"] for t in body["items"]] == ["Practise bot-side starts in the next 3 scrims"]
    own = body["items"][0]
    done = player.patch(f"/tasks/{own['id']}", json={"status": "completed"})
    assert done.status_code == 200 and done.json()["status"] == "completed"
    assert player.patch(f"/tasks/{own['id']}", json={"priority": "low"}).status_code == 403
    assert player.patch(f"/tasks/{own['id']}", json={"status": "dismissed"}).status_code == 403
    assert player.patch(f"/tasks/{own['id']}", json={"status": "suggested"}).status_code == 403
    db_session.get(m.ActionItem, uuid.UUID(own["id"])).status = "dismissed"
    db_session.commit()
    assert player.patch(f"/tasks/{own['id']}", json={"status": "scheduled"}).status_code == 404

    others = db_session.scalar(
        select(m.ActionItem.id).where(m.ActionItem.team_id == DEV_TEAM_ID, m.ActionItem.player_id == MID)
    )
    assert player.patch(f"/tasks/{others}", json={"status": "completed"}).status_code == 404
    assert player.post("/tasks", json={"text": "x"}).status_code == 403
    assert player.get("/tasks", params={"view": "ai"}).json()["total"] == 0
