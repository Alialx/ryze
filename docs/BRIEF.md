# Ryze: build brief and Claude Code prompts

Dec 11, 2026 · @Alia

## Overview

Ryze is a team knowledge tool for League of Legends coaching staff: drop in any file (VODs, debrief audio, notes, spreadsheets, notebook photos), and AI splits it into tagged insight cards that anyone on the team can search by asking a question.

- **Hackathon:** Cloud9 x JetBrains "Sky's the Limit", **Category 2 (LoL): Macro Scouting and Draft Management System**, entered as a custom coaching innovation that removes spreadsheet chaos.
- **Deadline:** 12 January 2027, 11:00am PST (13 January, 3:00am Malaysia time).
- **Pitch line:** "Drop it in, ask it anything. Stop asking whoever wrote it. Ask Ryze."
- **Positioning:** AI that handles information and communication so coaches can coach. Ryze does not predict match outcomes; last season's winners all did analytics and prediction.

### Problem, confirmed by Cloud9 staff

| Question asked | Staff answer | What Ryze does about it |
| --- | --- | --- |
| Where do VOD review notes go? | It depends on the coach: Notion, spreadsheets with timestamps, handwritten notebooks | Accepts every format in one drop zone, including photos of notebook pages |
| Do online debriefs use an AI notetaker? | Debriefs happen in person; notes are written before or after | Records in the room on a phone or laptop, plus quick voice notes |
| How do insights reach players? | Live review sessions, Discord messages, 1:1s | Player feeds, 1:1 prep views, share-to-Discord |
| How do you find an older note? | "The best bet is to ask whoever wrote it" | Ask Ryze: answers from all staff notes, with citations that jump to the source and VOD timestamp |

## Scope

The demo must show one complete loop: drop a file, watch it become insight cards, ask a question, jump to the cited VOD moment. Everything else is secondary.

### MVP (must work in the demo)

- Universal drop zone on every page, with a processing tray showing each file's stage
- Processing pipeline for: VOD (MP4), audio (MP3/M4A/WAV), PDF, image (PNG/JPG), text/Markdown (Notion export), CSV/XLSX
- Speech-to-text with an esports glossary correction pass
- AI splitting and tagging into insight cards (player, opponent, phase, topic, VOD timestamp)
- Review queue: AI cards shown as suggestions until a coach approves them
- Ask Ryze: question box with cited answers that open the source or seek the VOD
- VOD review screen: player, phase tabs, timeline with markers, events list, notes panel
- Home dashboard, Library, Player and Opponent pages
- Seed data so the demo works offline

### Stretch (only after the MVP loop works)

- Google Calendar sync for "Up next" and auto-linking uploads to events
- Share an insight card to Discord through a webhook
- GRID match data to fill the VOD events list automatically
- Video understanding of gameplay frames (Gemini or similar)
- Insights page: recurring topics, action-item progress per player
- Tauri desktop wrapper, push notifications

### Out of scope

- Match outcome or draft prediction
- Discord voice bot (Cloud9 debriefs are in person)
- Native iOS app and widgets
- User accounts beyond a single seeded team
- Any Riot artwork, champion images or logos: use text names only

## Design system

Ryze uses a light, calm dashboard style taken from the Huddly and Kintsugi references: grey page, white rounded cards, black pill buttons, and one lime accent for anything live or AI-related. The VOD review screen is the one dark screen.

### Typography

| Role | Font | Source | Notes |
| --- | --- | --- | --- |
| Headings, big numbers | Satoshi (fallback: Mona Sans) | Satoshi from Fontshare, self-hosted with `next/font/local`; Mona Sans from Google Fonts | Weights 400 and 500 only; large numbers at 400 |
| Body and UI | Inter | Google Fonts via `next/font/google` | Use tabular numbers (`font-variant-numeric: tabular-nums`) for stats |
| Timestamps, game clock | JetBrains Mono | Google Fonts | Format `G2 · 14:20` |

