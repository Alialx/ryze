"""Save the champion list Drafting uses, so the app works offline. Run it again when a champion is released.

    uv run python -m scripts.update_champions
"""

import json

from app.services.champions import SAVED
from app.services.patch_notes import fetch, read_lanes

DDRAGON = "https://ddragon.leagueoflegends.com"


def main() -> None:
    version = json.loads(fetch(f"{DDRAGON}/api/versions.json"))[0]
    found = json.loads(fetch(f"{DDRAGON}/cdn/{version}/data/en_US/champion.json"))["data"]
    lanes = read_lanes()
    if not lanes:
        raise SystemExit("Could not read champion positions; the saved list is unchanged")
    champions = sorted(
        ({"id": c["id"], "name": c["name"], "roles": lanes.get(c["id"].lower(), [])} for c in found.values()),
        key=lambda c: c["name"],
    )
    rows = ",\n".join("    " + json.dumps(c, ensure_ascii=False) for c in champions)
    SAVED.write_text(
        f'{{\n  "version": {json.dumps(version)},\n  "champions": [\n{rows}\n  ]\n}}\n', encoding="utf-8", newline="\n"
    )
    print(f"Saved {len(champions)} champions for {version}; without positions: "
          f"{[c['name'] for c in champions if not c['roles']]}")


if __name__ == "__main__":
    main()
