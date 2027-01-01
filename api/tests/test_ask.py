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


# --- drawings ---

VOD = stable_id("source", "vod_alpha_g2")


def add_drawing(db: Session, **changes) -> str:
    """A drawing with one circle, and any words given."""
    circle = {"id": str(uuid.uuid4()), "type": "circle", "color": "purple", "x": 0.5, "y": 0.5, "r": 0.1}
    note = changes.pop("note", None)
    text = {"id": str(uuid.uuid4()), "type": "text", "color": "purple", "x": 0.5, "y": 0.5, "text": note}
    drawing = m.VodDrawing(
        **{"id": uuid.uuid4(), "team_id": DEV_TEAM_ID, "source_id": VOD, "seconds": 108,
           "shapes": [circle, text] if note else [circle], **changes}
    )
    db.add(drawing)
    db.commit()
    return f"drawing:{drawing.id}"


def drawings_in(body: dict) -> list[str]:
    return [item["citation_id"] for item in body["evidence"] if item["citation_id"].startswith("drawing:")]


@pytest.mark.parametrize("words", [
    {"label": "Quokka setup"}, {"observation": "The quokka was late"}, {"takeaway": "Quokka first"},
    {"note": 'Put a "quokka" here'},
])
def test_every_role_finds_drawings_by_their_words(
    client: TestClient, player: TestClient, db_session: Session, words: dict  # noqa: F811
) -> None:
    made = add_drawing(db_session, **words)
    add_drawing(db_session)  # nothing written, so never found
    for member in (client, player):
        body = retrieve(member, {"keywords": ["quokka"]})
        assert drawings_in(body) == [made]
        assert body["strong"] is True
        item = body["evidence"][0]
        assert (item["source_id"], item["source_kind"], item["vod_seconds"]) == (str(VOD), "vod", 108)
        assert item["score"] == 1 and "quokka" in item["text"].lower()


def test_drawings_are_found_by_category_and_folder(client: TestClient, db_session: Session) -> None:
    pathing = add_drawing(db_session, category="jungle_pathing")
    draft = add_drawing(db_session, category="draft_execution")
    assert pathing in drawings_in(retrieve(client, {"keywords": ["pathing"]}))
    in_draft = drawings_in(retrieve(client, {"folder": "draft", "keywords": ["execution"]}))
    assert draft in in_draft and pathing not in in_draft
    assert drawings_in(retrieve(client, {"folder": "patch-notes"})) == []
    assert drawings_in(retrieve(client, {"record_types": ["action_item"]})) == []


def test_drawings_follow_the_player_and_opponent_asked_about(client: TestClient, db_session: Session) -> None:
    event = m.Event(
        id=uuid.uuid4(), team_id=DEV_TEAM_ID, type="scrim",
        starts_at=datetime.now(UTC), ends_at=datetime.now(UTC),
        opponent_id=db_session.scalar(
            select(m.Opponent.id).where(m.Opponent.team_id == DEV_TEAM_ID, m.Opponent.name == "Team Alpha")
        ),
    )
    db_session.add(event)
    db_session.flush()
    vod = m.Source(
        id=uuid.uuid4(), team_id=DEV_TEAM_ID, kind="vod", filename="scrim.mp4", object_key="x", status="ready",
        event_id=event.id,
    )
    other = m.Source(
        id=uuid.uuid4(), team_id=DEV_TEAM_ID, kind="vod", filename="solo.mp4", object_key="y", status="ready",
    )
    db_session.add_all([vod, other])
    db_session.flush()
    played = add_drawing(db_session, source_id=vod.id, observation="Late rotation")
    named = add_drawing(db_session, source_id=other.id, observation="Player Jungle paths like Team Alpha")
    neither = add_drawing(db_session, source_id=other.id, observation="Wave crash")
    about_alpha = drawings_in(retrieve(client, {"text": "what did we note about team alpha"}))
    assert {played, named} <= set(about_alpha) and neither not in about_alpha
    assert drawings_in(retrieve(client, {"text": "how does player jungle path"})) == [named]


