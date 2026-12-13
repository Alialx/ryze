import json
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import models as m
from app.pipeline.progress import ProgressBroker
from seed.seed import stable_id
from tests.test_permissions import PLAYER, player  # noqa: F401  (fixture)
from tests.test_pipeline import NOTE, upload


def events(response) -> list[dict]:
    return [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")]


def test_list_and_filter_sources(client: TestClient) -> None:
    upload(client, NOTE, "notes.md")
    every = client.get("/sources").json()
    assert "notes.md" in [s["filename"] for s in every]
    notes = client.get("/sources", params={"kind": "note"}).json()
    assert notes and all(s["kind"] == "note" for s in notes)
    assert client.get("/sources", params={"kind": "movie"}).status_code == 422
    assert client.get("/sources", params={"status": "stored"}).json() == []


def test_a_source_comes_with_its_transcript_and_insights(client: TestClient) -> None:
    source_id = upload(client, NOTE, "notes.md").json()["id"]
    body = client.get(f"/sources/{source_id}").json()
    assert body["status"] == "ready" and body["transcript"] is None
    assert len(body["insights"]) == 3 and body["insights"][0]["author"] == "ai"
    seeded = client.get(f"/sources/{stable_id('source', 'vod_alpha_g2')}").json()
    assert seeded["kind"] == "vod" and seeded["insights"]


def test_players_reach_only_their_own_files(player: TestClient) -> None:  # noqa: F811
    coach_file = upload(player, NOTE, "coach.md").json()["id"]
    mine = upload(player, NOTE + b" Mine.", "mine.md", headers=PLAYER).json()["id"]
    listed = [s["id"] for s in player.get("/sources", headers=PLAYER).json()]
    assert listed == [mine]
    assert player.get(f"/sources/{coach_file}", headers=PLAYER).status_code == 404
    assert player.get(f"/sources/{coach_file}/progress", headers=PLAYER).status_code == 404


def test_another_teams_source_is_not_found(client: TestClient, db_session: Session) -> None:
    other = uuid.uuid4()
    db_session.add(m.Team(id=other, name="Other"))
    db_session.flush()
    source = m.Source(id=uuid.uuid4(), team_id=other, kind="note", filename="x.md", storage_backend="local",
                      object_key=f"sources/{uuid.uuid4()}/original.md", status="ready")
    db_session.add(source)
    db_session.commit()
    assert client.get(f"/sources/{source.id}").status_code == 404
    assert client.get(f"/sources/{source.id}/progress").status_code == 404
    assert client.post(f"/sources/{source.id}/process").status_code == 404


def test_progress_of_a_finished_file_sends_one_event_and_ends(client: TestClient) -> None:
    ready = upload(client, NOTE, "notes.md").json()["id"]
    response = client.get(f"/sources/{ready}/progress")
    assert response.headers["content-type"].startswith("text/event-stream")
    assert events(response) == [{"status": "ready", "stage": None, "error": None}]
    stored = upload(client, NOTE + b" More.", "more.md", process=False).json()["id"]
    assert events(client.get(f"/sources/{stored}/progress")) == [{"status": "stored", "stage": None, "error": None}]


@pytest.mark.anyio
async def test_the_broker_hands_events_to_listeners() -> None:
    broker = ProgressBroker()
    source_id = uuid.uuid4()
    queue = broker.subscribe(source_id)
    broker.publish(source_id, {"stage": "tag"})
    assert await queue.get() == {"stage": "tag"}
    broker.unsubscribe(source_id, queue)
    broker.publish(source_id, {"stage": "embed"})
    assert queue.empty()
