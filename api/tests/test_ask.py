import uuid
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from app.config import get_settings
from app.services.ask_retrieval import MAX_EVIDENCE
from seed.seed import stable_id
from tests.conftest import DEV_TEAM_ID
from tests.test_permissions import player  # noqa: F401  (fixture)


def retrieve(client: TestClient, filters: dict | None = None) -> dict:
    response = client.post("/ask/retrieve", json={"filters": filters or {}})
    assert response.status_code == 200, response.text
    return response.json()


def test_ask_retrieval_returns_evidence_records(client: TestClient) -> None:
    evidence = retrieve(client)["evidence"]

    assert evidence
    assert all(item["citation_id"] and item["text"] for item in evidence)
    assert all(item["kind"] in {"source", "action_item"} for item in evidence)


def test_players_only_retrieve_insights_they_may_see(
    client: TestClient, player: TestClient, db_session: Session  # noqa: F811
) -> None:
    for n in range(3):
        db_session.add(
            m.Insight(
                id=uuid.uuid4(), team_id=DEV_TEAM_ID, source_id=stable_id("source", "vod_alpha_g2"),
                text=f"Quokkaword secret {n}", status="approved", visibility="staff_only",
            )
        )
    db_session.commit()

    coach = retrieve(client, {"keywords": ["quokkaword"]})["evidence"]
    assert all(item["label"].startswith("Quokkaword") for item in coach)
    player_evidence = retrieve(player, {"keywords": ["quokkaword"]})["evidence"]
    assert player_evidence == []


def test_action_item_retrieval_includes_the_database_record(
    client: TestClient, db_session: Session  # noqa: F811
) -> None:
    item = m.ActionItem(
        id=uuid.uuid4(),
        team_id=DEV_TEAM_ID,
        player_id=stable_id("player", "jungle"),
        text="Review jungle ward timing",
        status="scheduled",
        priority="medium",
        kind="review",
        source="coach",
        created_at=datetime.now(UTC),
    )
    db_session.add(item)
    db_session.commit()

    evidence = retrieve(client, {"keywords": ["jungle", "ward"], "task_status": "scheduled"})["evidence"]
    task = next(record for record in evidence if record["action_item_id"] == str(item.id))
    assert task["kind"] == "action_item"
    assert task["source_id"] is None
    assert task["label"] == item.text


@pytest.mark.parametrize("due_scope", ["overdue", "today", "this_week", "upcoming"])
def test_every_due_scope_can_be_searched(client: TestClient, due_scope: str) -> None:
    response = client.post("/ask/retrieve", json={"filters": {"due_scope": due_scope}})

    assert response.status_code == 200, response.text


def test_players_only_retrieve_their_own_tasks(
    player: TestClient, db_session: Session  # noqa: F811
) -> None:
    own = m.ActionItem(
        id=uuid.uuid4(), team_id=DEV_TEAM_ID, player_id=stable_id("player", "jungle"),
        text="Review jungle ward timing", status="scheduled", priority="medium", kind="review",
        source="coach", created_at=datetime.now(UTC),
    )
    other = m.ActionItem(
        id=uuid.uuid4(), team_id=DEV_TEAM_ID, player_id=stable_id("player", "top"),
        text="Review top ward timing", status="scheduled", priority="medium", kind="review",
        source="coach", created_at=datetime.now(UTC),
    )
    db_session.add_all([own, other])
    db_session.commit()

    evidence = retrieve(player, {"keywords": ["ward"], "record_types": ["action_item"]})["evidence"]
    task_ids = {record["action_item_id"] for record in evidence if record["kind"] == "action_item"}
    assert str(own.id) in task_ids
    assert str(other.id) not in task_ids


def test_player_cannot_retrieve_a_source_they_cannot_access(
    player: TestClient, db_session: Session  # noqa: F811
) -> None:
    db_session.add(
        m.Source(
            id=uuid.uuid4(), team_id=DEV_TEAM_ID, kind="note", filename="private-pick.md",
            object_key="sources/private-pick/original.md", player_id=stable_id("player", "top"),
            status="ready", created_at=datetime.now(UTC),
        )
    )
    db_session.commit()

    evidence = retrieve(player, {"file_name": "private-pick.md"})["evidence"]
    assert evidence == []


def test_player_without_a_roster_entry_cannot_retrieve_unassigned_records(
    player: TestClient, db_session: Session  # noqa: F811
) -> None:
    user_id = uuid.UUID(player.headers["Authorization"].removeprefix("Bearer test-"))
    member = db_session.scalar(select(m.TeamMember).where(m.TeamMember.user_id == user_id))
    assert member is not None
    member.player_id = None
    db_session.commit()

    evidence = retrieve(player, {"record_types": ["source", "action_item"]})["evidence"]
    assert evidence == []


def test_retrieval_rejects_invalid_or_ambiguous_filters(client: TestClient) -> None:
    assert client.post("/ask/retrieve", json={"filters": {"folder": "staff-only"}}).status_code == 422
    assert client.post(
        "/ask/retrieve", json={"filters": {"folder": "scrims", "file_name": "review.md"}}
    ).status_code == 422
    assert client.post("/ask/retrieve", json={"filters": {"unsafe_sql": "select * from users"}}).status_code == 422


