"""The champions a draft can use, saved in the repo so drafting works offline."""

import json
from functools import lru_cache
from pathlib import Path

SAVED = Path(__file__).resolve().parent.parent / "data" / "champions.json"


@lru_cache(maxsize=1)
def champion_list() -> dict:
    """{"version": for picture addresses, "champions": [{"id", "name", "roles"}]}, by name."""
    return json.loads(SAVED.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def champion_names() -> dict[str, str]:
    return {champion["id"]: champion["name"] for champion in champion_list()["champions"]}
