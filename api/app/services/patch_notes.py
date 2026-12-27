"""League of Legends patch notes, read from Riot's public news pages.

Riot has no API for them, but each page carries its article as JSON (__NEXT_DATA__), and the
article marks up every champion and item the same way. Pages are read at most once a day, as
plain text only, and what was saved stays when Riot's site is down or its layout changes.
"""

import json
import logging
import re
import threading
from datetime import UTC, datetime, timedelta
from html.parser import HTMLParser
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import PatchNote
from app.pipeline import runner

logger = logging.getLogger(__name__)

LIST_URL = "https://www.leagueoflegends.com/en-us/news/tags/patch-notes/"
# Riot's own game client data, published by CommunityDragon: the positions each champion is played in
CLIENT_DATA = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/"
POSITIONS = {"TOP": "top", "JUNGLE": "jungle", "MIDDLE": "mid", "BOTTOM": "bot", "UTILITY": "support"}
SUMMONERS_RIFT = 11
FORMAT = 2  # raise it when the saved content changes shape: saved patches are then read again
KEEP = 5  # how many patches the page offers
CHECK_EVERY = timedelta(days=1)
RETRY_AFTER = timedelta(hours=1)  # after a failed check
MAX_PAGE_BYTES = 5_000_000
# Pictures are shown from these hosts only; mirrored in web/next.config.ts
IMAGE_HOSTS = {"ddragon.leagueoflegends.com", "cmsassets.rgpub.io"}
# For these numbers, less is better for the champion
LOWER_IS_BETTER = re.compile(r"cooldown|cost|cast time|recharge|delay|wind-?up|lockout", re.I)
ARROW = re.compile(r"\s*(?:⇒|→|⟹|=>)\s*")
NUMBER = re.compile(r"\d+(?:\.\d+)?|\.\d+")


def _clean(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace("\xa0", " ").replace("’", "'")).strip()


def _image(src: str | None) -> str | None:
    """The picture's own address, without the resizing service some pages put in front."""
    url = (src or "").split("image?f=")[-1]
    parts = urlparse(url)
    return url if parts.scheme == "https" and parts.hostname in IMAGE_HOSTS else None


def _line(text: str) -> dict:
    """"Damage: 8 / 16 ⇒ 12 / 21" as a label with its old and new values."""
    is_new = text.startswith("NEW ")
    text = text.removeprefix("NEW ").strip()
    label, colon, rest = text.partition(": ")
    if not colon or len(label) > 80 or ARROW.search(label):
        label, rest = "", text
    before, *after = ARROW.split(rest, maxsplit=1)
    return {
        "label": label or None,
        "before": before if after else None,
        "after": after[0] if after else rest,
        "is_new": is_new,
    }


def effect_of(line: dict) -> int | None:
    """1 when a line helps the champion, -1 when it hurts, None when the numbers don't say."""
    if line["before"] is None:
        return None
    old, new = ([float(n) for n in NUMBER.findall(line[key])] for key in ("before", "after"))
    if not old or len(old) != len(new) or old == new:
        return None
    if all(a <= b for a, b in zip(old, new)):
        effect = 1
    elif all(a >= b for a, b in zip(old, new)):
        effect = -1
    else:
        return None
    return -effect if LOWER_IS_BETTER.search(line["label"] or "") else effect


def direction_of(groups: list[dict]) -> str:
    """buff or nerf when every number that can be compared agrees; otherwise adjusted."""
    effects = {effect for group in groups for line in group["lines"] if (effect := effect_of(line)) is not None}
    return {frozenset({1}): "buff", frozenset({-1}): "nerf"}.get(frozenset(effects), "adjusted")


class _Article(HTMLParser):
    """Reads the Champions, Items and skins sections; everything else is skipped."""

    BLOCKS = {"h2", "h3", "h4", "li", "p"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.found: dict[str, list] = {"champions": [], "items": [], "skins": [], "chromas": []}
        self.section: str | None = None
        self.change: dict | None = None
        self.block: str | None = None
        self.depth = 0  # lists inside a list item stay part of it
        self.text: list[str] = []
        self.picture: str | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "img":
            self.picture = _image(dict(attrs).get("src"))
        elif tag in self.BLOCKS:
            if self.block == "li":
                self.depth += tag == "li"
                self.text.append(" ")
                return
            self.block, self.text = tag, []
            if tag == "h4":
                self.picture = None  # an ability's own picture is inside its heading

    def handle_data(self, data: str) -> None:
        if self.block:
            self.text.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag != self.block:
            return
        if tag == "li" and self.depth:
            self.depth -= 1
            return
        text, self.block = _clean("".join(self.text)), None
        if text:
            self._block(tag, text)

    def _block(self, tag: str, text: str) -> None:
        if tag == "h2":
            name = text.lower()
            self.section = name if name in ("champions", "items") else "skins" if "skins" in name else None
            self.change = None
        elif self.section in ("skins", "chromas"):
            if tag == "h4":
                self.found[self.section].append(text)
            elif tag == "p" and "will be released" in text:
                self.section = "chromas" if "chroma" in text.lower() else "skins"
        elif self.section is None:
            return
        elif tag == "h3":
            self.change = {"name": text, "image": self.picture, "groups": []}
            self.found[self.section].append(self.change)
        elif self.change is None:
            return
        elif tag == "h4":
            self.change["groups"].append({"name": text, "image": self.picture, "lines": []})
        elif tag == "li":
            if not self.change["groups"]:
                self.change["groups"].append({"name": None, "image": None, "lines": []})
            self.change["groups"][-1]["lines"].append(_line(text))


def parse_article(html: str) -> dict:
    article = _Article()
    article.feed(html)
    article.close()
    found = article.found
    for change in found["champions"] + found["items"]:
        change["groups"] = [group for group in change["groups"] if group["lines"]]
        change["direction"] = direction_of(change["groups"])
    return found


def _page(html: str) -> dict:
    match = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html, re.S)
    if match is None:
        raise ValueError("The page has no article data")
    return json.loads(match[1])["props"]["pageProps"]["page"]