def test_retrieval_searches_only_the_requested_record_types(client: TestClient) -> None:
    evidence = retrieve(client, {"record_types": ["action_item"]})["evidence"]

    assert evidence
    assert all(item["kind"] == "action_item" for item in evidence)


def test_retrieval_returns_at_most_ten_records_best_match_first(client: TestClient) -> None:
    body = retrieve(client, {"keywords": ["ward", "drake", "wave"]})

    assert 0 < len(body["evidence"]) <= MAX_EVIDENCE
    scores = [item["score"] for item in body["evidence"]]
    assert scores == sorted(scores, reverse=True)
    assert body["strong"] is True


def test_retrieval_finds_players_by_name_or_role_word(client: TestClient) -> None:
    by_name = retrieve(client, {"text": "show player jungle's action items", "record_types": ["action_item"]})
    by_role = retrieve(client, {"text": "what should our jungler improve", "keywords": ["jungler", "improve"]})

    jungle_tasks = {item["action_item_id"] for item in by_name["evidence"]}
    assert by_name["resolved"]["player_name"] == "Player Jungle"
    assert jungle_tasks and all("Player: Player Jungle" in item["text"] for item in by_name["evidence"])
    assert by_role["resolved"]["player_name"] == "Player Jungle"
    assert by_role["strong"] is True


def test_retrieval_finds_opponents_with_or_without_team_prefix(client: TestClient) -> None:
    for text in ("what did we note about team alpha", "alpha drafts"):
        body = retrieve(client, {"text": text, "keywords": ["alpha"]})
        assert body["resolved"]["opponent_name"] == "Team Alpha"
        assert body["evidence"]


def test_role_words_that_also_mean_game_phases_pick_no_player(client: TestClient) -> None:
    body = retrieve(client, {"text": "what went wrong mid game", "keywords": ["wrong", "game"]})

    assert body["resolved"]["player_name"] is None


def test_latest_debrief_scopes_retrieval_to_the_newest_debrief(
    client: TestClient, db_session: Session  # noqa: F811
) -> None:
    newest = m.Source(
        id=uuid.uuid4(), team_id=DEV_TEAM_ID, kind="audio", filename="debrief-tonight.m4a",
        object_key="sources/debrief-tonight/original.m4a", status="ready", created_at=datetime.now(UTC),
    )
    db_session.add(newest)
    db_session.commit()

    body = retrieve(client, {"text": "summarise the last debrief", "latest": True, "kind_hint": "debrief"})

    assert body["resolved"]["file_label"] == "debrief-tonight.m4a"
    assert body["strong"] is True
    assert {item["source_id"] for item in body["evidence"]} == {str(newest.id)}


def test_unmatched_keywords_give_no_evidence_and_no_strong_match(client: TestClient) -> None:
    body = retrieve(client, {"keywords": ["zzqxv"]})

    assert body["evidence"] == []
    assert body["strong"] is False


def test_ai_questions_are_limited_per_member_and_failures_are_given_back(
    client_as, monkeypatch  # noqa: F811
) -> None:
    monkeypatch.setattr(get_settings(), "ask_ai_questions_per_day", 2)
    coach = client_as("coach")
    other = client_as("analyst")

    first = coach.post("/ask/quota/claim").json()
    second = coach.post("/ask/quota/claim").json()
    third = coach.post("/ask/quota/claim").json()
    assert first["claim_id"] and second["claim_id"]
    assert third["claim_id"] is None and third["ai_quota"]["remaining"] == 0

    # A provider failure gives the question back; a confirmed one stays counted.
    assert coach.post(f"/ask/quota/{second['claim_id']}/release").status_code == 204
    assert coach.post(f"/ask/quota/{first['claim_id']}/confirm").json()["used"] == 1
    assert coach.post(f"/ask/quota/{first['claim_id']}/release").status_code == 204
    quota = coach.get("/ask/quota").json()
    assert (quota["used"], quota["remaining"]) == (1, 1)

    # Another member has their own allowance.
    assert other.get("/ask/quota").json()["remaining"] == 2


def test_releasing_before_confirming_still_counts_the_question(client_as, monkeypatch) -> None:  # noqa: F811
    monkeypatch.setattr(get_settings(), "ask_ai_questions_per_day", 1)
    coach = client_as("coach")

    claim_id = coach.post("/ask/quota/claim").json()["claim_id"]
    coach.post(f"/ask/quota/{claim_id}/release")
    coach.post(f"/ask/quota/{claim_id}/confirm")

    assert coach.get("/ask/quota").json()["remaining"] == 0


