import uuid
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from seed.seed import build_rows, load_data, seed, stable_id, validate
from tests.conftest import DEV_TEAM_ID

EXPECTED_COUNTS = {
    "teams": 1,
    "players": 5,
    "opponents": 3,
    "events": 8,
    "sources": 4,
    "insights": 20,
    "action_items": 10,
    "vod_markers": 12,
    "glossary_terms": 30,
}


def test_seed_data_is_valid() -> None:
    assert validate(load_data()) == []


def test_seed_rows_match_the_brief() -> None:
    data = load_data()
    rows = build_rows(data)
    assert all(r.team_id == rows[0].id for r in rows[1:])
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


def test_events_fall_in_the_week_from_yesterday() -> None:
    tz = ZoneInfo(load_data().events["timezone"])
    now = datetime(2027, 1, 5, 9, 0, tzinfo=tz)
    events = [r for r in build_rows(load_data(), now) if isinstance(r, m.Event)]
    start_of_today = now.replace(hour=0, minute=0)
    # Yesterday's scrim is the last session, for Highlights; the rest is this week
    assert all(start_of_today - timedelta(days=1) <= e.starts_at < start_of_today + timedelta(days=7) for e in events)
    assert sum(e.starts_at < start_of_today for e in events) == 1
    assert all(e.ends_at > e.starts_at for e in events)


def test_seed_loads_into_database(db_session: Session) -> None:
    # The brief seeds no transcripts; the pipeline creates them in Step 3.
    expected = {**EXPECTED_COUNTS, "transcripts": 0, "vod_drawings": 0}
    del expected["teams"]  # the seed keeps the team and reloads its data
    assert seed(db_session) == expected

    # Running it again replaces the data instead of duplicating it.
    assert seed(db_session) == expected

    jungle = db_session.scalar(
        select(m.Player).where(m.Player.role == "jungle", m.Player.team_id == DEV_TEAM_ID)
    )
    assert jungle is not None and jungle.ign == "Player Jungle"


def test_seed_keeps_other_teams_and_members(db_session: Session) -> None:
    seed(db_session)
    other = m.Team(id=uuid.uuid4(), name="Judge team")
    db_session.add(other)
    db_session.flush()
    db_session.add_all(
        [
            m.Opponent(id=uuid.uuid4(), team_id=other.id, name="Team Delta"),
            m.TeamMember(
                id=uuid.uuid4(),
                user_id=uuid.uuid4(),
                team_id=other.id,
                role="head_coach",
                display_name="Head coach",
            ),
            m.TeamMember(
                id=uuid.uuid4(),
                user_id=uuid.uuid4(),
                team_id=DEV_TEAM_ID,
                role="player",
                display_name="Jungle player",
                player_id=stable_id("player", "jungle"),
            ),
        ]
    )
    db_session.commit()

    seed(db_session)
    db_session.expire_all()
    opponent = db_session.scalar(select(m.Opponent).where(m.Opponent.team_id == other.id))
    assert opponent is not None and opponent.name == "Team Delta"
    assert db_session.scalar(select(m.TeamMember).where(m.TeamMember.team_id == other.id))
    players = db_session.scalars(
        select(m.TeamMember).where(m.TeamMember.team_id == DEV_TEAM_ID, m.TeamMember.role == "player")
    ).all()
    assert players and all(p.player_id == stable_id("player", "jungle") for p in players)