def parse_list(html: str) -> list[dict]:
    """The newest patches: version, address and date."""
    patches = {}
    for blade in _page(html)["blades"]:
        for item in blade.get("items") or []:
            version = re.search(r"\bPatch (\d+\.[\w.]+) Notes", item.get("title") or "", re.I)
            url = urljoin(LIST_URL, ((item.get("action") or {}).get("payload") or {}).get("url") or "")
            if version and url.startswith("https://www.leagueoflegends.com/en-us/news/"):
                published = datetime.fromisoformat(item["publishedAt"])
                patches.setdefault(version[1], {"version": version[1], "url": url, "published_at": published})
    return sorted(patches.values(), key=lambda patch: patch["published_at"], reverse=True)[:KEEP]


def parse_patch(html: str) -> dict:
    bodies = [blade["richText"]["body"] for blade in _page(html)["blades"] if blade.get("type") == "patchNotesRichText"]
    content = parse_article("".join(bodies))
    if not content["champions"] and not content["items"]:
        raise ValueError("No champion or item changes found; the page's layout may have changed")
    return content


def parse_lanes(champions: str, recommendations: str) -> dict[str, list[str]]:
    """Each champion's positions by its id in picture names ("Kaisa"), the main one first."""
    names = {champion["id"]: champion["alias"] for champion in json.loads(champions)}
    lanes = {}
    for champion in json.loads(recommendations):
        played = [r for r in champion["runeRecommendations"] if r["mapId"] == SUMMONERS_RIFT and r["position"] in POSITIONS]
        played.sort(key=lambda r: not r["isDefaultPosition"])
        if champion["championId"] in names:
            lanes[names[champion["championId"]].lower()] = list(dict.fromkeys(POSITIONS[r["position"]] for r in played))
    return lanes


def read_lanes() -> dict[str, list[str]]:
    try:
        return parse_lanes(fetch(CLIENT_DATA + "champion-summary.json"), fetch(CLIENT_DATA + "champion-rune-recommendations.json"))
    except Exception:
        logger.exception("Could not read champion positions; the next check tries again")
        return {}


def fetch(url: str) -> str:
    with urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; patch-reader)"}), timeout=20) as response:
        return response.read(MAX_PAGE_BYTES).decode("utf-8")


def refresh(db: Session) -> None:
    """Save patches we don't have, and read the newest one again, since Riot edits it after release."""
    saved = set(db.scalars(select(PatchNote.version).where(PatchNote.content["format"].as_integer() == FORMAT)))
    lanes: dict[str, list[str]] | None = None
    # Oldest first: if a page fails, the newest isn't marked as checked and the next check tries again
    for index, patch in reversed(list(enumerate(parse_list(fetch(LIST_URL))))):
        if index > 0 and patch["version"] in saved:
            continue
        content = parse_patch(fetch(patch["url"]))
        lanes = read_lanes() if lanes is None else lanes
        # Without positions the patch doesn't count as read, so the next check tries again
        content["format"] = FORMAT if lanes else 0
        before = db.get(PatchNote, patch["version"])
        known = {c["name"]: c.get("roles", []) for c in before.content["champions"]} if before else {}
        for champion in content["champions"]:
            picture = (champion["image"] or "").rsplit("/", 1)[-1].removesuffix(".png")
            champion["roles"] = lanes.get(picture.lower(), []) if lanes else known.get(champion["name"], [])
        values = {**patch, "content": content, "checked_at": datetime.now(UTC)}
        db.execute(insert(PatchNote).values(values).on_conflict_do_update(index_elements=["version"], set_=values))
        db.commit()


_lock = threading.Lock()
_running = False
_last_try: datetime | None = None


def _run() -> None:
    global _running
    try:
        with runner.open_session() as db:
            refresh(db)
    except Exception:
        logger.exception("Could not read the patch notes; keeping the saved ones")
    finally:
        _running = False


def check_if_due(db: Session) -> bool:
    """Start a check in the background when the last was over a day ago. True while one is running."""
    global _running, _last_try
    if not get_settings().patch_notes_enabled:
        return False
    now = datetime.now(UTC)
    checked = db.scalar(
        select(func.max(PatchNote.checked_at)).where(PatchNote.content["format"].as_integer() == FORMAT)
    )
    with _lock:
        if _running:
            return True
        if (checked and now - checked < CHECK_EVERY) or (_last_try and now - _last_try < RETRY_AFTER):
            return False
        _running, _last_try = True, now
    threading.Thread(target=_run, daemon=True).start()
    return True


def latest(db: Session, count: int = KEEP) -> list[PatchNote]:
    return list(db.scalars(select(PatchNote).order_by(PatchNote.published_at.desc()).limit(count)))