### Colour tokens (light theme)

| Token | Value | Use |
| --- | --- | --- |
| `--bg` | `#F2F2EF` | Page background |
| `--card` | `#FFFFFF` | Cards |
| `--text` | `#111111` | Primary text |
| `--muted` | `#6B6B6B` | Secondary text |
| `--border` | `rgba(0,0,0,0.06)` | Hairlines |
| `--primary` | `#111111` | Main buttons (pill, white text) |
| `--accent` | `#D4F04A` | Live and AI states, small badges; text on it `#2A3300` |
| `--ai-gradient` | `#E6F0FF` to `#F7F9FF` | Only on AI surfaces: Ask Ryze panel, "Up next" card |
| `--win` / `--loss` | `#22A06B` / `#E5484D` | Wins, losses, stat changes only |

Dark VOD screen: background `#0E0F11`, cards `#17181B`, text `#EDEDED`, same accent.

### Shapes and spacing

- Card radius 24px, inner elements 16px, buttons and badges fully rounded (pill)
- Hairline borders, almost no shadows
- 8px spacing grid; card padding 20 to 24px
- Icons: Lucide (comes with shadcn/ui), 16 to 20px, outline only

### Layout

- Left sidebar (Kintsugi style): Home, Library, VODs, Players, Opponents, Insights, Settings; Players and Opponents expand to show items
- Top bar: ⌘K search, notifications, avatar
- Pill tabs inside pages (Huddly style)
- Ask Ryze bar fixed bottom right: suggested question chips, text box, mic button

### Interaction rules

- AI-written text is grey with a sparkle icon until a coach approves it; approved text turns black
- Every AI answer shows citation chips; a VOD citation opens the VOD and seeks to the timestamp
- Dragging a file anywhere shows a full-page drop overlay
- Processing tray shows each file's stage: Uploading, Transcribing, Reading, Tagging, Ready, or Failed
- Copy: sentence case, short labels, no exclamation marks

## Tech stack and repo structure

A Next.js frontend talks to a Python FastAPI backend that runs the processing pipeline; Postgres with pgvector stores all the data and Cloudflare R2 stores the uploaded media. Every AI service sits behind an interface with a stub version, so the whole app runs with fake data before any real model is connected.

| Layer | Choice |
| --- | --- |
| IDE and agents | IntelliJ IDEA Ultimate with the Air plugin; Claude Code and Junie run inside Air (see Setup) |
| Frontend | Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui + Lucide icons |
| Data fetching | TanStack Query; Server-Sent Events for processing progress |
| Backend | Python 3.11+, FastAPI, SQLAlchemy 2, Alembic, managed with uv |
| Database | Supabase (hosted Postgres 16 + pgvector), session pooler connection; browsed in IntelliJ's Database tool |
| Media | ffmpeg (audio extraction, 720p review copies, thumbnail sprites, splitting) |
| Speech-to-text | `Transcriber` interface: stub, then sherpa-onnx with Parakeet (local, free); Deepgram as optional cloud option |
| LLM (tagging, Ask Ryze) | `LLM` interface: stub, then free OpenRouter models |
| Embeddings | `Embedder` interface: stub, then fastembed (local, 384 dimensions) |
| Images and notebook photos | `OCR` interface: stub, then a vision model through OpenRouter, Tesseract offline |
| File parsing | pypdf (PDF), pandas + openpyxl (CSV/XLSX), Markdown as text (Notion export) |
| File storage | Cloudflare R2 (private bucket, presigned URLs, direct browser multipart uploads); local folder for dev |
| Integrations (stretch) | Google Calendar API; Discord webhook |

### Repo structure

