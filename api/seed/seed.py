"""Load seed/data/*.json into the database.

Run from the api/ folder:  uv run python -m seed.seed

The seed clears the dev team's data first, so running it twice gives the same data.
Other teams (the template and judges' teams) and access codes are never touched.
scripts/build_template.py loads the template team from template/data the same way.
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

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app import models as m
from app.db import get_session_factory

DATA_DIR = Path(__file__).resolve().parent / "data"
ID_NAMESPACE = uuid.UUID("6f1f6a52-5d1b-4c4b-9a43-7a2d0e3b9c11")

# Children first, so foreign keys never block the delete.
TABLES_IN_DELETE_ORDER = (
    m.VodDrawing,
    m.VodMarker,
    m.ActionItem,
    m.Insight,
    m.Transcript,
    m.Source,
    m.Event,
    m.GlossaryTerm,
    m.Player,
    m.Opponent,
)


DEV_TEAM_KEY = "ryze"


def stable_id(table: str, key: str) -> uuid.UUID:
    return uuid.uuid5(ID_NAMESPACE, f"{table}:{key}")


def team_ids(team_key: str):
    """Ids for one team's rows. The dev team keeps its original ids, so bookmarks still work."""
    prefix = "" if team_key == DEV_TEAM_KEY else f"{team_key}:"
    return lambda table, key: stable_id(table, prefix + key)


def _read(data_dir: Path, name: str, default: Any = None) -> Any:
    path = data_dir / name
    if not path.exists() and default is not None:
        return default
    with open(path, encoding="utf-8") as f:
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
    vod_drawings: list[dict]


