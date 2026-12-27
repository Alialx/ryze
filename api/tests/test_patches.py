import json
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy.orm import Session

from app import models as m
from app.config import get_settings
from app.services import patch_notes
from seed.seed import stable_id

ICON = "https://ddragon.leagueoflegends.com/cdn/16.1.1/img/champion/{}.png"


def block(name: str, reason: str, groups: str) -> str:
    return (
        f'<p><img src="https://resize.example.com/image?f={ICON.format(name)}"></p><h3><a href="#">{name}</a></h3>'
        f"<blockquote><p>{reason}</p></blockquote>{groups}"
    )


ARTICLE = (
    "<h2>Patch Highlights</h2><p>Hello</p><h2>Champions</h2>"
    + block(
        "Nocturne", "He&nbsp;needs help. So we help. Third sentence.",
        "<h4>Base Stats</h4><ul><li><strong>Armor</strong>: 30 ⇒ <strong>34</strong></li></ul>"
        '<h4><img src="https://evil.example.com/q.png">Q - Dusk</h4><ul><li><strong>Cooldown</strong>: 10 / 9 ⇒ 9 / 8</li>'
        "<li><span>&nbsp;NEW&nbsp;</span> <strong>Trail</strong>: Lasts longer<ul><li>and glows</li></ul></li></ul>",
    )
    + block("Kai’Sa", "Too strong.", "<h4>Q - Rain</h4><ul><li>Damage: 40 / 55 (+50% AD) ⇒ 40 / 50 (+50% AD)</li></ul>")
    + block("Leona", "Mixed.", "<h4>W</h4><ul><li>Damage: 10 ⇒ 12</li><li>Mana Cost: 50 ⇒ 60</li></ul>")
    + block("Vi", "Words only.", "<h4>E</h4><ul><li>Feels smoother</li></ul>")
    + "<h2>Items</h2>" + block("Long Sword", "Sharper.", "<ul><li>Attack Damage: 10 ⇒ 12</li></ul>")
    + "<h2>ARAM</h2><h3>Teemo</h3><ul><li>Damage: 1 ⇒ 2</li></ul>"
    + "<h2>Upcoming Skins &amp; Chromas</h2><p>The following skins will be released in this patch:</p><h4>Santa Vi</h4>"
    + "<p>The following chromas will be released this patch:</p><h4>Santa Vi (Red)</h4>"
)


def page(blades: list) -> str:
    data = {"props": {"pageProps": {"page": {"blades": blades}}}}
    return f'<script id="__NEXT_DATA__" type="application/json">{json.dumps(data)}</script>'


def article_page(html: str = ARTICLE) -> str:
    return page([{"type": "patchNotesRichText", "richText": {"body": html}}])


def list_page(*versions: str) -> str:
    items = [
        {
            "title": f"League of Legends Patch {v} Notes",
            "action": {"payload": {"url": f"/en-us/news/game-updates/patch-{v}"}},
            "publishedAt": f"2026-01-{n + 1:02}T19:00:00.000Z",
        }
        for n, v in enumerate(versions)
    ]
    other = {"title": "Dev diary", "action": {"payload": {"url": "/en-us/news/dev/x"}}, "publishedAt": "2026-02-01T19:00:00.000Z"}
    return page([{"type": "articleCardGrid", "items": [other, *items]}])


def test_an_article_becomes_plain_changes() -> None:
    content = patch_notes.parse_patch(article_page())
    assert [(c["name"], c["direction"]) for c in content["champions"]] == [
        ("Nocturne", "buff"), ("Kai'Sa", "nerf"), ("Leona", "adjusted"), ("Vi", "adjusted"),
    ]
    nocturne = content["champions"][0]
    assert nocturne["image"] == ICON.format("Nocturne")
    assert "reason" not in nocturne  # Riot's explanation isn't kept
    base, q = nocturne["groups"]
    assert base["lines"] == [{"label": "Armor", "before": "30", "after": "34", "is_new": False}]
    assert (q["name"], q["image"]) == ("Q - Dusk", None)  # pictures from other sites are dropped
    assert q["lines"][1] == {"label": "Trail", "before": None, "after": "Lasts longer and glows", "is_new": True}
    assert [(i["name"], i["groups"][0]["name"]) for i in content["items"]] == [("Long Sword", None)]
    assert (content["skins"], content["chromas"]) == (["Santa Vi"], ["Santa Vi (Red)"])


