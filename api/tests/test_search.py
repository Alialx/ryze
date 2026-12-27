import uuid

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import models as m
from seed.seed import stable_id
from tests.conftest import DEV_TEAM_ID
from tests.test_pipeline import upload
from tests.test_permissions import player  # noqa: F401  (fixture)


def test_search_finds_players_opponents_files_and_insights(client: TestClient) -> None:
    body = client.get("/search", params={"q": "alpha"}).json()
    assert [o["name"] for o in body["opponents"]] == ["Team Alpha"]
    assert body["sources"] and all("alpha" in s["filename"] for s in body["sources"])
    assert body["insights"] and body["insights"][0]["source_kind"]
    assert client.get("/search", params={"q": "jungle"}).json()["players"][0]["ign"] == "Player Jungle"


def test_search_matches_source_title_and_returns_it_as_the_label(
    client: TestClient, db_session: Session
) -> None:
    source_id = upload(client, b"review", "notes.md", process=False).json()["id"]
    source = db_session.get(m.Source, uuid.UUID(source_id))
    assert source is not None
    source.title = "Finals review"
    source.tags = ["objective review"]
    db_session.commit()

    for query in ("finals", "objective"):
        files = client.get("/search", params={"q": query}).json()["sources"]
        assert len(files) == 1
        assert files[0]["id"] == source_id
        assert files[0]["title"] == "Finals review"


def test_analysts_can_search_staff_insights(client_as, db_session: Session) -> None:
    db_session.add(
        m.Insight(
            id=uuid.uuid4(),
            team_id=DEV_TEAM_ID,
            source_id=stable_id("source", "vod_alpha_g2"),
            text="Analyst-only scouting note",
            status="suggested",
            visibility="staff_only",
        )
    )
    db_session.commit()
    analyst = client_as("analyst")
    insights = analyst.get("/search", params={"q": "Analyst-only"}).json()["insights"]
    assert [insight["text"] for insight in insights] == ["Analyst-only scouting note"]


def test_wildcards_are_taken_literally(client: TestClient) -> None:
    body = client.get("/search", params={"q": "%"}).json()
    assert body == {"players": [], "opponents": [], "sources": [], "insights": [], "drawings": [], "boards": []}


def test_players_only_find_approved_team_insights_and_their_files(
    player: TestClient, db_session: Session  # noqa: F811
) -> None:
    db_session.add_all(
        [
            m.Insight(
                id=uuid.uuid4(), team_id=DEV_TEAM_ID, source_id=stable_id("source", "vod_alpha_g2"),
                text="Zebracode approved team note", status="approved", visibility="team",
            ),
            m.Insight(
                id=uuid.uuid4(), team_id=DEV_TEAM_ID, source_id=stable_id("source", "vod_alpha_g2"),
                text="Zebracode staff note", status="approved", visibility="staff_only",
            ),
            m.Insight(
                id=uuid.uuid4(), team_id=DEV_TEAM_ID, source_id=stable_id("source", "vod_alpha_g2"),
                text="Zebracode unapproved note", status="suggested", visibility="team",
            ),
        ]
    )
    db_session.commit()
    insights = player.get("/search", params={"q": "zebracode"}).json()["insights"]
    assert [insight["text"] for insight in insights] == ["Zebracode approved team note"]
    assert player.get("/search", params={"q": "alpha"}).json()["sources"] == []


def test_every_role_finds_drawings_and_boards_by_their_words(
    client: TestClient, player: TestClient, db_session: Session  # noqa: F811
) -> None:
    vod = stable_id("source", "vod_alpha_g2")
    note = {"id": str(uuid.uuid4()), "type": "text", "color": "purple", "x": 0.5, "y": 0.5, "text": "Quokka [river]"}
    drawing = m.VodDrawing(
        id=uuid.uuid4(), team_id=DEV_TEAM_ID, source_id=vod, seconds=30, category="jungle_pathing", shapes=[note]
    )
    named = m.Board(id=uuid.uuid4(), team_id=DEV_TEAM_ID, title="Quokka plans", shapes=[])
    written = m.Board(id=uuid.uuid4(), team_id=DEV_TEAM_ID, title="Untitled board", shapes=[note])
    empty = m.Board(id=uuid.uuid4(), team_id=DEV_TEAM_ID, title="Untitled board", shapes=[])
    db_session.add_all([drawing, named, written, empty])
    db_session.commit()
    for member in (client, player):
        body = member.get("/search", params={"q": "quokka"}).json()
        assert body["drawings"] == [
            {"id": str(drawing.id), "vod_id": str(vod), "seconds": 30, "name": "Jungle pathing drawing"}
        ]
        assert {b["id"] for b in body["boards"]} == {str(named.id), str(written.id)}
    # Notes are searched as written, without the brackets and quotes they are stored in
    assert [b["id"] for b in client.get("/search", params={"q": "["}).json()["boards"]] == [str(written.id)]
    assert client.get("/search", params={"q": "jungle pathing"}).json()["drawings"]


def test_search_stays_in_the_team(client: TestClient, db_session: Session) -> None:
    other = uuid.uuid4()
    db_session.add(m.Team(id=other, name="Other"))
    db_session.flush()
    db_session.add(m.Opponent(id=uuid.uuid4(), team_id=other, name="Team Alphabet"))
    db_session.add(m.Board(id=uuid.uuid4(), team_id=other, title="Alpha plans", shapes=[]))
    db_session.commit()
    body = client.get("/search", params={"q": "alpha"}).json()
    assert [o["name"] for o in body["opponents"]] == ["Team Alpha"]
    assert body["boards"] == []