def test_cached_answers_are_reused_for_the_same_member_question_and_evidence(client_as) -> None:  # noqa: F811
    coach = client_as("coach")
    other = client_as("coach")
    request = {"filters": {"keywords": ["drake"]}, "cache_scope": "ai:what about drake"}

    first = coach.post("/ask/retrieve", json=request).json()
    assert first["cached_answer"] is None
    answer = {"answer": "Based on the accessible team records:", "claims": []}
    assert coach.put(f"/ask/cache/{first['cache_key']}", json={"answer": answer}).status_code == 204

    assert coach.post("/ask/retrieve", json=request).json()["cached_answer"] == answer
    assert other.post("/ask/retrieve", json=request).json()["cached_answer"] is None
    assert coach.put("/ask/cache/not-a-key", json={"answer": answer}).status_code == 422


def save_turn(client: TestClient, chat_id: str, question: str, kind: str = "lookup", scope: dict | None = None) -> dict:
    answer = {"answer": f"Answer to {question}", "claims": [{"statement": f"Claim for {question}"}]}
    response = client.post(
        "/ask/chat/turns",
        json={"chat_id": chat_id, "question": question, "kind": kind, "answer": answer, "scope": scope},
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_chats_are_saved_per_member_and_the_latest_is_shown(client_as) -> None:  # noqa: F811
    coach = client_as("coach")
    other = client_as("analyst")
    assert coach.get("/ask/chat").json() == {"chat_id": None, "turns": []}

    first_chat, second_chat = str(uuid.uuid4()), str(uuid.uuid4())
    save_turn(coach, first_chat, "What did we note about Team Alpha?")
    save_turn(coach, first_chat, "And their jungler?")
    chat = coach.get("/ask/chat").json()
    assert chat["chat_id"] == first_chat
    assert [turn["question"] for turn in chat["turns"]] == ["What did we note about Team Alpha?", "And their jungler?"]

    # New chat: the latest one is shown; the old one stays saved.
    save_turn(coach, second_chat, "Which tasks are overdue?", kind="tasks")
    assert coach.get("/ask/chat").json()["chat_id"] == second_chat
    assert other.get("/ask/chat").json()["turns"] == []


def test_each_member_keeps_only_their_latest_turns(client_as, monkeypatch) -> None:  # noqa: F811
    from app.services import ask_chat

    monkeypatch.setattr(ask_chat, "MAX_TURNS_PER_MEMBER", 2)
    coach = client_as("coach")
    chat_id = str(uuid.uuid4())
    for question in ("one", "two", "three"):
        save_turn(coach, chat_id, question)

    assert [turn["question"] for turn in coach.get("/ask/chat").json()["turns"]] == ["two", "three"]


def test_follow_ups_carry_on_with_the_chats_opponent(client_as) -> None:  # noqa: F811
    coach = client_as("coach")
    other = client_as("coach")
    chat_id = str(uuid.uuid4())
    first = coach.post("/ask/retrieve", json={"filters": {"text": "alpha drafts", "keywords": ["alpha"]}}).json()
    assert first["scope"]["opponent_id"]
    save_turn(coach, chat_id, "alpha drafts", scope=first["scope"])

    follow_up = {"filters": {"text": "why do they win", "keywords": ["win"]}, "chat_id": chat_id}
    carried = coach.post("/ask/retrieve", json=follow_up).json()
    assert carried["resolved"]["opponent_name"] == "Team Alpha"
    assert carried["evidence"] and carried["strong"] is True

    # Naming someone else wins over the chat; another member cannot borrow this chat.
    named = coach.post(
        "/ask/retrieve", json={**follow_up, "filters": {"text": "and player jungle", "keywords": []}}
    ).json()
    assert named["resolved"]["opponent_name"] is None and named["resolved"]["player_name"] == "Player Jungle"
    assert other.post("/ask/retrieve", json=follow_up).json()["resolved"]["opponent_name"] is None


def test_ai_follow_ups_get_recent_turns_and_their_own_cache_key(client_as) -> None:  # noqa: F811
    coach = client_as("coach")
    chat_id = str(uuid.uuid4())
    request = {"filters": {"keywords": ["drake"]}, "cache_scope": "ai:what about drake"}
    alone = coach.post("/ask/retrieve", json=request).json()
    assert alone["history"] == []

    for question in ("help", "one", "two", "three", "four"):
        save_turn(coach, chat_id, question, kind="help" if question == "help" else "lookup")
    without_history = coach.post("/ask/retrieve", json={**request, "chat_id": chat_id}).json()
    with_history = coach.post("/ask/retrieve", json={**request, "chat_id": chat_id, "history": True}).json()

    assert without_history["history"] == []
    assert [turn["question"] for turn in with_history["history"]] == ["two", "three", "four"]
    assert with_history["history"][0]["answer"] == "Answer to two Claim for two"
    assert with_history["cache_key"] != alone["cache_key"]


def test_saved_turns_are_validated(client: TestClient) -> None:
    chat_id = str(uuid.uuid4())
    bad_kind = {"chat_id": chat_id, "question": "x", "kind": "sql", "answer": {}}
    huge = {"chat_id": chat_id, "question": "x", "kind": "lookup", "answer": {"answer": "a" * 40_000}}

    assert client.post("/ask/chat/turns", json=bad_kind).status_code == 422
    assert client.post("/ask/chat/turns", json=huge).status_code == 413