def test_positions_list_the_main_one_first() -> None:
    def rune(position: str, main: bool = False, map_id: int = 11) -> dict:
        return {"position": position, "mapId": map_id, "isDefaultPosition": main}

    lanes = patch_notes.parse_lanes(
        json.dumps([{"id": 1, "alias": "Vayne"}, {"id": 2, "alias": "FiddleSticks"}]),
        json.dumps([
            {"championId": 1, "runeRecommendations": [rune("NONE", True, 12), rune("TOP"), rune("BOTTOM", True), rune("TOP")]},
            {"championId": 2, "runeRecommendations": [rune("JUNGLE", True), rune("UTILITY")]},
            {"championId": 99, "runeRecommendations": []},
        ]),
    )
    assert lanes == {"vayne": ["bot", "top"], "fiddlesticks": ["jungle", "support"]}


def test_a_changed_layout_is_an_error_not_an_empty_patch() -> None:
    with pytest.raises(ValueError):
        patch_notes.parse_patch(article_page("<h2>Something else</h2>"))
    with pytest.raises(ValueError):
        patch_notes.parse_patch("<html></html>")


def test_refresh_reads_new_patches_and_the_newest_again(db_session: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    read: list[str] = []
    versions = ["90.1", "90.2"]

    def fetch(url: str) -> str:
        read.append(url.rsplit("/", 1)[-1])
        return list_page(*versions) if url == patch_notes.LIST_URL else article_page()

    monkeypatch.setattr(patch_notes, "fetch", fetch)
    monkeypatch.setattr(patch_notes, "read_lanes", lambda: {"nocturne": ["jungle"]})
    patch_notes.refresh(db_session)
    assert read[1:] == ["patch-90.1", "patch-90.2"]
    read.clear()
    patch_notes.refresh(db_session)
    assert read[1:] == ["patch-90.2"]
    older = db_session.get(m.PatchNote, "90.1")
    assert [c["roles"] for c in older.content["champions"][:2]] == [["jungle"], []]

    # A patch saved by an earlier version of the app is read again
    older.content = {**older.content, "format": 1}
    db_session.commit()
    read.clear()
    patch_notes.refresh(db_session)
    assert read[1:] == ["patch-90.1", "patch-90.2"]


def test_positions_are_read_again_after_a_failure(db_session: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    lanes = {"nocturne": ["jungle"]}
    versions = ["90.1", "90.2"]
    monkeypatch.setattr(patch_notes, "fetch", lambda url: list_page(*versions) if url == patch_notes.LIST_URL else article_page())
    monkeypatch.setattr(patch_notes, "read_lanes", lambda: lanes)

    def roles(version: str) -> list[str]:
        return db_session.get(m.PatchNote, version).content["champions"][0]["roles"]

    patch_notes.refresh(db_session)
    lanes = {}  # the source is down when a new patch comes out
    versions.append("90.3")
    patch_notes.refresh(db_session)
    assert [roles(v) for v in versions] == [["jungle"], ["jungle"], []]
    versions.append("90.4")
    lanes = {"nocturne": ["jungle"]}
    patch_notes.refresh(db_session)
    assert [roles(v) for v in versions] == [["jungle"]] * 4


def test_checks_run_once_a_day(db_session: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    started = []

    class Thread:
        def __init__(self, target, daemon): ...
        def start(self) -> None:
            started.append(1)
            patch_notes._running = False

    db_session.query(m.PatchNote).delete()
    monkeypatch.setattr(get_settings(), "patch_notes_enabled", True)
    monkeypatch.setattr(patch_notes.threading, "Thread", Thread)
    monkeypatch.setattr(patch_notes, "_last_try", None)
    monkeypatch.setattr(patch_notes, "_running", False)
    note = m.PatchNote(
        version="90.1", url="x", published_at=datetime.now(UTC), content={"format": patch_notes.FORMAT}, checked_at=datetime.now(UTC) - timedelta(hours=23)
    )
    db_session.add(note)
    db_session.flush()
    assert patch_notes.check_if_due(db_session) is False
    note.checked_at -= timedelta(hours=2)
    db_session.flush()
    assert patch_notes.check_if_due(db_session) is True
    assert patch_notes.check_if_due(db_session) is False  # just tried, so it waits an hour
    assert len(started) == 1


@pytest.fixture
def patches(client_as, db_session: Session):
    db_session.query(m.PatchNote).delete()
    now = datetime.now(UTC)
    content = patch_notes.parse_patch(article_page())
    for version, days, champions in (("90.1", 14, content["champions"][:2]), ("90.2", 0, content["champions"])):
        db_session.add(
            m.PatchNote(
                version=version, url="https://example.com", published_at=now - timedelta(days=days),
                content={**content, "champions": champions}, checked_at=now,
            )
        )
    db_session.commit()
    return client_as


def test_home_counts_changed_champions(patches) -> None:
    client = patches("coach")
    snapshot = client.get("/stats/home").json()["snapshot"]
    assert snapshot["patch_changes"] == {"value": 4, "previous": 2, "label": "90.2"}
    body = client.get("/patches").json()
    assert body["checking"] is False and [p["version"] for p in body["patches"]] == ["90.2", "90.1"]
    assert client.get("/patches/1.1").status_code == 404


def test_each_line_says_whether_it_helps(patches) -> None:
    champions = patches("player").get("/patches/90.2").json()["champions"]
    effects = {c["name"]: [line["effect"] for g in c["groups"] for line in g["lines"]] for c in champions}
    # A shorter cooldown helps, and a higher mana cost hurts
    assert effects == {"Nocturne": [1, 1, None], "Kai'Sa": [-1], "Leona": [1, -1], "Vi": [None]}


def test_impact_comes_from_the_teams_notes(patches, db_session: Session) -> None:
    source = db_session.get(m.Source, stable_id("source", "debrief_alpha"))
    alpha = db_session.query(m.Opponent).filter_by(team_id=source.team_id, name="Team Alpha").one()
    db_session.query(m.Insight).filter_by(team_id=source.team_id).delete()

    def add(text: str, **values) -> None:
        db_session.add(m.Insight(team_id=source.team_id, source_id=source.id, text=text, **{"status": "approved", **values}))

    bot = stable_id("player", "bot")
    add("Their jungler invades on Nocturne.", opponent_id=alpha.id, player_ids=[stable_id("player", "jungle")])
    add("Bot on Kai'Sa should stay behind support, not level with them.", opponent_id=alpha.id, player_ids=[bot])
    add("The rumble in bot lane, via leona.", player_ids=[bot])  # not champions
    add("Try Vi next week.", visibility="staff_only")
    db_session.commit()

    impact = patches("coach").get("/patches/90.2").json()["impact"]
    assert [(i["champion"], i["opponent"], i["players"]) for i in impact] == [
        ("Kai'Sa", None, ["Player Bot"]), ("Vi", None, []), ("Nocturne", "Team Alpha", []),
    ]
    assert "Team Alpha" in impact[2]["advice"] and impact[2]["notes"][0]["text"].startswith("Their jungler")
    # Players never see staff-only notes, not even through a patch
    seen = patches("player").get("/patches/90.2").json()["impact"]
    assert [i["champion"] for i in seen] == ["Kai'Sa", "Nocturne"]