def test_long_details_keep_the_takeaway_and_edits_change_the_cache_key(client: TestClient, db_session: Session) -> None:
    made = add_drawing(db_session, observation="quokka " * 140, takeaway="Move first")
    request = {"filters": {"keywords": ["quokka"]}, "cache_scope": "ai:quokka"}
    before = client.post("/ask/retrieve", json=request).json()
    assert "Coaching takeaway: Move first" in before["evidence"][0]["text"]
    edited = client.patch(f"/drawings/{made.removeprefix('drawing:')}/details", json={"takeaway": "Move second"})
    assert edited.status_code == 200
    assert client.post("/ask/retrieve", json=request).json()["cache_key"] != before["cache_key"]


def test_insights_and_drawings_share_the_answer(client: TestClient, db_session: Session) -> None:
    for n in range(12):
        db_session.add(m.Insight(
            id=uuid.uuid4(), team_id=DEV_TEAM_ID, source_id=VOD, text=f"Quokka insight {n}", status="approved",
        ))
        add_drawing(db_session, observation=f"Quokka drawing {n}")
    body = retrieve(client, {"keywords": ["quokka"]})
    assert len(body["evidence"]) == MAX_EVIDENCE and len(drawings_in(body)) == MAX_EVIDENCE // 2


def test_other_teams_drawings_are_never_found(client: TestClient, db_session: Session) -> None:
    other = m.Team(id=uuid.uuid4(), name="Other team")
    db_session.add(other)
    db_session.flush()
    add_drawing(db_session, team_id=other.id, observation="Quokka")
    assert retrieve(client, {"keywords": ["quokka"]})["evidence"] == []


# --- boards ---


def add_board(db: Session, title: str = "Untitled board", notes: tuple[str, ...] = (), team_id=DEV_TEAM_ID) -> str:
    shapes = [
        {"id": str(uuid.uuid4()), "type": "text", "color": "purple", "x": 0.5, "y": 0.5, "text": note} for note in notes
    ]
    board = m.Board(id=uuid.uuid4(), team_id=team_id, title=title, shapes=shapes)
    db.add(board)
    db.commit()
    return f"board:{board.id}"


def boards_in(body: dict) -> set[str]:
    return {item["citation_id"] for item in body["evidence"] if item["citation_id"].startswith("board:")}


def test_every_role_finds_boards_by_name_or_notes(
    client: TestClient, player: TestClient, db_session: Session  # noqa: F811
) -> None:
    named = add_board(db_session, "Quokka plans")
    written = add_board(db_session, notes=("wave " * 200, "wave " * 200, "Quokka top side"))
    add_board(db_session)  # nothing written, so never found
    other = m.Team(id=uuid.uuid4(), name="Other team")
    db_session.add(other)
    db_session.flush()
    add_board(db_session, "Quokka secrets", team_id=other.id)
    for member in (client, player):
        body = retrieve(member, {"keywords": ["quokka"]})
        assert boards_in(body) == {named, written} and body["strong"] is True
        item = next(i for i in body["evidence"] if i["citation_id"] == written)
        assert "Notes on the board: Quokka top side" in item["text"]  # the matching note comes first
        assert (item["source_id"], item["source_kind"]) == (None, "board")
    assert boards_in(retrieve(client, {"keywords": ["untitled"]})) == set()


def test_boards_are_left_out_of_questions_about_something_else(client: TestClient, db_session: Session) -> None:
    alpha = add_board(db_session, "Plans for Team Alpha")
    draft = add_board(db_session, "Draft ideas")
    assert boards_in(retrieve(client, {"text": "what did we note about team alpha"})) <= {alpha}
    assert boards_in(retrieve(client, {"text": "team alpha plans", "keywords": ["alpha", "plans"]})) == {alpha}
    assert boards_in(retrieve(client, {"folder": "draft", "keywords": ["ideas"]})) == {draft}
    assert boards_in(retrieve(client, {"folder": "vods"})) == set()
    assert boards_in(retrieve(client, {"latest": True, "kind_hint": "vod"})) == set()