```
ryze/
  CLAUDE.md                 shared rules for Claude Code
  .junie/
    guidelines.md           same rules for Junie
  docs/
    BRIEF.md                this brief, exported as Markdown
  .env.example
  api/                      FastAPI backend
    pyproject.toml
    app/
      main.py
      config.py
      db.py
      models.py
      media_types.py        accepted file extensions and their source kind
      schemas.py
      routers/              uploads, sources, insights, ask, vods, storage, stats, calendar, share
      pipeline/
        runner.py           runs stages, emits progress events
        stages.py           detect, extract, transcribe, correct, split, tag, embed
        glossary.py         esports term correction
      services/
        storage.py          Storage interface + LocalStorage, R2Storage
        transcriber.py      Transcriber interface + StubTranscriber
        llm.py              LLM interface + StubLLM
        embedder.py         Embedder interface + StubEmbedder
        ocr.py              OCR interface + StubOCR
    alembic/
    seed/
      seed.py
      data/                 sample team, notes, events JSON
    tests/
  web/                      Next.js frontend
    app/
      (dashboard)/
        page.tsx            Home
        library/
        vods/[id]/
        players/[id]/
        opponents/[id]/
        insights/
        settings/
      layout.tsx
    components/
      shell/                Sidebar, TopBar, AskBar, DropOverlay, ProcessingTray
      cards/                InsightCard, StatTile, UpNextCard, FolderCard
      vod/                  VodPlayer, PhaseTabs, Timeline, EventsRail, NotesPanel
      ui/                   shadcn components
    lib/
      api.ts                typed API client
      tokens.css            design tokens
    public/fonts/           Satoshi files
```

## Data model

Everything the team drops in is a `source`; the pipeline turns each source into `insights`, which are the unit people search, approve and share. All ids are UUIDs; every table has `created_at`.

| Table | Key fields | Notes |
| --- | --- | --- |
| `teams` | name | One seeded team for the hackathon |
| `players` | team\_id, ign, role (top, jungle, mid, bot, support) | Placeholder names like "Player Top" |
| `opponents` | name, region | Fictional names like "Team Alpha" |
| `events` | type (scrim, match, review, one\_on\_one), opponent\_id, starts\_at, ends\_at, gcal\_event\_id | Calendar entries; uploads link to one |
| `sources` | kind (vod, audio, pdf, image, note, sheet), filename, storage\_backend (local, r2), object\_key, review\_key, thumbs\_key, mime, size\_bytes, duration\_seconds, quick\_hash (unique), upload\_id, status (uploading, queued, processing, ready, failed), stage, error, event\_id, uploaded\_by | One row per dropped file; quick\_hash finds files already uploaded; upload\_id is set only while uploading |
| `transcripts` | source\_id, text, segments (JSON: start, end, text) | Audio and VOD only |
| `insights` | source\_id, text, summary, player\_ids, opponent\_id, phase (draft, early, mid, late), topic, vod\_seconds, author (ai, human), status (suggested, approved), embedding vector(384) | The card people see |
| `action_items` | insight\_id, player\_id, text, due\_date, done | From debriefs |
| `vod_markers` | source\_id, seconds, kind (event, note), label, insight\_id | Dots on the VOD timeline |
| `glossary_terms` | term, aliases (list) | Esports dictionary for transcript correction |

Object keys in storage: `sources/{source_id}/original.{ext}`, `vods/{source_id}/review.mp4`, `vods/{source_id}/thumbs.jpg`.

Topics are a fixed list to start: laning, vision, objectives, teamfight, rotation, draft, communication, mental.

## Pages, components and API

Each page starts with placeholder content from seed data; a placeholder is any box labelled with what will go there, so the layout is final before the logic is.

### Pages

