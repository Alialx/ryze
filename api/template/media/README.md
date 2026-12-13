# Template media

Put the template team's files here, with exactly these names, then run
`uv run python -m scripts.build_template` from `api/`. They are uploaded to storage
under `template/` once and are never committed.

| File | What it is |
| --- | --- |
| `scrim-team-alpha-g2.mp4` | A 2 to 3 minute VOD clip of the scrim against Team Alpha |
| `debrief-team-alpha.m4a` | A short debrief recording |
| `notebook-team-alpha.jpg` | A photo of the coach's notebook |
| `scrim-stats-team-alpha.xlsx` | Scrim stats spreadsheet |
| `team-alpha-review.md` | A Notion-style review note |

Use fictional team and player names only, and no Riot artwork or GRID data.
The insights in `../data/insights.json` describe these files, so keep them in step.