# --- the last VOD ---


def test_players_ask_about_the_teams_last_vod_and_see_only_what_they_may(
    player: TestClient, db_session: Session  # noqa: F811
) -> None:
    vod = m.Source(
        id=uuid.uuid4(), team_id=DEV_TEAM_ID, kind="vod", filename="tonight.mp4", object_key="z", status="ready",
        description="Staff description", created_at=datetime.now(UTC),
    )
    db_session.add(vod)
    db_session.flush()
    db_session.add(m.Transcript(team_id=DEV_TEAM_ID, source_id=vod.id, text="Private transcript", segments=[]))
    shown = m.Insight(
        id=uuid.uuid4(), team_id=DEV_TEAM_ID, source_id=vod.id, text="Good rotation", status="approved", visibility="team",
    )
    hidden = m.Insight(
        id=uuid.uuid4(), team_id=DEV_TEAM_ID, source_id=vod.id, text="Bench plans", status="approved",
        visibility="staff_only",
    )
    db_session.add_all([shown, hidden])
    made = add_drawing(db_session, source_id=vod.id, observation="Late rotation")

    chat_id = str(uuid.uuid4())
    latest = {"latest": True, "kind_hint": "vod", "text": "summarise the last vod"}
    first = player.post("/ask/retrieve", json={"filters": latest, "chat_id": chat_id}).json()
    assert first["resolved"]["file_label"] == "tonight.mp4"
    assert {i["citation_id"] for i in first["evidence"]} == {f"insight:{shown.id}", made}

    save_turn(player, chat_id, "Summarise the last vod", "ai", first["scope"])
    follow_up = {"filters": {"text": "why"}, "chat_id": chat_id}
    again = player.post("/ask/retrieve", json=follow_up).json()
    assert {i["citation_id"] for i in again["evidence"]} == {f"insight:{shown.id}", made}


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


def suggest(client: TestClient, insight_id: uuid.UUID, **extra):
    body = {"filters": {"keywords": ["zzzz"]}, "insight_id": str(insight_id), "cache_scope": "steps:x", **extra}
    return client.post("/ask/retrieve", json=body)


def test_a_question_about_an_insight_starts_with_it_and_stays_on_its_player(client: TestClient, db_session: Session) -> None:
    herald = stable_id("insight", "vod_herald_late")
    support = stable_id("player", "support")
    db_session.get(m.Insight, herald).player_ids = [support]
    db_session.commit()
    body = suggest(client, herald).json()
    found = [e["citation_id"] for e in body["evidence"]]
    assert found[0] == f"insight:{herald}" and len(found) == len(set(found)) and 1 < len(found) <= MAX_EVIDENCE
    assert body["strong"] is True
    assert body["scope"] == {"player_id": str(support), "opponent_id": None, "file_id": None}
    for insight_id in (e["insight_id"] for e in body["evidence"] if e["insight_id"]):
        assert support in db_session.get(m.Insight, uuid.UUID(insight_id)).player_ids


def test_a_question_about_a_shared_insight_looks_at_its_opponent(client: TestClient, db_session: Session) -> None:
    insight = db_session.get(m.Insight, stable_id("insight", "vod_herald_late"))
    assert len(insight.player_ids) > 1
    assert suggest(client, insight.id).json()["scope"]["opponent_id"] == str(insight.opponent_id)
    insight.player_ids, insight.opponent_id = [], None
    db_session.commit()
    assert [e["insight_id"] for e in suggest(client, insight.id).json()["evidence"]] == [str(insight.id)]


def test_a_question_about_an_insight_needs_access_to_it(
    client: TestClient, player: TestClient, db_session: Session  # noqa: F811
) -> None:
    suggested = stable_id("insight", "vod_herald_late")
    assert suggest(client, suggested).status_code == 200
    assert suggest(player, suggested).status_code == 404
    assert suggest(client, uuid.uuid4()).status_code == 404
