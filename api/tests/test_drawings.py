"""Whiteboards: VOD drawings and blank boards, who may change what, and live updates."""

import asyncio
import json
import uuid
from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from PIL import Image as PILImage
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import models as m
from app.auth import Member
from app.services import drawing
from seed.seed import stable_id
from tests.conftest import DEV_TEAM_ID

VOD = stable_id("source", "vod_alpha_g2")


def circle(**changes) -> dict:
    return {"id": str(uuid.uuid4()), "type": "circle", "color": "purple", "x": 0.5, "y": 0.5, "r": 0.1, **changes}


def user_id(client: TestClient) -> str:
    return client.headers["Authorization"].removeprefix("Bearer test-")


def new_drawing(client: TestClient, **changes) -> dict:
    response = client.post(f"/vods/{VOD}/drawings", json={"seconds": 30, "shape": circle(), **changes})
    assert response.status_code == 201, response.text
    return response.json()


def new_board(client: TestClient, name: str = "Draft ideas") -> dict:
    response = client.post("/boards", json={"name": name})
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture(params=["drawings", "boards"])
def canvas_url(request, client: TestClient) -> str:
    """A head coach's VOD drawing (with one shape) or blank board."""
    made = new_drawing(client) if request.param == "drawings" else new_board(client)
    return f"/{request.param}/{made['id']}"


def test_a_drawing_starts_with_its_first_shape(client: TestClient) -> None:
    made = new_drawing(client, label="  Ward   here ")
    assert made["name"] == "Ward here"
    assert (made["vod_id"], made["seconds"], made["version"]) == (str(VOD), 30, 1)
    assert made["created_by"] == user_id(client) and made["created_by_name"] == "Head coach"
    assert client.get(f"/drawings/{made['id']}").json() == made
    listed = client.get("/drawings", params={"vod_id": str(VOD)}).json()
    assert [d["id"] for d in listed] == [made["id"]]
    assert "shapes" not in listed[0]
    assert client.post(f"/vods/{uuid.uuid4()}/drawings", json={"seconds": 1, "shape": circle()}).status_code == 404
    assert client.post(f"/vods/{VOD}/drawings", json={"seconds": 80_000, "shape": circle()}).status_code == 422


@pytest.mark.parametrize("role", ["coach", "analyst", "player"])
def test_every_role_sees_and_draws(client: TestClient, client_as, canvas_url: str, role: str) -> None:
    member = client_as(role)
    vod = member.get("/vods").json()[0]
    assert vod["id"] == str(VOD) and vod["created_at"] and isinstance(vod["tags"], list)
    before = member.get(canvas_url).json()["version"]
    saved = member.post(f"{canvas_url}/shapes", json=circle())
    assert saved.status_code == 201 and saved.json()["version"] == before + 1
    assert client.get(canvas_url).json()["shapes"][-1] == saved.json()["shape"]
    assert member.patch(canvas_url, json={"name": "Renamed"}).json()["name"] == "Renamed"


def test_the_author_comes_from_the_sign_in(client: TestClient, client_as, canvas_url: str) -> None:
    player = client_as("player")
    forged = circle(author_id=user_id(client), author_name="Head coach")
    shape = player.post(f"{canvas_url}/shapes", json=forged).json()["shape"]
    assert shape["author_id"] == user_id(player)
    assert shape["author_name"] == "Player Jungle"
    assert {"user_id": user_id(player), "name": "Player Jungle"} in client.get(canvas_url).json()["people"]


def test_members_erase_their_own_shapes_and_coaches_any(client: TestClient, client_as, canvas_url: str) -> None:
    player, analyst, coach = client_as("player"), client_as("analyst"), client_as("coach")
    mine = player.post(f"{canvas_url}/shapes", json=circle()).json()["shape"]["id"]
    theirs = client.post(f"{canvas_url}/shapes", json=circle()).json()["shape"]["id"]
    assert player.delete(f"{canvas_url}/shapes/{theirs}").status_code == 403
    assert analyst.delete(f"{canvas_url}/shapes/{mine}").status_code == 403
    assert player.delete(f"{canvas_url}/shapes/{mine}").status_code == 204
    assert player.delete(f"{canvas_url}/shapes/{mine}").status_code == 204  # already gone
    assert coach.delete(f"{canvas_url}/shapes/{theirs}").status_code == 204


