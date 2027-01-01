import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from seed.seed import stable_id
from tests.conftest import DEV_TEAM_ID

HERALD = stable_id("insight", "vod_herald_late")  # suggested, on the VOD
DIVE = stable_id("insight", "vod_bot_dive")  # approved


def ids(response) -> set[str]:
    assert response.status_code == 200, response.text
    return {card["id"] for card in response.json()}


def test_list_filters_and_names_the_file(client: TestClient) -> None:
    every = client.get("/insights").json()
    assert {str(HERALD), str(DIVE)} <= {card["id"] for card in every}
    herald = next(card for card in every if card["id"] == str(HERALD))
    assert herald["source_kind"] == "vod" and herald["source_name"]

    checks = {
        "player_id": (str(stable_id("player", "bot")), lambda c, v: v in c["player_ids"]),
        "opponent_id": (str(stable_id("opponent", "alpha")), lambda c, v: c["opponent_id"] == v),
        "source_id": (herald["source_id"], lambda c, v: c["source_id"] == v),
        "topic": ("laning", lambda c, v: c["topic"] == v),
        "status": ("suggested", lambda c, v: c["status"] == v),
    }
    for name, (value, matches) in checks.items():
        found = ids(client.get("/insights", params={name: value}))
        assert found and found == {c["id"] for c in every if matches(c, value)}, name
    assert client.get("/insights", params={"topic": "weather"}).status_code == 422
    assert client.get("/insights", params={"status": "rejected"}).status_code == 422


def test_approving_leaves_the_queue_and_can_be_undone(client: TestClient) -> None:
    queue = {"status": "suggested"}
    assert str(HERALD) in ids(client.get("/insights", params=queue))
    approved = client.patch(f"/insights/{HERALD}", json={"status": "approved"})
    assert approved.status_code == 200 and approved.json()["status"] == "approved"
    assert str(HERALD) not in ids(client.get("/insights", params=queue))
    client.patch(f"/insights/{HERALD}", json={"status": "suggested"})
    assert str(HERALD) in ids(client.get("/insights", params=queue))


def test_editing_changes_only_what_is_sent(client: TestClient, db_session: Session) -> None:
    before = next(c for c in client.get("/insights").json() if c["id"] == str(HERALD))
    old_embedding = list(db_session.get(m.Insight, HERALD).embedding or [])
    marker = m.VodMarker(id=uuid.uuid4(), team_id=DEV_TEAM_ID, source_id=uuid.UUID(before["source_id"]), seconds=860,
                         kind="note", label="Old", insight_id=HERALD)
    db_session.add(marker)
    db_session.commit()
    top = str(stable_id("player", "top"))
    changes = {"text": "  Mid reset too late.  ", "summary": "Late reset", "player_ids": [top, top], "opponent_id": None,
               "phase": None, "topic": "rotation"}
    after = client.patch(f"/insights/{HERALD}", json=changes).json()
    assert after == {**before, "text": "Mid reset too late.", "summary": "Late reset", "player_ids": [top],
                     "opponent_id": None, "phase": None, "topic": "rotation"}
    db_session.expire_all()
    assert list(db_session.get(m.Insight, HERALD).embedding) != old_embedding
    assert db_session.scalar(select(m.VodMarker.label).where(m.VodMarker.id == marker.id)) == "Late reset"


@pytest.mark.parametrize(
    ("changes", "status"),
    [
        ({"text": "   "}, 422),
        ({"text": None}, 422),
        ({"status": None}, 422),
        ({"player_ids": None}, 422),
        ({"topic": "weather"}, 422),
        ({"player_ids": [str(uuid.uuid4())]}, 404),
        ({"opponent_id": str(uuid.uuid4())}, 404),
    ],
)
def test_bad_edits_are_refused(client: TestClient, changes: dict, status: int) -> None:
    assert client.patch(f"/insights/{HERALD}", json=changes).status_code == status


def test_a_human_note_cannot_become_a_suggestion(client: TestClient, db_session: Session) -> None:
    db_session.get(m.Insight, DIVE).author = "human"
    db_session.commit()
    assert client.patch(f"/insights/{DIVE}", json={"status": "suggested"}).status_code == 422


def test_roles(client_as, db_session: Session) -> None:
    player, analyst, coach = client_as("player"), client_as("analyst"), client_as("coach")
    db_session.get(m.Insight, DIVE).visibility = "staff_only"
    db_session.commit()

    seen = player.get("/insights").json()
    assert seen and all(c["status"] == "approved" and c["visibility"] == "team" for c in seen)
    assert ids(player.get("/insights", params={"status": "suggested"})) == set()
    assert {str(HERALD), str(DIVE)} <= ids(analyst.get("/insights"))
    for client in (player, analyst):
        assert client.patch(f"/insights/{HERALD}", json={"status": "approved"}).status_code == 403
    assert coach.patch(f"/insights/{HERALD}", json={"status": "approved"}).status_code == 200


def test_another_teams_insights_are_not_found(client: TestClient, db_session: Session) -> None:
    other, source_id, insight_id, player_id = (uuid.uuid4() for _ in range(4))
    db_session.add(m.Team(id=other, name="Other"))
    db_session.flush()
    db_session.add_all([
        m.Source(id=source_id, team_id=other, kind="note", filename="x.md", storage_backend="local",
                 object_key=f"sources/{source_id}/original.md", status="ready"),
        m.Player(id=player_id, team_id=other, ign="Player Other", role="mid"),
    ])
    db_session.flush()
    db_session.add(m.Insight(id=insight_id, team_id=other, source_id=source_id, text="Secret"))
    db_session.commit()
    assert str(insight_id) not in ids(client.get("/insights"))
    assert ids(client.get("/insights", params={"source_id": str(source_id)})) == set()
    assert client.patch(f"/insights/{insight_id}", json={"status": "approved"}).status_code == 404
    assert client.patch(f"/insights/{HERALD}", json={"player_ids": [str(player_id)]}).status_code == 404
