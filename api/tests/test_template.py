import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app import models as m
from app.services.storage import LocalStorage
from scripts import build_template as bt
from seed.seed import load_data, team_ids, validate

TEMPLATE_ID = bt.template_team_id()
row_id = team_ids("demo")


def test_template_data_is_valid_and_fictional() -> None:
    data = load_data(bt.DATA_DIR)
    assert validate(data) == []
    assert data.team["is_template"] is True
    assert [p["ign"] for p in data.players] == [
        "Player Top", "Player Jungle", "Player Mid", "Player Bot", "Player Support"
    ]
    assert [o["name"] for o in data.opponents] == ["Team Alpha", "Team Bravo", "Team Charlie"]
    assert sorted(s["kind"] for s in data.sources) == ["audio", "image", "note", "sheet", "vod"]
    assert all(s["object_key"].startswith("template/") for s in data.sources)
    assert len(data.insights) == 15
    assert sum(i.get("visibility") == "staff_only" for i in data.insights) == 2
    assert len(data.action_items) == 9
    assert len(data.vod_drawings) == 1
    scrims = [e for e in data.events["events"] if e["type"] == "scrim" and e["day_offset"] == -1]
    assert [e["opponent"] for e in scrims] == ["alpha"]


def test_template_ids_never_clash_with_the_dev_team() -> None:
    assert team_ids("demo")("player", "jungle") != team_ids("ryze")("player", "jungle")


def build(db_session: Session, tmp_path: Path, now: datetime | None = None, media: dict | None = None):
    db_session.execute(text("UPDATE teams SET is_template = false WHERE is_template"))
    media_dir = tmp_path / "media"
    media_dir.mkdir(exist_ok=True)
    for name, content in (media or {}).items():
        (media_dir / name).write_bytes(content)
    storage = LocalStorage(tmp_path / "storage")
    counts = bt.seed(db_session, now=now, data_dir=bt.DATA_DIR)
    db_session.execute(
        text("UPDATE teams SET created_at = :now WHERE id = :id"),
        {"now": now or datetime.now(UTC), "id": TEMPLATE_ID},
    )
    return counts, bt.attach_media(db_session, storage, media_dir), storage


def test_build_uploads_media_once(db_session: Session, tmp_path: Path) -> None:
    clip = b"fake video bytes"
    counts, report, storage = build(db_session, tmp_path, media={"scrim-team-alpha-g2.mp4": clip})
    assert counts["insights"] == 15 and counts["sources"] == 5
    assert report.uploaded == ["scrim-team-alpha-g2.mp4"]
    assert len(report.missing) == 4
    assert storage.size("template/scrim-team-alpha-g2.mp4") == len(clip)
    vod = db_session.get(m.Source, row_id("source", "vod_alpha"))
    assert vod.size_bytes == len(clip) and vod.storage_backend == "local"
    assert db_session.get(m.Team, TEMPLATE_ID).is_template

    # Running again finds the file already stored and replaces the rows, not duplicating them.
    counts, report, _ = build(db_session, tmp_path, media={"scrim-team-alpha-g2.mp4": clip})
    assert report.uploaded == [] and report.already_stored == ["scrim-team-alpha-g2.mp4"]
    assert counts["insights"] == 15


def test_copies_move_dates_forward_and_share_media(db_session: Session, tmp_path: Path) -> None:
    built = datetime.now(UTC) - timedelta(days=3)
    build(db_session, tmp_path, now=built)
    new_team = uuid.uuid4()
    db_session.add(m.Team(id=new_team, name="Ryze Demo"))
    db_session.flush()
    db_session.execute(text("SELECT clone_template_team(:id)"), {"id": new_team})

    original = db_session.get(m.Event, row_id("event", "scrim_alpha"))
    copy = db_session.scalars(
        select(m.Event).where(m.Event.team_id == new_team, m.Event.type == "scrim")
        .order_by(m.Event.starts_at)
    ).first()
    assert copy.starts_at - original.starts_at == timedelta(days=3)

    sources = db_session.scalars(select(m.Source).where(m.Source.team_id == new_team)).all()
    assert len(sources) == 5
    assert all(s.object_key.startswith("template/") for s in sources)
    copied_events = {e.id for e in db_session.scalars(select(m.Event).where(m.Event.team_id == new_team))}
    assert all(s.event_id in copied_events for s in sources)

    insights = db_session.scalars(select(m.Insight).where(m.Insight.team_id == new_team)).all()
    assert sum(i.visibility == "staff_only" for i in insights) == 2
    items = db_session.scalars(select(m.ActionItem).where(m.ActionItem.team_id == new_team)).all()
    template_items = db_session.scalars(
        select(m.ActionItem).where(m.ActionItem.team_id == TEMPLATE_ID)
    ).all()
    assert sorted(i.due_date for i in items) == sorted(
        i.due_date + timedelta(days=3) for i in template_items
    )
    # The Home columns survive the copy, with ids remapped into the new team
    copied_players = {p.id for p in db_session.scalars(select(m.Player).where(m.Player.team_id == new_team))}
    sync = db_session.scalar(select(m.Event).where(m.Event.team_id == new_team, m.Event.type == "weekly_sync"))
    assert sync.title == "Weekly sync" and sync.meeting_url
    assert len(sync.participant_player_ids) == 5 and set(sync.participant_player_ids) <= copied_players
    assert sorted((i.status, i.source, i.priority, i.kind) for i in items) == sorted(
        (i.status, i.source, i.priority, i.kind) for i in template_items
    )
    copied_sources = {s.id for s in sources}
    assert all(i.event_id is None or i.event_id in copied_events for i in items)
    assert all(i.source_id is None or i.source_id in copied_sources for i in items)
    assert any(i.source_id for i in items) and any(i.event_id for i in items)
    assert db_session.scalar(
        select(m.VodDrawing.id).where(m.VodDrawing.team_id == new_team)
    ) is not None