| Route | Page | Main content |
| --- | --- | --- |
| `/` | Home | Greeting; "Up next" card with Prep brief and Drop files buttons; 3 stat tiles (VOD hours processed, insights captured, open action items); today's schedule; highlights from last debrief; action items by player |
| `/library` | Library | Folder cards: Scrims, Matches, Opponents, Players, Draft, Patch notes; right info panel with tags and linked files |
| `/library/[folder]` | Folder | Source list with status, filters by kind, player, opponent, topic |
| `/vods/[id]` | VOD review (dark) | Video player; phase tabs (Draft, Early, Mid, Late); timeline with event and note markers; events list on the right; notes panel with add-note at current time |
| `/players/[id]` | Player | Insights and action items tagged to this player; 1:1 prep view |
| `/opponents/[id]` | Opponent | Everything saved about this opponent; prep brief |
| `/insights` | Insights | Review queue of suggested cards; recurring topics; action-item progress per player |
| `/settings` | Settings | Glossary editor; speech-to-text engine; integrations (Google Calendar, Discord) as placeholders; storage used against 10 GB, with a warning from 80% |

### Shared components

- `Sidebar`, `TopBar` (⌘K search), `AskBar` (chips, input, mic), `AskPanel` (answer plus citation chips)
- `DropOverlay` (full-page drag target), `ProcessingTray` (per-file stage list)
- `InsightCard` (text, tags, source, timestamp, AI or approved state, approve and edit buttons)
- `StatTile`, `UpNextCard`, `ScheduleList`, `ActionItemList`, `FolderCard`, `InfoPanel`
- `VodPlayer`, `PhaseTabs`, `Timeline`, `EventsRail`, `NotesPanel`

### API endpoints

| Method and path | Purpose | Stub behaviour |
| --- | --- | --- |
| `GET /health` | Health check | Returns ok |
| `POST /uploads/init` | `{filename, size_bytes, mime, quick_hash}`: creates a source and returns upload\_id, part size (16 MB) and a PUT URL per part; returns the existing source if quick\_hash matches | Same flow; with local storage, part URLs point at the API |
| `POST /uploads/complete` | `{source_id, parts: [{part_number, etag}]}`: joins the parts, sets status queued, starts the pipeline | Runs stub pipeline |
| `POST /uploads/abort` | `{source_id}`: cancels the upload and marks the source failed | Same |
| `PUT /uploads/{id}/parts/{n}` | Receives one part; local storage only | Writes to STORAGE\_DIR |
| `GET /files/{key}` | Serves a stored file with range support; local storage only | Reads from STORAGE\_DIR |
| `GET /storage/usage` | Total bytes stored, the 10 GB limit and the 80% warning | Size of the local folder |
| `GET /sources` | List sources with filters | From database |
| `GET /sources/{id}` | One source with transcript and insights | From database |
| `GET /sources/{id}/progress` | Server-Sent Events of stage changes | Fake stages, 1 to 2 seconds each |
| `GET /insights` | List insights; filter by player, opponent, topic, status | From database |
| `PATCH /insights/{id}` | Edit text or tags, approve | Updates row |
| `POST /ask` | Question plus scope (all, player, opponent, date range); returns answer and citations | Returns a fixed answer citing 2 seeded insights |
| `GET /vods/{id}/playback` | Presigned URL (1 hour) for the review copy, or the original without one | URL of the local file |
| `GET /vods/{id}/markers` | Event and note markers for the timeline | Seeded markers |
| `POST /vods/{id}/notes` | Add a note at a timestamp | Creates human insight and marker |
| `GET /stats/home` | Home tiles, schedule, highlights, action items | Seeded values |
| `GET /calendar/upcoming` | Next events | Seeded events (Google Calendar later) |
| `POST /share/discord` | Post an insight card to a Discord webhook | Logs the payload |

Citation shape returned by `/ask`: `{ insight_id, source_id, source_kind, label, vod_seconds }`.

## Setup: IDE, Claude Code and Junie

Build Ryze in IntelliJ IDEA Ultimate with the JetBrains Air plugin, running both Claude Code and Junie inside it: Claude Code does the scaffolding, Junie builds the showcase features, and both follow the same brief and rules file.

### One-time setup