def load_data(data_dir: Path = DATA_DIR) -> SeedData:
    """Read a team's JSON files. A team without its own glossary uses the dev team's."""
    return SeedData(
        team=_read(data_dir, "team.json"),
        players=_read(data_dir, "players.json"),
        opponents=_read(data_dir, "opponents.json"),
        events=_read(data_dir, "events.json"),
        sources=_read(data_dir, "sources.json"),
        insights=_read(data_dir, "insights.json"),
        action_items=_read(data_dir, "action_items.json"),
        vod_markers=_read(data_dir, "vod_markers.json"),
        glossary=_read(data_dir, "glossary.json", default=[]) or _read(DATA_DIR, "glossary.json"),
        vod_drawings=_read(data_dir, "vod_drawings.json", default=[]),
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
        for p in e.get("participants", []):
            if p not in players:
                problems.append(f"event {e['key']}: unknown participant {p}")
    for s in data.sources:
        if s["kind"] not in m.SOURCE_KINDS:
            problems.append(f"source {s['key']}: bad kind {s['kind']}")
        if s.get("event") is not None and s["event"] not in {e["key"] for e in data.events["events"]}:
            problems.append(f"source {s['key']}: unknown event {s['event']}")
        if s.get("player") is not None and s["player"] not in players:
            problems.append(f"source {s['key']}: unknown player {s['player']}")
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
        if i.get("visibility", "team") not in m.VISIBILITIES:
            problems.append(f"insight {key}: bad visibility {i['visibility']}")
    events = {e["key"] for e in data.events["events"]}
    for a in data.action_items:
        label = f"action item '{a['text']}'"
        if a.get("insight") is not None and a["insight"] not in insights:
            problems.append(f"{label}: unknown insight {a['insight']}")
        if a.get("player") is not None and a["player"] not in players:
            problems.append(f"{label}: unknown player {a['player']}")
        for field, values in (
            ("status", m.TASK_STATUSES),
            ("source", m.TASK_SOURCES),
            ("priority", m.TASK_PRIORITIES),
            ("kind", m.TASK_KINDS),
        ):
            if field in a and a[field] not in values:
                problems.append(f"{label}: bad {field} {a[field]}")
        for field, known in (("event", events), ("opponent", opponents), ("related_source", sources)):
            if a.get(field) is not None and a[field] not in known:
                problems.append(f"{label}: unknown {field} {a[field]}")
    for v in data.vod_markers:
        if v["source"] not in sources:
            problems.append(f"marker at {v['seconds']}: unknown source {v['source']}")
        if v["kind"] not in m.MARKER_KINDS:
            problems.append(f"marker at {v['seconds']}: bad kind {v['kind']}")
        if v["insight"] is not None and v["insight"] not in insights:
            problems.append(f"marker at {v['seconds']}: unknown insight {v['insight']}")
    for d in data.vod_drawings:
        if d["source"] not in sources or sources[d["source"]]["kind"] != "vod":
            problems.append(f"drawing {d['key']}: not on a VOD source")
    terms = [g["term"] for g in data.glossary]
    if len(terms) != len(set(terms)):
        problems.append("glossary: duplicate terms")
    return problems


def build_rows(data: SeedData, now: datetime | None = None) -> list[Any]:
    """Turn the JSON into model objects, in insert order."""
    tz = ZoneInfo(data.events["timezone"])
    now = now.astimezone(tz) if now else datetime.now(tz)
    today: date = now.date()

    row_id = team_ids(data.team["key"])
    team_id = stable_id("team", data.team["key"])
    player_id = {p["key"]: row_id("player", p["key"]) for p in data.players}
    opponent_id = {o["key"]: row_id("opponent", o["key"]) for o in data.opponents}
    source_id = {s["key"]: row_id("source", s["key"]) for s in data.sources}
    insight_id = {i["key"]: row_id("insight", i["key"]) for i in data.insights}

    rows: list[Any] = [
        m.Team(id=team_id, name=data.team["name"], is_template=data.team.get("is_template", False))
    ]

    rows += [
        m.Player(id=player_id[p["key"]], team_id=team_id, ign=p["ign"], role=p["role"])
        for p in data.players
    ]
    rows += [
        m.Opponent(team_id=team_id, id=opponent_id[o["key"]], name=o["name"], region=o["region"])
        for o in data.opponents
    ]

    for e in data.events["events"]:
        hour, minute = (int(x) for x in e["start"].split(":"))
        starts_at = datetime.combine(today + timedelta(days=e["day_offset"]), time(hour, minute), tz)
        rows.append(
            m.Event(
                team_id=team_id,
                id=row_id("event", e["key"]),
                type=e["type"],
                opponent_id=opponent_id[e["opponent"]] if e["opponent"] else None,
                starts_at=starts_at,
                ends_at=starts_at + timedelta(minutes=e["duration_minutes"]),
                title=e.get("title"),
                meeting_url=e.get("meeting_url"),
                participant_player_ids=[player_id[p] for p in e.get("participants", [])],
            )
        )

    rows += [
        m.Source(
            team_id=team_id,
            id=source_id[s["key"]],
            kind=s["kind"],
            filename=s["filename"],
            object_key=s["object_key"],
            mime=s["mime"],
            size_bytes=s["size_bytes"],
            status="ready",
            stage="ready",
            uploaded_by=s["uploaded_by"],
            player_id=player_id[s["player"]] if s.get("player") else None,
            event_id=row_id("event", s["event"]) if s.get("event") else None,
            duration_seconds=s.get("duration_seconds"),
            **({"created_at": now - timedelta(hours=s["hours_ago"])} if "hours_ago" in s else {}),
        )
        for s in data.sources
    ]

    rows += [
        m.Insight(
            team_id=team_id,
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
            visibility=i.get("visibility", "team"),
        )
        for i in data.insights
    ]

    def ref(ids: dict, key: str | None) -> uuid.UUID | None:
        return ids[key] if key is not None else None

    event_id = {e["key"]: row_id("event", e["key"]) for e in data.events["events"]}
    rows += [
        m.ActionItem(
            team_id=team_id,
            id=row_id("action_item", f"{a.get('insight')}:{n}"),
            insight_id=ref(insight_id, a.get("insight")),
            player_id=ref(player_id, a.get("player")),
            text=a["text"],
            due_date=today + timedelta(days=a["due_in_days"]) if a.get("due_in_days") is not None else None,
            source=a.get("source", "coach"),
            status=a.get("status", "scheduled"),
            priority=a.get("priority", "medium"),
            kind=a.get("kind", "note"),
            event_id=ref(event_id, a.get("event")),
            opponent_id=ref(opponent_id, a.get("opponent")),
            source_id=ref(source_id, a.get("related_source")),
            **({"created_at": now - timedelta(hours=a["hours_ago"])} if "hours_ago" in a else {}),
        )
        for n, a in enumerate(data.action_items)
    ]

    rows += [
        m.VodMarker(
            team_id=team_id,
            id=row_id("vod_marker", f"{v['source']}:{v['seconds']}:{v['kind']}"),
            source_id=source_id[v["source"]],
            seconds=v["seconds"],
            kind=v["kind"],
            label=v["label"],
            insight_id=insight_id[v["insight"]] if v["insight"] else None,
        )
        for v in data.vod_markers
    ]

    rows += [
        m.VodDrawing(
            team_id=team_id,
            id=row_id("vod_drawing", d["key"]),
            source_id=source_id[d["source"]],
            seconds=d["seconds"],
            label=d["label"],
            shapes=d["shapes"],
            created_by=None,  # a Supabase user id; seeded drawings have none
        )
        for d in data.vod_drawings
    ]

    rows += [
        m.GlossaryTerm(
            id=row_id("glossary", g["term"]),
            team_id=team_id,
            term=g["term"],
            aliases=g["aliases"],
        )
        for g in data.glossary
    ]
    return rows


def seed(session: Session, now: datetime | None = None, data_dir: Path = DATA_DIR) -> dict[str, int]:
    """Clear one team's data and load its JSON. The dev team by default. Does not commit."""
    data = load_data(data_dir)
    problems = validate(data)
    if problems:
        raise ValueError("Seed data has problems:\n" + "\n".join(problems))

    team_id = stable_id("team", data.team["key"])
    for model in TABLES_IN_DELETE_ORDER:
        session.execute(delete(model).where(model.team_id == team_id))

    # Add in dependency order and flush between groups so foreign keys resolve.
    # The team itself stays, because memberships and access codes point to it.
    team, *rows = build_rows(data, now)
    session.merge(team)
    session.flush()
    for model in reversed(TABLES_IN_DELETE_ORDER):
        group = [r for r in rows if isinstance(r, model)]
        session.add_all(group)
        session.flush()

    # Deleting the players cleared this on existing player memberships.
    session.execute(
        update(m.Membership)
        .where(m.Membership.team_id == team_id, m.Membership.role == "player")
        .values(player_id=team_ids(data.team["key"])("player", "jungle"))
    )

    return {
        model.__tablename__: session.scalar(
            select(func.count()).select_from(model).where(model.team_id == team_id)
        )
        or 0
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
