"""Load seed/data/*.json into the database.

Run from the api/ folder:  uv run python -m seed.seed

The seed clears every table first, so running it twice gives the same data.
Ids are derived from each row's key, so they stay the same across reseeds
(useful for bookmarked URLs like /vods/<id>).
"""

import json
import uuid
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app import models as m
from app.db import get_session_factory

DATA_DIR = Path(__file__).resolve().parent / "data"
ID_NAMESPACE = uuid.UUID("6f1f6a52-5d1b-4c4b-9a43-7a2d0e3b9c11")

# Children first, so foreign keys never block the delete.
TABLES_IN_DELETE_ORDER = (
    m.VodMarker,
    m.ActionItem,
    m.Insight,
    m.Transcript,
    m.Source,
    m.Event,
    m.GlossaryTerm,
    m.Player,
    m.Opponent,
    m.Team,
)


def stable_id(table: str, key: str) -> uuid.UUID:
    return uuid.uuid5(ID_NAMESPACE, f"{table}:{key}")


def _read(name: str) -> Any:
    with open(DATA_DIR / name, encoding="utf-8") as f:
        return json.load(f)


@dataclass
class SeedData:
    team: dict
    players: list[dict]
    opponents: list[dict]
    events: dict
    sources: list[dict]
    insights: list[dict]
    action_items: list[dict]
    vod_markers: list[dict]
    glossary: list[dict]


def load_data() -> SeedData:
    return SeedData(
        team=_read("team.json"),
        players=_read("players.json"),
        opponents=_read("opponents.json"),
        events=_read("events.json"),
        sources=_read("sources.json"),
        insights=_read("insights.json"),
        action_items=_read("action_items.json"),
        vod_markers=_read("vod_markers.json"),
        glossary=_read("glossary.json"),
    )


def validate(data: SeedData) -> list[str]:
    """Return a list of problems: broken references or values outside the brief's lists."""
    problems: list[str] = []
    players = {p["key"] for p in data.players}
    opponents = {o["key"] for o in data.opponents}
    sources = {s["key"]: s for s in data.sources}
    insights = {i["key"] for i in data.insights}

    for p in data.players:
        if p["role"] not in m.ROLES:
            problems.append(f"player {p['key']}: bad role {p['role']}")
    for e in data.events["events"]:
        if e["type"] not in m.EVENT_TYPES:
            problems.append(f"event {e['key']}: bad type {e['type']}")
        if e["opponent"] is not None and e["opponent"] not in opponents:
            problems.append(f"event {e['key']}: unknown opponent {e['opponent']}")
    for s in data.sources:
        if s["kind"] not in m.SOURCE_KINDS:
            problems.append(f"source {s['key']}: bad kind {s['kind']}")
    for i in data.insights:
        key = i["key"]
        if i["source"] not in sources:
            problems.append(f"insight {key}: unknown source {i['source']}")
        elif sources[i["source"]]["kind"] == "vod" and i["vod_seconds"] is None:
            problems.append(f"insight {key}: VOD insight without vod_seconds")
        for p in i["players"]:
            if p not in players:
                problems.append(f"insight {key}: unknown player {p}")
        if i["opponent"] is not None and i["opponent"] not in opponents:
            problems.append(f"insight {key}: unknown opponent {i['opponent']}")
        if i["phase"] is not None and i["phase"] not in m.PHASES:
            problems.append(f"insight {key}: bad phase {i['phase']}")
        if i["topic"] not in m.TOPICS:
            problems.append(f"insight {key}: bad topic {i['topic']}")
        if i["author"] not in m.AUTHORS:
            problems.append(f"insight {key}: bad author {i['author']}")
        if i["status"] not in m.INSIGHT_STATUSES:
            problems.append(f"insight {key}: bad status {i['status']}")
    for a in data.action_items:
        if a["insight"] not in insights:
            problems.append(f"action item '{a['text']}': unknown insight {a['insight']}")
        if a["player"] not in players:
            problems.append(f"action item '{a['text']}': unknown player {a['player']}")
    for v in data.vod_markers:
        if v["source"] not in sources:
            problems.append(f"marker at {v['seconds']}: unknown source {v['source']}")
        if v["kind"] not in m.MARKER_KINDS:
            problems.append(f"marker at {v['seconds']}: bad kind {v['kind']}")
        if v["insight"] is not None and v["insight"] not in insights:
            problems.append(f"marker at {v['seconds']}: unknown insight {v['insight']}")
    terms = [g["term"] for g in data.glossary]
    if len(terms) != len(set(terms)):
        problems.append("glossary: duplicate terms")
    return problems