1. Install IntelliJ IDEA Ultimate (All Products Pack) and enable its Python plugin.
2. Install the Air plugin from JetBrains Marketplace (it is built into 2026.3 builds). Sign in with your JetBrains AI Ultimate licence.
3. In Air, add Junie (its Lite model is free until the end of 2026) and connect Claude Code through Air Gateway. If your Claude subscription will not connect in Air, run Claude Code in IntelliJ's terminal instead.
4. Optional: install Junie CLI and connect it to the running IDE for terminal work.
5. Create an empty `ryze` folder, open it in IntelliJ, run `git init`, and save this doc exported as Markdown to `docs/BRIEF.md`.
6. After Step 1, add the Postgres database as a data source in IntelliJ's Database tool, so Junie can query real data.
7. Have a screen recorder ready before Step 1 (see the bonus prize checklist below).

### Who does each step

| Steps | Agent | Why |
| --- | --- | --- |
| 1 to 4, 6, 8, 11 | Claude Code | Large changes across many files: scaffolding, shell, wiring, polish |
| 5, 7, 9, 10 | Junie | Self-contained features inside the IDE; these become the bonus-prize examples. Step 9 uses Junie's database access to check pipeline output |

### Shared rules (CLAUDE.md and .junie/guidelines.md)

Both files hold the same text, so the two agents follow the same rules.

```
# Ryze rules
- docs/BRIEF.md is the source of truth for scope, design, stack, data model, pages and API. Read it before every step.
- Work only on the step you are given. Plan first, list files to create or change, wait for approval.
- Every AI service (Transcriber, LLM, Embedder, OCR) has an interface and a Stub, selected by USE_STUBS (default true).
- Keep the app runnable after every step.
- Follow the design system exactly: fonts, colour tokens, radii, sentence-case copy.
- No Riot artwork, champion images or logos. Fictional team and player names only.
- Mac and Windows must both work: cross-platform paths and scripts.
- Do not add features outside the brief. Ask when unclear.
- End each step with: what was built, how to run it, and how to verify it.
```

### Master prompt for Claude Code (paste once, first)

```
You are helping me build Ryze, a hackathon project. Read docs/BRIEF.md fully before doing anything. Create CLAUDE.md and .junie/guidelines.md, both containing exactly the rules in the brief's "Shared rules" block, so Claude Code and Junie follow the same rules. Then wait for Step 1. For each step I give you, follow CLAUDE.md: plan first, wait for approval, build only that step, and end with run and verify instructions.
```

### Starting prompt for Junie (paste at the start of each Junie step)

```
Read .junie/guidelines.md and docs/BRIEF.md. Do Step <N> exactly as written in the brief's "Step-by-step prompts" section, and nothing outside it. Show your plan first and wait for my approval. Use the IDE's Database connection to check that any data you write or read is correct. Finish with how to run and verify the step.
```

### After every step (both agents)

1. Run it and tick the step's done-when list.
2. Commit with a message like `step 7: VOD review screen (Junie)`.
3. For steps 5, 7 and 9, keep a 30 to 60 second screen recording of the agent working.

### Bonus prize checklist (Best AI-Powered Workflow Story)

One of the two formats is required; this list prepares both.

- [ ] Recordings: Air running Claude Code and Junie in parallel; Junie building the VOD timeline; Junie querying the database to check pipeline output; the first real debrief turning into cards
- [ ] Case study published at a public URL (for example your personal site): the problem with Cloud9 staff quotes, which agent did what and why, two or three hard problems and how AI solved them, time saved, lessons
- [ ] 60 to 90 second vertical video: final demo first, then a sped-up montage of the agents building it, ending on the tagline
- [ ] Both URLs ready before 12 January 2027, 11:00am PST

## Step-by-step prompts

Eleven steps take Ryze from an empty folder to a demo-ready skeleton; steps 1 to 8 use stubs only, step 9 swaps in real AI. Each heading names the agent for that step. For Claude Code steps, paste the prompt as written; for Junie steps, paste the Junie starting prompt from Setup with the step number. Check the step's list before committing.

