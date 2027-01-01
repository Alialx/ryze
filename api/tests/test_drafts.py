import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from app.services.champions import champion_list
from app.services.draft_suggestions import DRAFT_TURNS, opponent_counts, picked
from seed.seed import stable_id

ALPHA = str(stable_id("opponent", "alpha"))
IDS = [champion["id"] for champion in champion_list()["champions"]]
FULL = IDS[:20]


@pytest.fixture
def player(client_as) -> TestClient:
    return client_as("player")


def create(client: TestClient, **body) -> dict:
    response = client.post("/drafts", json=body)
    assert response.status_code == 201, response.text
    return response.json()


def save(client: TestClient, draft: dict, **changes) -> dict:
    response = client.patch(f"/drafts/{draft['id']}", json={"version": draft["version"], **changes})
    assert response.status_code == 200, response.text
    return response.json()


def test_the_turn_order_is_the_tournament_draft() -> None:
    order = "".join("A" if first else "B" for first, _ in DRAFT_TURNS)
    assert order == "ABABAB" "ABBAAB" "BABA" "BAAB"
    assert "".join(kind[0] for _, kind in DRAFT_TURNS) == "b" * 6 + "p" * 6 + "b" * 4 + "p" * 4


def test_counts_cover_the_opponents_turns_only() -> None:
    picks, bans = opponent_counts([(True, FULL), (False, FULL), (True, [None] * 20)])
    assert sum(picks.values()) == 10 and sum(bans.values()) == 10
    # Turn 1 is the first picker's ban: the opponent's only in the draft where they picked first
    assert bans[FULL[0]] == 1 and bans[FULL[1]] == 1
    assert picked(FULL) == {*FULL[6:12], *FULL[16:]}


def test_champions_have_positions() -> None:
    assert len(IDS) == len(set(IDS)) > 160
    assert all(champion["roles"] for champion in champion_list()["champions"])


def test_a_series_locks_picks_but_not_bans(client: TestClient) -> None:
    first = save(client, create(client, opponent_id=ALPHA), turns=FULL)
    assert first["fearless"] and first["game"] == 1 and first["locked"] == []
    second = create(client, after=first["id"])
    assert (second["game"], second["series_id"], second["opponent_id"]) == (2, first["series_id"], ALPHA)
    assert second["turns"] == [] and set(second["locked"]) == picked(FULL)
    banned, used = FULL[0], FULL[6]
    second = save(client, second, turns=[banned])
    stale = {"version": second["version"], "turns": [banned, used]}
    assert client.patch(f"/drafts/{second['id']}", json=stale).status_code == 422
    # Fearless and the opponent belong to the whole series
    save(client, second, fearless=False, opponent_id=None)
    first = client.get(f"/drafts/{first['id']}").json()
    assert first["fearless"] is False and first["opponent_id"] is None
    assert client.get(f"/drafts/{second['id']}").json()["locked"] == []


def test_preparation_carries_over_and_is_checked(client: TestClient) -> None:
    mid = str(stable_id("player", "mid"))
    prep = {"pools": {mid: ["Ahri"], str(uuid.uuid4()): ["Annie"]}, "priority": ["Ahri"], "bans": ["Leona"]}
    draft = save(client, create(client), prep=prep)
    assert draft["prep"] == {**prep, "pools": {mid: ["Ahri"]}}
    assert create(client)["prep"] == {"pools": {mid: ["Ahri"]}, "priority": [], "bans": []}
    assert create(client, after=draft["id"])["prep"] == draft["prep"]
    for bad in (
        {"turns": ["Nobody"]}, {"turns": ["Ahri", "Ahri"]}, {"turns": [None] * 21}, {"patch": "x" * 21},
        {"prep": {"priority": ["Nobody"]}}, {"plan": {"ours": {"coach": "Ahri"}}}, {"our_side": None},
        {"opponent_id": str(uuid.uuid4())},
    ):
        response = client.patch(f"/drafts/{draft['id']}", json={"version": draft["version"], **bad})
        assert response.status_code == 422, bad


def test_two_coaches_cannot_overwrite_each_other(client: TestClient) -> None:
    draft = create(client)
    save(client, draft, turns=["Ahri"])
    late = client.patch(f"/drafts/{draft['id']}", json={"version": draft["version"], "turns": ["Annie"]})
    assert late.status_code == 409
    assert client.get(f"/drafts/{draft['id']}").json()["turns"] == ["Ahri"]


def test_context_counts_finished_drafts(client: TestClient) -> None:
    save(client, create(client, opponent_id=ALPHA), turns=FULL)
    save(client, create(client, opponent_id=ALPHA), turns=FULL[:5])  # unfinished, so not counted
    context = client.get(f"/drafts/{create(client, opponent_id=ALPHA)['id']}/context").json()
    assert context["drafts"] == 1
    assert context["champions"][FULL[1]]["banned"] == 1 and context["champions"][FULL[7]]["picked"] == 1


def test_context_tells_notes_about_the_opponent_from_notes_about_us(client: TestClient, db_session: Session) -> None:
    source = db_session.scalars(select(m.Source).where(m.Source.team_id == stable_id("team", "ryze"))).first()
    for text, status in (
        ("They first-pick Nocturne and their jungler invades.", "approved"),
        ("Our bot lane wins with Leona.", "approved"),
        ("Their mid plays Ahri.", "suggested"),
    ):
        db_session.add(m.Insight(team_id=source.team_id, source_id=source.id, text=text, author="human",
                                 opponent_id=uuid.UUID(ALPHA), status=status))
    db_session.commit()
    champions = client.get(f"/drafts/{create(client, opponent_id=ALPHA)['id']}/context").json()["champions"]
    assert champions["Nocturne"]["notes"] == 1 and champions["Nocturne"]["our_notes"] == 0
    assert champions["Leona"]["notes"] == 0 and champions["Leona"]["our_notes"] == 1
    # They may still be listed for a change in the newest patch
    assert champions.get("Ahri", {"notes": 0})["notes"] == 0


def test_everyone_reads_and_only_coaches_edit(
    client: TestClient, player: TestClient, client_as, db_session: Session
) -> None:
    draft = create(client, opponent_id=ALPHA)
    assert len(player.get("/champions").json()["champions"]) == len(IDS)
    for reader in (player, client_as("analyst")):
        assert [d["id"] for d in reader.get("/drafts").json()] == [draft["id"]]
        assert reader.get(f"/drafts/{draft['id']}").status_code == 200
        assert reader.post("/drafts", json={}).status_code == 403
        assert reader.patch(f"/drafts/{draft['id']}", json={"version": 0, "turns": []}).status_code == 403
        assert reader.delete(f"/drafts/{draft['id']}").status_code == 403
    other = m.Team(id=uuid.uuid4(), name="Team Other")
    db_session.add(other)
    db_session.flush()
    db_session.get(m.Draft, uuid.UUID(draft["id"])).team_id = other.id
    db_session.commit()
    assert client.get("/drafts").json() == []
    for response in (
        client.get(f"/drafts/{draft['id']}"), client.get(f"/drafts/{draft['id']}/context"),
        client.delete(f"/drafts/{draft['id']}"), client.post("/drafts", json={"after": draft["id"]}),
    ):
        assert response.status_code == 404
    db_session.get(m.Draft, uuid.UUID(draft["id"])).team_id = stable_id("team", "ryze")
    db_session.commit()
    assert client.delete(f"/drafts/{draft['id']}").status_code == 204
    assert db_session.scalars(select(m.Draft.id).where(m.Draft.id == uuid.UUID(draft["id"]))).all() == []