def test_only_the_creator_or_a_coach_deletes(client: TestClient, client_as, canvas_url: str) -> None:
    player, coach = client_as("player"), client_as("coach")
    assert player.delete(canvas_url).status_code == 403
    assert coach.delete(canvas_url).status_code == 204
    assert client.get(canvas_url).status_code == 404
    own = new_board(player)
    assert player.delete(f"/boards/{own['id']}").status_code == 204


def test_a_repeated_request_adds_one_shape(client: TestClient, client_as, canvas_url: str) -> None:
    shape = circle()
    first = client.post(f"{canvas_url}/shapes", json=shape).json()
    assert client.post(f"{canvas_url}/shapes", json=shape).json() == first
    assert client_as("player").post(f"{canvas_url}/shapes", json=shape).status_code == 409


def test_shapes_are_checked(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    board = f"/boards/{new_board(client)['id']}/shapes"
    good = [
        {"id": str(uuid.uuid4()), "type": "pen", "color": "black", "points": [[0, 0], [1, 1]]},
        {"id": str(uuid.uuid4()), "type": "arrow", "color": "blue", "from": [0.1, 0.2], "to": [0.3, 0.4]},
        {"id": str(uuid.uuid4()), "type": "text", "color": "purple", "x": 0.1, "y": 0.1, "text": " Ward here "},
        circle(color="#f08c3a"),  # from the colour picker
    ]
    for shape in good:
        assert client.post(board, json=shape).status_code == 201, shape
    saved = client.get(board.removesuffix("/shapes")).json()["shapes"]
    assert saved[1]["from"] == [0.1, 0.2] and saved[2]["text"] == "Ward here"
    assert saved[3]["color"] == "#f08c3a"
    bad = [
        circle(x=1.2),
        circle(r=0),
        circle(color="red"),
        circle(color="#f08c3a80"),
        circle(color="#f08c3a;x"),
        circle(color="#f08c3a\n"),
        circle(color="white"),  # invisible on a white board
        circle(type="square"),
        {**good[0], "id": str(uuid.uuid4()), "points": [[0, 0]] * 401},
        {**good[2], "id": str(uuid.uuid4()), "text": "  "},
    ]
    for shape in bad:
        assert client.post(board, json=shape).status_code == 422, shape
    vod = f"/drawings/{new_drawing(client)['id']}/shapes"
    assert client.post(vod, json=circle(color="black")).status_code == 422
    assert client.post(vod, json=circle(color="#f08c3a")).status_code == 201
    monkeypatch.setattr(drawing, "MAX_SHAPES", 4)
    assert client.post(board, json=circle()).status_code == 409


def test_other_teams_cannot_reach_them(client: TestClient, db_session: Session, canvas_url: str) -> None:
    kind, canvas_id = canvas_url.strip("/").split("/")
    other = m.Team(id=uuid.uuid4(), name="Other team")
    db_session.add(other)
    db_session.flush()
    model = m.VodDrawing if kind == "drawings" else m.Board
    db_session.get(model, uuid.UUID(canvas_id)).team_id = other.id
    db_session.commit()
    assert client.get(canvas_url).status_code == 404
    assert client.get(f"{canvas_url}/live").status_code == 404
    assert client.patch(canvas_url, json={"name": "x"}).status_code == 404
    assert client.delete(canvas_url).status_code == 404
    assert client.post(f"{canvas_url}/shapes", json=circle()).status_code == 404
    assert client.patch(f"{canvas_url}/shapes/{uuid.uuid4()}", json={"x": 0, "y": 0}).status_code == 404
    assert client.get(f"/{kind}").json() == []


# --- moving ---


def test_anyone_moves_any_shape_and_it_keeps_its_author(client: TestClient, client_as, canvas_url: str) -> None:
    under = client.post(f"{canvas_url}/shapes", json=circle()).json()["shape"]
    over = client.post(f"{canvas_url}/shapes", json=circle()).json()["shape"]
    before = client.get(canvas_url).json()
    moved = client_as("player").patch(f"{canvas_url}/shapes/{under['id']}", json={"x": 0.2, "y": 0.3})
    assert moved.status_code == 200
    assert moved.json() == {"version": before["version"] + 1, "shape": {**under, "x": 0.2, "y": 0.3}}
    assert [s["id"] for s in client.get(canvas_url).json()["shapes"]][-2:] == [under["id"], over["id"]]
    again = client.patch(f"{canvas_url}/shapes/{under['id']}", json={"x": 0.2, "y": 0.3})
    assert again.json() == moved.json()  # nothing changed, so no new version
    assert client.patch(f"{canvas_url}/shapes/{uuid.uuid4()}", json={"x": 0, "y": 0}).status_code == 404
    assert client.patch(f"{canvas_url}/shapes/{under['id']}", json={"x": 1.5, "y": 0}).status_code == 422


@pytest.mark.parametrize(
    ("shape", "to", "expected"),
    [
        ({"type": "pen", "points": [[0.5, 0.5], [0.7, 0.4]]}, (0.1, 0.6), {"points": [[0.1, 0.6], [0.3, 0.5]]}),
        ({"type": "pen", "points": [[0.5, 0.5], [0.7, 0.4]]}, (1, 0), {"points": [[0.8, 0.1], [1, 0]]}),
        ({"type": "arrow", "from": [0.2, 0.2], "to": [0.1, 0.4]}, (0, 0.9), {"from": [0.1, 0.8], "to": [0, 1]}),
        ({"type": "image", "x": 0.1, "y": 0.1, "w": 0.3, "h": 0.4}, (1, 1), {"x": 0.7, "y": 0.6}),
        ({"type": "text", "x": 0.1, "y": 0.1}, (1, 1), {"x": 1, "y": 1}),
    ],
)
def test_moved_shapes_keep_their_form_inside_the_frame(shape: dict, to: tuple, expected: dict) -> None:
    assert drawing.moved(shape, *to) == {**shape, **expected}


# --- live updates ---


def follow(canvas_id: uuid.UUID, read, steps, recheck: float = 5.0) -> list[dict]:
    """Run the stream, calling one step after each event, and return every event."""

    async def run() -> list[dict]:
        async def connected() -> bool:
            return False

        events = []
        stream = drawing.live_events(canvas_id, read, connected, recheck)
        remaining = list(steps)
        async with asyncio.timeout(10):
            async for text in stream:
                if text.startswith(":"):
                    continue
                events.append(json.loads(text.removeprefix("data: ")))
                if not remaining:
                    break
                remaining.pop(0)()
        await stream.aclose()
        return events

    return asyncio.run(run())


def test_the_stream_sends_the_drawing_then_each_change(client: TestClient, db_session: Session) -> None:
    board_id = uuid.UUID(new_board(client)["id"])
    member = Member(uuid.UUID(user_id(client)), DEV_TEAM_ID, "head_coach", None, "Head coach", None)
    shape = circle()
    url = f"/boards/{board_id}"
    events = follow(
        board_id,
        drawing.reader(db_session, m.Board, board_id, member),
        [
            lambda: client.post(f"{url}/shapes", json=shape),
            lambda: client.patch(f"{url}/shapes/{shape['id']}", json={"x": 0.3, "y": 0.3}),
            lambda: client.patch(url, json={"name": "Drake"}),
            lambda: client.delete(f"{url}/shapes/{shape['id']}"),
            lambda: client.delete(url),
        ],
    )
    assert [e["type"] for e in events] == ["snapshot", "added", "moved", "renamed", "removed", "deleted"]
    assert events[0]["canvas"]["shapes"] == []
    assert events[1]["shape"]["author_name"] == "Head coach"
    assert [e.get("version") for e in events] == [0, 1, 2, 3, 4, None]
    assert not drawing.broker._listeners  # nothing is left behind


def test_a_missed_change_sends_the_whole_drawing_again() -> None:
    canvas_id = uuid.uuid4()
    versions = iter([1, 4])

    def read(version: int | None) -> dict:
        return {"type": "snapshot", "version": next(versions)}

    events = follow(
        canvas_id,
        read,
        [lambda: [drawing.broker.publish(canvas_id, {"type": "added", "version": v}) for v in (1, 4, 3, 5)], lambda: None],
    )
    assert [(e["type"], e["version"]) for e in events] == [("snapshot", 1), ("snapshot", 4), ("added", 5)]


def test_the_recheck_finds_changes_from_another_process() -> None:
    versions = iter([1, 2])
    events = follow(
        uuid.uuid4(), lambda version: {"type": "snapshot", "version": next(versions)}, [lambda: None], recheck=0.05
    )
    assert [e["version"] for e in events] == [1, 2]


def test_removed_members_stop_receiving_changes(client: TestClient, client_as, db_session: Session) -> None:
    board_id = uuid.UUID(new_board(client)["id"])
    player = uuid.UUID(user_id(client_as("player")))
    member = Member(player, DEV_TEAM_ID, "player", None, "Player Jungle", None)
    read = drawing.reader(db_session, m.Board, board_id, member)
    assert read(None)["type"] == "snapshot"
    assert read(0) is None
    db_session.execute(delete(m.TeamMember).where(m.TeamMember.user_id == player))
    db_session.commit()
    assert read(0) == {"type": "deleted"}
    assert db_session.scalar(select(m.Board.id).where(m.Board.id == board_id)) == board_id


# --- details ---


def test_details_are_saved_a_field_at_a_time_and_everyone_reads_them(client: TestClient, client_as) -> None:
    url = f"/drawings/{new_drawing(client)['id']}"
    first = client.patch(f"{url}/details", json={"category": "vision", "observation": "  No ward at drake\r\nat 6:00 "})
    assert first.status_code == 200, first.text
    second = client.patch(f"{url}/details", json={"takeaway": "Ward a minute early"}).json()
    assert (second["category"], second["observation"]) == ("vision", "No ward at drake\nat 6:00")
    assert second["version"] == first.json()["version"] + 1
    # Saving the same again changes nothing
    assert client.patch(f"{url}/details", json={"category": "vision"}).json()["version"] == second["version"]
    player = client_as("player")
    assert player.get(url).json()["takeaway"] == "Ward a minute early"
    listed = player.get("/drawings", params={"vod_id": str(VOD)}).json()
    assert (listed[0]["category"], listed[0]["takeaway"]) == ("vision", "Ward a minute early")
    titled = client.patch(f"{url}/details", json={"name": "  Late   ward "}).json()
    assert (titled["name"], titled["category"]) == ("Late ward", "vision")
    cleared = client.patch(f"{url}/details", json={"category": None, "takeaway": " "}).json()
    assert (cleared["category"], cleared["takeaway"]) == (None, None)
    assert cleared["observation"] == "No ward at drake\nat 6:00"


def test_the_creator_and_coaches_edit_details(client: TestClient, client_as) -> None:
    player = client_as("player")
    coachs = f"/drawings/{new_drawing(client)['id']}/details"
    players = f"/drawings/{new_drawing(player, seconds=31)['id']}/details"
    change = {"observation": "Late rotation"}
    assert player.patch(coachs, json=change).status_code == 403
    assert client_as("analyst").patch(coachs, json=change).status_code == 403
    assert player.patch(players, json=change).status_code == 200
    assert client_as("coach").patch(players, json={"takeaway": "Move first"}).status_code == 200


def test_details_are_checked(client: TestClient, db_session: Session) -> None:
    drawing_id = new_drawing(client)["id"]
    url = f"/drawings/{drawing_id}/details"
    for category in m.DRAWING_CATEGORIES:
        assert client.patch(url, json={"category": category}).status_code == 200, category
    for bad in ({"category": "laning"}, {"name": "x" * 121}, {"observation": "x" * 1001}, {"takeaway": "x" * 1001}, {"seconds": 3}):
        assert client.patch(url, json=bad).status_code == 422, bad
    assert client.patch(f"/boards/{new_board(client)['id']}/details", json={}).status_code == 404
    other = m.Team(id=uuid.uuid4(), name="Other team")
    db_session.add(other)
    db_session.flush()
    db_session.get(m.VodDrawing, uuid.UUID(drawing_id)).team_id = other.id
    db_session.commit()
    assert client.patch(url, json={"category": "macro"}).status_code == 404


def test_the_stream_sends_details(client: TestClient, db_session: Session) -> None:
    drawing_id = uuid.UUID(new_drawing(client)["id"])
    member = Member(uuid.UUID(user_id(client)), DEV_TEAM_ID, "head_coach", None, "Head coach", None)
    url = f"/drawings/{drawing_id}"
    events = follow(
        drawing_id,
        drawing.reader(db_session, m.VodDrawing, drawing_id, member),
        [lambda: client.patch(f"{url}/details", json={"name": " Drake ", "category": "macro"}), lambda: client.delete(url)],
    )
    assert events[1] == {"type": "details", "version": 2, "name": "Drake", "category": "macro", "observation": None, "takeaway": None}


# --- pasted pictures ---


def picture(size: tuple[int, int] = (4, 3)) -> bytes:
    data = BytesIO()
    PILImage.new("RGB", size, (90, 85, 237)).save(data, "PNG")
    return data.getvalue()


def paste(client: TestClient, board_id: str, data: bytes | None = None, **changes):
    place = {"id": str(uuid.uuid4()), "x": 0.1, "y": 0.2, "w": 0.3, "h": 0.4, **changes}
    return client.post(f"/boards/{board_id}/images", data=place, files={"file": ("pasted", data or picture())})


def test_a_pasted_picture_is_stored_and_shown_to_the_team(client: TestClient, client_as, test_settings) -> None:
    player, board = client_as("player"), new_board(client)["id"]
    saved = paste(player, board).json()
    shape = saved["shape"]
    assert saved["version"] == 1 and shape["type"] == "image" and shape["author_name"] == "Player Jungle"
    assert [shape[k] for k in "xywh"] == [0.1, 0.2, 0.3, 0.4]
    assert client.get(f"/boards/{board}").json()["shapes"] == [shape]
    link = client.get(f"/boards/{board}/images/{shape['id']}").json()
    assert client.get(link["url"]).content == picture()
    assert paste(player, board, id=shape["id"]).json() == saved  # the same request sent twice
    assert paste(client, board, id=shape["id"]).status_code == 409
    assert client.get(link["url"]).status_code == 200

    files = lambda: [f for f in (test_settings / "boards").rglob("*") if f.is_file()]  # noqa: E731
    assert len(files()) == 1
    assert client.delete(f"/boards/{board}/shapes/{shape['id']}").status_code == 204
    assert files() == [] and client.get(f"/boards/{board}/images/{shape['id']}").status_code == 404
    paste(client, board)
    assert len(files()) == 1
    client.delete(f"/boards/{board}")
    assert files() == []


def test_pasted_pictures_are_checked(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    board = new_board(client)["id"]
    assert paste(client, board, b"<svg onload=alert(1)>").status_code == 415
    assert paste(client, board, w=0).status_code == 422
    assert paste(client, board, x=2).status_code == 422
    assert paste(client, str(uuid.uuid4())).status_code == 404
    forged = {"id": str(uuid.uuid4()), "type": "image", "color": "black", "x": 0, "y": 0, "w": 1, "h": 1, "ext": "png"}
    assert client.post(f"/boards/{board}/shapes", json=forged).status_code == 422
    monkeypatch.setattr(drawing, "MAX_IMAGES", 1)
    assert paste(client, board).status_code == 201
    assert paste(client, board).status_code == 409


def test_other_teams_cannot_paste_or_see_pictures(client: TestClient, db_session: Session) -> None:
    board = new_board(client)["id"]
    shape = paste(client, board).json()["shape"]["id"]
    other = m.Team(id=uuid.uuid4(), name="Other team")
    db_session.add(other)
    db_session.flush()
    db_session.get(m.Board, uuid.UUID(board)).team_id = other.id
    db_session.commit()
    assert paste(client, board).status_code == 404
    assert client.get(f"/boards/{board}/images/{shape}").status_code == 404


def test_the_vod_list_has_each_files_details(client: TestClient, db_session: Session) -> None:
    source = db_session.get(m.Source, VOD)
    source.title, source.description, source.tags = "Scrim game 2", "Bot lane focus", ["Scrim", "Team Alpha"]
    db_session.commit()
    before = client.get("/vods").json()[0]
    assert (before["title"], before["description"], before["tags"]) == ("Scrim game 2", "Bot lane focus", ["Scrim", "Team Alpha"])
    new_drawing(client)
    assert client.get("/vods").json()[0]["drawing_count"] == before["drawing_count"] + 1
