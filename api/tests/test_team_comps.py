import uuid
from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app import models as m

COMP = {"name": " Front to back ", "positions": {"top": "Ornn", "bot": "Jinx"}, "style": "protect", "notes": "Scale to three items."}


def test_coaches_keep_comps_and_the_team_reads_them(client: TestClient, client_as, db_session: Session) -> None:
    added = client.post("/team-comps", json=COMP)
    assert added.status_code == 201, added.text
    comp = added.json()
    assert comp["name"] == "Front to back" and comp["positions"] == COMP["positions"]
    second = client.post("/team-comps", json={"name": "Dive"}).json()
    # Both were saved in the test's one transaction, which gives them the same time
    db_session.get(m.TeamComp, uuid.UUID(second["id"])).created_at += timedelta(minutes=1)
    db_session.commit()
    changed = client.patch(f"/team-comps/{comp['id']}", json={**COMP, "positions": {"mid": "Ahri"}, "style": None}).json()
    assert changed["positions"] == {"mid": "Ahri"} and changed["style"] is None
    for role in ("player", "analyst"):
        reader = client_as(role)
        assert [c["id"] for c in reader.get("/team-comps").json()] == [comp["id"], second["id"]]
        assert reader.post("/team-comps", json=COMP).status_code == 403
        assert reader.patch(f"/team-comps/{comp['id']}", json=COMP).status_code == 403
        assert reader.delete(f"/team-comps/{comp['id']}").status_code == 403
    assert client.delete(f"/team-comps/{comp['id']}").status_code == 204
    assert [c["id"] for c in client.get("/team-comps").json()] == [second["id"]]


def test_a_comp_is_checked(client: TestClient) -> None:
    for bad in (
        {"name": "  "}, {"name": "x" * 81}, {"positions": {"coach": "Ahri"}}, {"positions": {"mid": "Nobody"}},
        {"positions": {"mid": "Ahri", "top": "Ahri"}}, {"style": "chaos"}, {"notes": "x" * 2001},
    ):
        assert client.post("/team-comps", json={**COMP, **bad}).status_code == 422, bad


def test_another_teams_comps_are_hidden(client: TestClient, db_session: Session) -> None:
    other = m.Team(id=uuid.uuid4(), name="Team Other")
    db_session.add(other)
    db_session.flush()
    comp = m.TeamComp(id=uuid.uuid4(), team_id=other.id, name="Theirs", positions={}, notes="")
    db_session.add(comp)
    db_session.commit()
    assert client.get("/team-comps").json() == []
    assert client.patch(f"/team-comps/{comp.id}", json=COMP).status_code == 404
    assert client.delete(f"/team-comps/{comp.id}").status_code == 404
