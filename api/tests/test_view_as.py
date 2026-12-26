"""A head coach can look at the app as a role with less access, and nobody can gain any."""

import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import ActionItem, AskTurn, Player, Source, TeamMember
from tests.conftest import DEV_TEAM_ID
from tests.test_pipeline import upload

HEADER = "X-Ryze-View-As"


def viewing(client: TestClient, role: str) -> TestClient:
    return TestClient(client.app, headers={**client.headers, HEADER: role})


@pytest.mark.parametrize("role", ["coach", "analyst", "player"])
def test_a_head_coach_gets_the_roles_real_access(client: TestClient, client_as, role: str) -> None:
    seen, real = viewing(client, role), client_as(role)
    me = seen.get("/me").json()
    assert (me["role"], me["view_as"], me["can_view_as"]) == (role, role, True)
    assert (me["player"] is not None) == (role == "player")
    for path in ("/insights", "/tasks", "/sources", f"/teams/{DEV_TEAM_ID}/invites", "/home/stats", "/vods"):
        assert seen.get(path).status_code == real.get(path).status_code, path
    member = f"/teams/{DEV_TEAM_ID}/members/{client.get('/me').json()['user_id']}"
    assert seen.patch(member, json={"role": "coach"}).status_code == 403
    assert seen.delete(member).status_code == 403


def test_the_sample_player_has_action_items_and_sees_only_those(client: TestClient, db_session: Session) -> None:
    player_id = viewing(client, "player").get("/me").json()["player"]["id"]
    own = db_session.scalars(select(ActionItem.id).where(ActionItem.player_id == uuid.UUID(player_id))).all()
    assert own
    tasks = viewing(client, "player").get("/tasks").json()["items"]
    assert tasks and {t["id"] for t in tasks} <= {str(i) for i in own}
    assert client.get("/tasks").json()["total"] > len(tasks)


@pytest.mark.parametrize("role", ["coach", "analyst", "player"])
def test_nobody_else_can_change_their_view(client_as, role: str) -> None:
    client = client_as(role)
    for wanted in ("head_coach", "coach", "analyst", "player"):
        me = viewing(client, wanted).get("/me").json()
        assert (me["role"], me["view_as"], me["can_view_as"]) == (role, None, False)
    assert viewing(client, "head_coach").delete(f"/teams/{DEV_TEAM_ID}/members/{uuid.uuid4()}").status_code == 403


def test_unknown_roles_are_ignored_and_the_head_coach_stays_one(client: TestClient, db_session: Session) -> None:
    assert viewing(client, "owner").get("/me").json()["role"] == "head_coach"
    assert viewing(client, "head_coach").get("/me").json()["view_as"] is None
    me = viewing(client, "player").post("/me/tour").json()
    assert me["role"] == "player"
    head = client.get("/me").json()["user_id"]
    assert head != me["user_id"]
    saved = db_session.scalar(select(TeamMember).where(TeamMember.user_id == uuid.UUID(head)))
    assert (saved.role, saved.player_id) == ("head_coach", None)


def test_each_view_has_its_own_ask_chat(client: TestClient, db_session: Session) -> None:
    def save(c: TestClient, question: str) -> None:
        body = {"chat_id": str(uuid.uuid4()), "question": question, "kind": "lookup", "answer": {"answer": question}}
        assert c.post("/ask/chat/turns", json=body).status_code == 201

    def questions(c: TestClient) -> list[str]:
        return [turn["question"] for turn in c.get("/ask/chat").json()["turns"]]

    player = viewing(client, "player")
    save(client, "Staff question")
    assert questions(player) == []
    save(player, "Player question")
    assert questions(player) == ["Player question"]
    assert questions(client) == ["Staff question"]
    assert len(db_session.scalars(select(AskTurn).where(AskTurn.team_id == DEV_TEAM_ID)).all()) == 2


def test_each_role_is_its_own_person(client: TestClient, db_session: Session) -> None:
    people = [viewing(client, role).get("/me").json() for role in ("coach", "analyst", "player")]
    again = viewing(client, "player").get("/me").json()
    assert again == people[2]  # the same person every time
    everyone = [client.get("/me").json(), *people]
    assert len({p["user_id"] for p in everyone}) == len({p["display_name"] for p in everyone}) == 4
    assert [p["display_name"] for p in people[:2]] == ["Demo coach", "Demo analyst"]
    assert people[2]["display_name"] == people[2]["player"]["ign"]
    listed = {m["user_id"]: m["is_demo"] for m in client.get(f"/teams/{DEV_TEAM_ID}/members").json()}
    assert [listed[p["user_id"]] for p in everyone] == [False, True, True, True]


def test_what_they_draw_and_upload_is_theirs(client: TestClient, db_session: Session) -> None:
    analyst, player = viewing(client, "analyst"), viewing(client, "player")
    me = player.get("/me").json()

    def draw(c: TestClient, board: str) -> dict:
        shape = {"id": str(uuid.uuid4()), "type": "text", "color": "purple", "x": 0.5, "y": 0.5, "text": "Ward here"}
        response = c.post(f"/boards/{board}/shapes", json=shape)
        assert response.status_code in (200, 201), response.text
        return next(s for s in c.get(f"/boards/{board}").json()["shapes"] if s["id"] == shape["id"])

    board = client.post("/boards", json={}).json()["id"]
    mine, theirs = draw(client, board), draw(player, board)
    assert (theirs["author_id"], theirs["author_name"]) == (me["user_id"], me["display_name"])
    assert mine["author_id"] == client.get("/me").json()["user_id"]
    assert analyst.delete(f"/boards/{board}/shapes/{theirs['id']}").status_code == 403
    assert player.delete(f"/boards/{board}/shapes/{mine['id']}").status_code == 403
    assert player.delete(f"/boards/{board}/shapes/{theirs['id']}").status_code < 300

    source_id = upload(player, b"Ward the river", "notes.md").json()["id"]
    source = db_session.get(Source, uuid.UUID(source_id))
    assert (str(source.uploaded_by_user_id), source.uploaded_by) == (me["user_id"], me["display_name"])


def test_demo_teammates_leave_the_team_as_it_was(client: TestClient, client_as, db_session: Session) -> None:
    me = viewing(client, "player").get("/me").json()
    url = f"/teams/{DEV_TEAM_ID}/members/{me['user_id']}"
    assert client.patch(url, json={"role": "head_coach"}).status_code == 409
    assert client.delete(url).status_code == 409
    # A real person can still join as the same player
    invite = next(i for i in client.get(f"/teams/{DEV_TEAM_ID}/invites").json() if i["role"] == "player")
    preview = client.get(f"/invites/{invite['url'].rsplit('/', 1)[1]}").json()
    assert not next(p for p in preview["players"] if p["id"] == me["player"]["id"])["taken"]


def test_ai_questions_are_shared_across_roles(client: TestClient) -> None:
    assert viewing(client, "player").post("/ask/quota/claim").json()["claim_id"]
    assert client.get("/ask/quota").json()["used"] == 1
    assert viewing(client, "analyst").get("/ask/quota").json()["used"] == 1
    assert get_settings().ask_ai_questions_per_day >= 1
