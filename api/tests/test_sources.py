import json
import uuid
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from app.pipeline.progress import ProgressBroker
from seed.seed import stable_id
from tests.test_permissions import player  # noqa: F401  (fixture)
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


def test_players_reach_only_their_own_files(client: TestClient, player: TestClient) -> None:  # noqa: F811
    coach_file = upload(client, NOTE, "coach.md").json()["id"]
    mine = upload(player, NOTE + b" Mine.", "mine.md").json()["id"]
    listed = [s["id"] for s in player.get("/sources").json()]
    assert listed == [mine]
    assert player.get(f"/sources/{coach_file}").status_code == 404
    assert player.get(f"/sources/{coach_file}/progress").status_code == 404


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


def test_filters_list_matching_files(client: TestClient) -> None:
    vod = str(stable_id("source", "vod_alpha_g2"))
    alpha, bravo = (str(stable_id("opponent", key)) for key in ("alpha", "bravo"))

    def listed(**params) -> set[str]:
        response = client.get("/sources", params=params)
        assert response.status_code == 200, response.text
        return {s["id"] for s in response.json()}

    assert vod in listed(kind=["vod", "note"]) and vod not in listed(kind=["pdf", "note"])
    assert vod in listed(opponent_id=alpha) and vod not in listed(opponent_id=bravo)
    assert vod in listed(topic="laning")
    # Tagged through its insights, not the file itself
    assert vod in listed(player_id=str(stable_id("player", "bot")))
    assert vod not in listed(opponent_id=alpha, kind="note")
    assert client.get("/sources", params={"kind": ["vod", "movie"]}).status_code == 422
    assert client.get("/sources", params={"topic": "weather"}).status_code == 422


def test_a_source_links_the_other_files_of_its_event(client: TestClient, db_session: Session) -> None:
    first, second = (upload(client, NOTE + word, f"{word.decode().strip()}.md").json()["id"] for word in (b" One", b" Two"))
    assert client.get(f"/sources/{first}").json()["event"] is None
    event = m.Event(id=uuid.uuid4(), team_id=stable_id("team", "ryze"), type="scrim",
                    opponent_id=stable_id("opponent", "alpha"),
                    starts_at=datetime(2026, 12, 1, 18, tzinfo=UTC), ends_at=datetime(2026, 12, 1, 20, tzinfo=UTC))
    db_session.add(event)
    db_session.flush()
    for source_id in (first, second):
        db_session.get(m.Source, uuid.UUID(source_id)).event_id = event.id
    db_session.commit()
    body = client.get(f"/sources/{first}").json()
    assert body["event"]["title"] == "Scrim vs Team Alpha"
    assert [s["id"] for s in body["linked"]] == [second]


def test_players_filters_never_reveal_hidden_files_or_cards(
    client: TestClient, player: TestClient, db_session: Session  # noqa: F811
) -> None:
    mine = upload(player, NOTE + b" Mine.", "mine.md").json()["id"]
    # Its cards are suggestions, which players can't see, so filtering by a card's topic finds nothing
    topics = db_session.scalars(select(m.Insight.topic).where(m.Insight.source_id == uuid.UUID(mine))).all()
    assert topics
    for topic in filter(None, topics):
        assert player.get("/sources", params={"topic": topic}).json() == []
    assert {s["id"] for s in player.get("/sources", params={"opponent_id": str(stable_id("opponent", "alpha"))}).json()} <= {mine}
