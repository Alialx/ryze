"""What the team already knows that helps a draft: counts from saved drafts, notes and the newest patch.

These are records, never predictions. The web app joins them with the draft's own preparation
and turns them into suggestions (web/lib/drafting.ts), so the board answers at once.
"""

import uuid
from collections import Counter

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import Member
from app.models import Draft, Insight, Opponent, PatchNote, Player
from app.permissions import visible_insights
from app.services.champions import champion_names
from app.services.patch_impact import champion_pattern, is_theirs

# Who acts on each of the 20 turns (True: the team picking first) and what they do. Mirrored in web/lib/drafting.ts.
DRAFT_TURNS: tuple[tuple[bool, str], ...] = (
    *((first, "ban") for first in (True, False, True, False, True, False)),
    *((first, "pick") for first in (True, False, False, True, True, False)),
    *((first, "ban") for first in (False, True, False, True)),
    *((first, "pick") for first in (False, True, True, False)),
)


def picked(turns: list[str | None]) -> set[str]:
    """Every champion either team picked."""
    return {champion for (_, kind), champion in zip(DRAFT_TURNS, turns) if kind == "pick" and champion}


def opponent_counts(drafts: list[tuple[bool, list[str | None]]]) -> tuple[Counter, Counter]:
    """In how many drafts the opponent picked and banned each champion, from (we_pick_first, turns) pairs."""
    picks, bans = Counter(), Counter()
    for we_pick_first, turns in drafts:
        for (first, kind), champion in zip(DRAFT_TURNS, turns):
            if champion and first != we_pick_first:
                (picks if kind == "pick" else bans)[champion] += 1
    return picks, bans


def draft_context(db: Session, member: Member, draft: Draft) -> dict:
    """For the draft's opponent and the newest patch: {"drafts": how many were counted, "champions": {id: facts}}."""
    champions: dict[str, dict] = {}

    def facts(champion: str) -> dict:
        return champions.setdefault(champion, {"picked": 0, "banned": 0, "notes": 0, "our_notes": 0, "patch": None})

    count = 0
    if draft.opponent_id:
        saved = db.execute(
            select(Draft.we_pick_first, Draft.turns).where(
                Draft.team_id == member.team_id, Draft.opponent_id == draft.opponent_id, Draft.id != draft.id
            )
        ).all()
        # Only finished drafts, so "3 of 4" means what it says
        finished = [(first, turns) for first, turns in saved if len(turns) == len(DRAFT_TURNS)]
        count = len(finished)
        picks, bans = opponent_counts(finished)
        for champion, times in picks.items():
            facts(champion)["picked"] = times
        for champion, times in bans.items():
            facts(champion)["banned"] = times
        notes = db.scalars(
            visible_insights(select(Insight), member).where(
                Insight.opponent_id == draft.opponent_id, Insight.status == "approved"
            )
        ).all()
        opponent = db.scalar(select(Opponent.name).where(Opponent.id == draft.opponent_id))
        players = list(db.scalars(select(Player.ign).where(Player.team_id == member.team_id)))
        for champion, name in champion_names().items():
            pattern = champion_pattern(name)
            # "Our bot lane wins with Leona against them" is a reason to pick Leona, not to ban her
            theirs = [is_theirs(note, pattern, opponent, players) for note in notes if pattern.search(note.text)]
            if theirs:
                facts(champion).update(notes=sum(theirs), our_notes=len(theirs) - sum(theirs))

    patch = db.scalar(select(PatchNote).order_by(PatchNote.published_at.desc()).limit(1))
    if patch:
        ids = {name: champion for champion, name in champion_names().items()}
        for change in patch.content["champions"]:
            if change["name"] in ids:
                facts(ids[change["name"]])["patch"] = change["direction"]
    return {"drafts": count, "patch": patch.version if patch else None, "champions": champions}


def locked_champions(db: Session, draft: Draft) -> list[str]:
    """Fearless: champions either team picked in this series' earlier games. Bans don't carry over."""
    if not draft.fearless:
        return []
    earlier = db.scalars(
        select(Draft.turns).where(
            Draft.team_id == draft.team_id, Draft.series_id == draft.series_id, Draft.game < draft.game
        )
    )
    return sorted(set().union(*(picked(turns) for turns in earlier)))


def newest_pools(db: Session, team_id: uuid.UUID) -> dict:
    prep = db.scalar(select(Draft.prep).where(Draft.team_id == team_id).order_by(Draft.created_at.desc()).limit(1))
    return (prep or {}).get("pools", {})