### Step 1: Repo and infrastructure (Claude Code)

```
Step 1. Create the repo structure from the brief (api/, web/, docs/, .env.example). The database is a Supabase project (hosted Postgres 16 + pgvector): Supabase project created, vector extension enabled, DATABASE_URL set in .env. Add .env.example with DATABASE_URL (Supabase session pooler format), USE_STUBS=true, OPENROUTER_API_KEY=, DEEPGRAM_API_KEY=, STORAGE_BACKEND=local, STORAGE_DIR=./storage, R2_ACCOUNT_ID=, R2_ACCESS_KEY_ID=, R2_SECRET_ACCESS_KEY=, R2_BUCKET=, DISCORD_WEBHOOK_URL=, GOOGLE_CLIENT_ID=, GOOGLE_CLIENT_SECRET=. Add a root README with setup for Mac and Windows (uv, Node 20+, ffmpeg) and the Supabase database setup. Add .gitignore for Python, Node, storage/ and .env.
```

- [ ] Supabase project created, vector extension enabled, DATABASE_URL set in .env
- [ ] README setup works on your machine

### Step 2: Backend skeleton, database and seed (Claude Code)

```
Step 2. In api/, set up FastAPI with uv, SQLAlchemy 2 and Alembic. Use the psycopg (v3) driver; Alembic connects through the same Supabase session pooler URL (DATABASE_URL) as the app. Implement config.py (pydantic-settings), db.py, and models.py for every table in the brief's data model, including pgvector embedding vector(384) on insights. Create the first Alembic migration. Add GET /health. Write seed/seed.py that loads seed/data/*.json: one team, 5 players (Player Top, Player Jungle, Player Mid, Player Bot, Player Support), 3 opponents (Team Alpha, Team Bravo, Team Charlie), 6 events over the next 7 days, 4 ready sources (one VOD, one debrief audio, one Notion note, one spreadsheet), 20 insights across players, topics and phases with vod_seconds on the VOD ones, 8 action items, 12 VOD markers, and 30 glossary terms (champion names as text, objectives like drake, grubs, herald, baron, and jargon like bot prio, TP flank). Add pytest with a test for /health and the seed.
```

- [ ] `uv run alembic upgrade head` and `uv run python -m seed.seed` succeed
- [ ] Tables and seed rows visible in DataGrip
- [ ] `uv run pytest` passes

### Step 3: Pipeline with stubs and live progress (Claude Code)

```
Step 3. Build the processing pipeline with stubs. services/: Transcriber, LLM, Embedder, OCR as abstract interfaces plus Stub implementations (stub transcript with timed segments, stub LLM that returns 3 insight cards with tags, stub embeddings of 384 random-but-seeded floats, stub OCR text). pipeline/stages.py: detect_kind (reuse app/media_types.py), prepare_media (below), extract (16 kHz mono audio for vod/audio, pypdf for pdf, pandas for csv/xlsx, raw text for md/txt, OCR for images), transcribe, correct_with_glossary, split_into_insights, tag, embed, save. pipeline/runner.py runs stages in a FastAPI background task, updates sources.status and stage, and publishes progress events. Uploads already exist (/uploads/init, /complete, /abort, see services/storage.py): start the pipeline from POST /uploads/complete. Implement GET /sources, GET /sources/{id}, and GET /sources/{id}/progress as Server-Sent Events. Failures set status=failed with an error message. Add tests for each stage using stubs and LocalStorage.

Media processing (prepare_media), in a temp folder that is always deleted, including on failure:
- Get the original through the Storage interface: download it from R2, or read it directly with LocalStorage.
- Save duration_seconds from ffprobe for VODs and audio.
- VODs: remux to MP4 if needed (-c copy) with -movflags +faststart. The remuxed file stays in the temp folder.
- VODs: make a 720p30 review copy (H.264 CRF 23, -preset veryfast, AAC 128k, +faststart), upload it to vods/{id}/review.mp4 and set review_key. If this encode fails, upload the remuxed MP4 as review.mp4 instead.
- VODs: make a thumbnail sprite, one frame every 30 seconds, upload it to vods/{id}/thumbs.jpg and set thumbs_key.
- VODs and audio: extract 16 kHz mono audio for speech-to-text. It stays in the temp folder only.
```