def build_rows(data: SeedData, now: datetime | None = None) -> list[Any]:
    """Turn the JSON into model objects, in insert order."""
    tz = ZoneInfo(data.events["timezone"])
    now = now.astimezone(tz) if now else datetime.now(tz)
    today: date = now.date()

    team_id = stable_id("team", data.team["key"])
    player_id = {p["key"]: stable_id("player", p["key"]) for p in data.players}
    opponent_id = {o["key"]: stable_id("opponent", o["key"]) for o in data.opponents}
    source_id = {s["key"]: stable_id("source", s["key"]) for s in data.sources}
    insight_id = {i["key"]: stable_id("insight", i["key"]) for i in data.insights}

    rows: list[Any] = [m.Team(id=team_id, name=data.team["name"])]

    rows += [
        m.Player(id=player_id[p["key"]], team_id=team_id, ign=p["ign"], role=p["role"])
        for p in data.players
    ]
    rows += [
        m.Opponent(id=opponent_id[o["key"]], name=o["name"], region=o["region"])
        for o in data.opponents
    ]

    for e in data.events["events"]:
        hour, minute = (int(x) for x in e["start"].split(":"))
        starts_at = datetime.combine(today + timedelta(days=e["day_offset"]), time(hour, minute), tz)
        rows.append(
            m.Event(
                id=stable_id("event", e["key"]),
                type=e["type"],
                opponent_id=opponent_id[e["opponent"]] if e["opponent"] else None,
                starts_at=starts_at,
                ends_at=starts_at + timedelta(minutes=e["duration_minutes"]),
            )
        )

    rows += [
        m.Source(
            id=source_id[s["key"]],
            kind=s["kind"],
            filename=s["filename"],
            object_key=s["object_key"],
            mime=s["mime"],
            size_bytes=s["size_bytes"],
            status="ready",
            stage="ready",
            uploaded_by=s["uploaded_by"],
        )
        for s in data.sources
    ]

    rows += [
        m.Insight(
            id=insight_id[i["key"]],
            source_id=source_id[i["source"]],
            text=i["text"],
            summary=i["summary"],
            player_ids=[player_id[p] for p in i["players"]],
            opponent_id=opponent_id[i["opponent"]] if i["opponent"] else None,
            phase=i["phase"],
            topic=i["topic"],
            vod_seconds=i["vod_seconds"],
            author=i["author"],
            status=i["status"],
        )
        for i in data.insights
    ]

    rows += [
        m.ActionItem(
            id=stable_id("action_item", f"{a['insight']}:{n}"),
            insight_id=insight_id[a["insight"]],
            player_id=player_id[a["player"]],
            text=a["text"],
            due_date=today + timedelta(days=a["due_in_days"]),
            done=a["done"],
        )
        for n, a in enumerate(data.action_items)
    ]

    rows += [
        m.VodMarker(
            id=stable_id("vod_marker", f"{v['source']}:{v['seconds']}:{v['kind']}"),
            source_id=source_id[v["source"]],
            seconds=v["seconds"],
            kind=v["kind"],
            label=v["label"],
            insight_id=insight_id[v["insight"]] if v["insight"] else None,
        )
        for v in data.vod_markers
    ]

    rows += [
        m.GlossaryTerm(id=stable_id("glossary", g["term"]), term=g["term"], aliases=g["aliases"])
        for g in data.glossary
    ]
    return rows


def seed(session: Session, now: datetime | None = None) -> dict[str, int]:
    """Clear every table and load the seed data. Does not commit."""
    data = load_data()
    problems = validate(data)
    if problems:
        raise ValueError("Seed data has problems:\n" + "\n".join(problems))

    for model in TABLES_IN_DELETE_ORDER:
        session.execute(delete(model))

    # Add in dependency order and flush between groups so foreign keys resolve.
    rows = build_rows(data, now)
    for model in reversed(TABLES_IN_DELETE_ORDER):
        group = [r for r in rows if isinstance(r, model)]
        session.add_all(group)
        session.flush()

    return {
        model.__tablename__: session.scalar(select(func.count()).select_from(model)) or 0
        for model in reversed(TABLES_IN_DELETE_ORDER)
    }


def main() -> None:
    with get_session_factory()() as session:
        counts = seed(session)
        session.commit()
    print("Seeded:")
    for table, count in counts.items():
        print(f"  {table:<15} {count}")


if __name__ == "__main__":
    main()
