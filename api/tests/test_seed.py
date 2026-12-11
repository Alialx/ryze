from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from seed.seed import build_rows, load_data, seed, validate

EXPECTED_COUNTS = {
    "teams": 1,
    "players": 5,
    "opponents": 3,
    "events": 6,
    "sources": 4,
    "insights": 20,
    "action_items": 8,
    "vod_markers": 12,
    "glossary_terms": 30,
}


def test_seed_data_is_valid() -> None:
    assert validate(load_data()) == []


def test_seed_rows_match_the_brief() -> None:
    data = load_data()
    rows = build_rows(data)
    counts = {
        table: sum(1 for r in rows if r.__tablename__ == table) for table in EXPECTED_COUNTS
    }
    assert counts == EXPECTED_COUNTS

    sources = [r for r in rows if isinstance(r, m.Source)]
    assert sorted(s.kind for s in sources) == ["audio", "note", "sheet", "vod"]
    assert all(s.status == "ready" for s in sources)

    insights = [r for r in rows if isinstance(r, m.Insight)]
    vod_ids = {s.id for s in sources if s.kind == "vod"}
    assert all(i.vod_seconds is not None for i in insights if i.source_id in vod_ids)
    assert {i.topic for i in insights} == set(m.TOPICS)
    covered_players = {pid for i in insights for pid in i.player_ids}
    assert len(covered_players) == 5


def test_events_fall_in_the_next_7_days() -> None:
    tz = ZoneInfo(load_data().events["timezone"])
    now = datetime(2027, 1, 5, 9, 0, tzinfo=tz)
    events = [r for r in build_rows(load_data(), now) if isinstance(r, m.Event)]
    start_of_today = now.replace(hour=0, minute=0)
    assert all(start_of_today <= e.starts_at < start_of_today + timedelta(days=7) for e in events)
    assert all(e.ends_at > e.starts_at for e in events)


def test_seed_loads_into_database(db_session: Session) -> None:
    # The brief seeds no transcripts; the pipeline creates them in Step 3.
    expected = {**EXPECTED_COUNTS, "transcripts": 0}
    assert seed(db_session) == expected

    # Running it again replaces the data instead of duplicating it.
    assert seed(db_session) == expected

    jungle = db_session.scalar(select(m.Player).where(m.Player.role == "jungle"))
    assert jungle is not None and jungle.ign == "Player Jungle"