- [ ] Uploading each file type through `/uploads/init` and `/uploads/complete` ends in status `ready` with insights created
- [ ] A VOD gets a review copy and thumbnail sprite, and no temp files are left behind
- [ ] Progress stream shows each stage in order
- [ ] A corrupt file ends in `failed` with a readable error

### Step 4: Frontend shell and design system (Claude Code)

```
Step 4. In web/, create a Next.js App Router project with TypeScript, Tailwind and shadcn/ui. Add design tokens from the brief to lib/tokens.css and the Tailwind config (colours, radii 24/16/pill). Load Inter and JetBrains Mono with next/font/google and Satoshi with next/font/local from public/fonts (if the files are missing, fall back to Mona Sans from Google Fonts and log a warning). Build the app shell: Sidebar (Home, Library, VODs, Players, Opponents, Insights, Settings; Players and Opponents expand from API data), TopBar with a cmd+K search dialog (placeholder results), and an empty AskBar fixed bottom right. Create every route from the brief's page table with a page title and labelled placeholder boxes matching its main content. Add lib/api.ts as a typed client with TanStack Query and an API base URL from env.
```

- [ ] Every route loads with sidebar, top bar and placeholders
- [ ] Fonts and colours match the brief; no default shadcn blue
- [ ] cmd+K (Ctrl+K on Windows) opens the search dialog

### Step 5: Home dashboard (Junie)

```
Step 5. Implement GET /stats/home and GET /calendar/upcoming in the API from seed data. Build the Home page to match the brief and the Huddly reference: greeting with the coach name and a one-line summary, UpNextCard (AI gradient background, opponent, time, Prep brief and Drop files pill buttons), 3 StatTiles with change badges, ScheduleList for today, Highlights card from the latest debrief, ActionItemList grouped by player with checkboxes that PATCH the item. Loading skeletons and empty states for each card.
```

- [ ] Home shows seeded data and matches the reference layout
- [ ] Ticking an action item persists after reload

### Step 6: Drop zone and processing tray (Claude Code)

```
Step 6. Build DropOverlay: dragging files anywhere in the app shows a full-page overlay; dropping uploads them with the flow below. Also open a file picker from the Drop files button. Build ProcessingTray (bottom left or as a panel): one row per file with name, kind icon, and the current stage from the SSE progress stream (Uploading, Transcribing, Reading, Tagging, Ready, Failed), with the upload percentage while uploading. When a file is ready, show a toast with a link to its new insights and refresh the relevant queries.

Upload flow (lib/uploads.ts), the same for local storage and R2:
- Compute quick_hash in the browser: SHA-256, in lowercase hex, of the file size as a decimal string, then the first 8 MB, then the last 8 MB (the two overlap for small files).
- POST /uploads/init. If it returns duplicate=true, show the existing source and upload nothing.
- PUT each 16 MB part straight to its URL, 4 in parallel, retrying a failed part up to 3 times. Keep each response's ETag header.
- POST /uploads/complete with the part numbers and ETags. If a part fails every retry or the user cancels, POST /uploads/abort.
```

- [ ] Dropping 3 different file types shows 3 rows moving through stages to Ready
- [ ] The tray shows upload percentage, and dropping the same file again reuses the existing source
- [ ] New insights appear in the app without a manual refresh

### Step 7: VOD review screen (Junie)

```
Step 7. Build /vods/[id] as the dark screen from the brief. VodPlayer uses an HTML video element playing the URL from GET /vods/{id}/playback; fetch a new URL if it expires. PhaseTabs (Draft, Early 0-14, Mid 14-25, Late 25+) seek the video. Timeline under the player shows event markers and note markers in two colours from GET /vods/{id}/markers, with a playhead; clicking a marker seeks. EventsRail on the right lists events in order with win or loss colouring. NotesPanel lists insights for this VOD sorted by time; Add note captures the current time and calls POST /vods/{id}/notes. Support ?t=seconds in the URL to start at a timestamp. Show timestamps in JetBrains Mono.
```

- [ ] Clicking a marker, an event or a note seeks the video
- [ ] `/vods/<id>?t=860` opens at 14:20
- [ ] A new note appears as a marker immediately

### Step 8: Library, insights, players, opponents and Ask Ryze (stub) (Claude Code)

```
Step 8. Build Library with FolderCards and an InfoPanel, and folder pages with a filterable source list. Build InsightCard with the AI state (grey text, sparkle icon, Approve and Edit buttons) and approved state; wire PATCH /insights/{id}. Build /insights with the review queue of suggested cards. Build player and opponent pages from GET /insights filters, with a prep view. Implement POST /ask returning the stub answer with citations. Build AskBar (suggested chips: What did we note about Team Alpha?, Show Player Jungle's action items, Summarise last debrief) and AskPanel showing the answer with citation chips; a VOD citation navigates to /vods/[id]?t=seconds, others open the source.
```

- [ ] Approving a card changes its style and removes it from the queue
- [ ] Asking any question shows an answer with working citation chips
- [ ] This completes the demo loop with stubs: drop, cards, ask, jump to timestamp

### Step 9: Real AI services (Junie)

```
Step 9. Add real implementations behind the existing interfaces, selected when USE_STUBS=false: SherpaTranscriber using sherpa-onnx with an English Parakeet model (download script for Mac and Windows into api/models/, chunk long audio with ffmpeg); OpenRouterLLM using a free model from env OPENROUTER_MODEL with JSON-schema prompts for split_into_insights and tag; FastEmbedEmbedder with a 384-dimension model; OpenRouterOCR using a vision model for notebook photos. Implement glossary correction with fuzzy matching of aliases. Replace the /ask stub with retrieval: embed the question, top 8 insights by cosine distance plus keyword match, filtered by scope, then the LLM answers only from those insights and returns citations by insight id. If no insight is relevant, say so instead of guessing. Keep stubs working for tests.
```

- [ ] A real 2-minute recorded debrief becomes correct-looking cards
- [ ] Champion and player names are spelled right after glossary correction
- [ ] Ask Ryze answers cite real insights, and says when it does not know

### Step 10: Integrations, placeholders first (Junie)

```
Step 10. Settings page: Google Calendar connect button (OAuth placeholder flow behind a feature flag), Discord webhook URL field, speech-to-text engine selector (Local Parakeet, Deepgram), glossary editor (list, add, remove). Implement POST /share/discord to post an insight card embed to the webhook when DISCORD_WEBHOOK_URL is set, otherwise log it. Add a Share to Discord button on InsightCard. If time allows, implement real Google Calendar read of upcoming events and link new uploads to the event whose time window contains the upload time.
```

- [ ] Sharing a card posts to a test Discord channel
- [ ] Glossary edits affect the next transcription

### Step 11: Demo polish (Claude Code)

```
Step 11. Prepare the demo. Improve seed data so it tells one story: last night's scrim vs Team Alpha with a VOD, a debrief recording, a coach's notebook photo and a spreadsheet, all producing linked insights. Add empty, loading and error states everywhere they are missing. Check every page at 1280px and 1440px widths. Add a one-command dev start for Mac and Windows (npm script that starts API and web). Update README with screenshots placeholders, architecture summary, and how JetBrains tools and Junie were used.
```

- [ ] A fresh clone runs end to end with one command after setup
- [ ] The 3-minute demo path works without errors three times in a row
