# Ryze: build brief

Dec 11, 2026 · @Alia

## Overview

Ryze is a team knowledge tool for League of Legends coaching staff: drop in any file (VODs, debrief audio, notes, spreadsheets, notebook photos), and AI splits it into tagged insight cards that anyone on the team can search by asking a question.

Visitors land on a public page at `/`. Hackathon judges sign in anonymously and enter an access code. Multiple judges can share one code: each distinct anonymous account creates its own demo team from the template. Tabs and windows that share the same browser session also share the anonymous account, so re-entering the code resumes that account's unfinished setup or opens its existing team.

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
- Public landing page with the AsciiBrain hero animation
- Access codes: anonymous sign-in plus a shared code; each distinct account creates its own pre-seeded team
- Head coach, coach, analyst and player roles, role-specific invite links, and upload limits on the hosted demo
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
- Email or password accounts and email invitations (team invite links and head-coach member management are in scope)
- Riot Games branding (the Riot logo, fist mark or wordmark). Game icons, such as lane positions, are fine

## Design system

Ryze uses a light, calm dashboard style taken from the Huddly and Kintsugi references: a near-white page, white rounded cards, black text and black pill buttons. Purple is the accent, lavender tints take the place of neutral greys, and pale blues mark schedules and statuses. Fills are solid throughout the UI; the supplied avatar illustrations are the exception and retain their gradients. The VOD review screen is the one dark screen; the Up next card on Home is the one dark card.

### Typography

| Role | Font | Source | Notes |
| --- | --- | --- | --- |
| Headings, big numbers | Satoshi (fallback: Mona Sans) | Satoshi from Fontshare, self-hosted with `next/font/local`; Mona Sans from Google Fonts | Weights 400 and 500 only; large numbers at 400 |
| Body and UI | Inter | Google Fonts via `next/font/google` | Use tabular numbers (`font-variant-numeric: tabular-nums`) for stats |
| Timestamps, game clock | JetBrains Mono | Google Fonts | Format `G2 · 14:20` |

### Colour tokens (light theme)

| Token | Value | Use |
| --- | --- | --- |
| `--bg` | `#F8F9FD` | Page background; also the fill of Low priority pills |
| `--card` | `#FFFFFF` | Cards |
| `--text` | `#111111` | Primary text |
| `--muted` | `#66627C` | Secondary text and disabled labels; a purple-tinted grey |
| `--border` | `#918DAF` | Edges of inputs and outline buttons, where the edge shows the control; the dark VOD screen uses `#686B77` |
| `--separator` | `#E6E4F3` | Card edges, bar edges and list dividers; never the only sign of a control. The dark VOD screen uses `#2A2C32` |
| `--primary` | `#111111` | Main buttons and avatar; white text. On the dark VOD screen: `#EDEDED` with `#0E0F11` text |
| `--purple` | `#5A55ED` | Small accents: links, focus indicators, selected icons, status dots |
| `--purple-strong` | `#3E3085` | Hover and pressed state of main buttons; text on badges |
| `--purple-soft` | `#9AA0F8` | Non-text accents, including on the dark VOD screen; not normal text |
| `--purple-tint` | `#ECEBFD` | Selected navigation, hovers, disabled buttons, chips, badges and AI suggestions |
| `--surface-subtle` | `#F5F4FE` | Quiet fills: secondary buttons, skeletons, progress tracks |
| `--brain-light` | `#DADFFC` | Lightest purple in the landing page brain, the bubble bar hover, the Ask Ryze card on Home, Suggested pills, change badges and date chips |
| `--blue` | `#77ACF8` | Review events, call and meeting task tiles, the Insights stat border; non-text only |
| `--blue-soft` | `#9BCAF8` | Weekly sync events, In progress pills |
| `--blue-tint` | `#C3DDF8` | Scheduled and Medium pills, the Recap tile |
| `--success-tint` / `--success-text` | `#DCFAE6` / `#067647` | Completed pills only |
| `--danger-tint` / `--danger-text` | `#FEE4E2` / `#B42318` | Overdue and High pills, and negative change badges only |
| `--low-text` | `#6B6B6B` | Text of Low priority pills |
| `--white` | `#FFFFFF` | Text and icons on `--purple` and `--purple-strong` only |
| `--win` / `--loss` | `#22A06B` / `#E5484D` | Wins, losses, stat changes only |

Solid fills only in tokens, components and pages (a test scans the web app for them), except the supplied avatar illustrations. Cards are white, except the Up next card on Home (solid `--purple-strong`) and the Ask Ryze card (solid `--brain-light`). White text and icons are used only on black, `--purple` or `--purple-strong`; on any lighter purple or blue, text and icons are `--purple-strong` (or `--purple` for icons on `--brain-light`). Green and red appear only for completed and overdue, positive and negative changes, and high priority. `--purple-strong` on `--purple-soft` is 4.45:1, below the 4.5:1 WCAG AA threshold for normal text; keep purple-soft for non-text accents and icon tiles. Disabled buttons use a solid tint with `--muted` text, not reduced opacity, so they stay legible. Every text pairing meets WCAG AA and every icon 3:1; `web/tests/design-tokens.test.mjs` checks the pairings below.

Colour on Home, element by element:

| Element | Colours |
| --- | --- |
| Greeting subtitle | `--purple` text on the page |
| Up next card | `--purple-strong` fill, white text; ASCII wave in `--purple-soft`, `--blue-tint` and `--brain-light`; Meeting brief button: `--purple-strong` fill, white border and text; Join now or Record now: white with `--purple-strong` text |
| Get started tiles | Upload media `--purple` with a white icon; Add action item `--purple-strong` with a white icon; Recap `--blue-tint` with a `--purple-strong` icon; Whiteboard `--brain-light` with a `--purple` icon |
| Snapshot tiles | White, with a 4px solid top border: VOD hours `--purple`, insights `--blue`, patch changes `--purple-soft`; change badge `--brain-light` with `--purple-strong` text, or danger tint with danger text when negative |
| Task type tiles | Message `--purple`, call and meeting `--blue`, review `--purple-strong`, note `--purple-soft`; white icons on the two dark purples, `--purple-strong` icons on the others |
| Status pills | Suggested `--brain-light`, Scheduled `--blue-tint`, In progress `--blue-soft`, all with `--purple-strong` text; Completed success tint; Overdue danger tint |
| Priority pills | High danger tint; Medium `--blue-tint` with `--purple-strong` text; Low `--bg` with `--low-text` and a hairline `--separator` border |
| Highlights | Date chip `--brain-light` with `--purple-strong` text; `--purple` check-circle icons |
| Ask Ryze card | `--brain-light` fill; question chips white with `--purple-strong` text; the pill white with a `--purple-soft` border |

Event types, as a 3px solid left bar in the schedule. The type is always written next to the time, so colour is never the only cue:

| Type | Bar |
| --- | --- |
| Scrim | `--purple` (#5A55ED) |
| Match | `--purple-strong` (#3E3085) |
| Review | `--blue` (#77ACF8) |
| 1:1 | `--purple-soft` (#9AA0F8) |
| Weekly sync | `--blue-soft` (#9BCAF8) |

Dark VOD screen: background `#0E0F11`, cards `#17181B`, text `#EDEDED`; preserve the dark surfaces and use `--purple-soft` for visible accents. GRID timeline markers are pale lavender (`--purple-tint`) and note markers are purple (`--purple`). Keep green and red exclusively for win/loss information.

### Shapes and spacing

- Card radius 24px, inner elements 16px, buttons and badges fully rounded (pill)
- Cards have a light `--separator` edge and a very faint shadow (`--card-shadow`); no other shadows
- Bars that content scrolls under are translucent with a blur (`frosted`)
- 8px spacing grid; card padding 20 to 24px
- Icons: Lucide (comes with shadcn/ui), 16 to 20px, outline only

### Layout

- Bubble bar (`BubbleBar`): a floating vertical pill on the left, vertically centred, 16px from the edge; white, hairline border, soft shadow, fully rounded. Icon-only 40px round buttons: Home, Library, VODs, Players, Opponents, Insights, then after a gap Settings and Sign out. Active is a `--purple` circle with a white icon; hover is `--brain-light` with a `--purple-strong` icon. Every button has a tooltip, an aria-label and a focus ring
- Players and Opponents open a popover beside the bar listing them (with lane icons for players), with View all, which opens the matching Library folder. The player role does not see Settings or Insights
- Below 768px the bubble bar is a floating horizontal pill at the bottom of the screen, centred, 16px up; its tooltips and popovers open upwards. Pages leave room at the bottom so nothing sits under it
- Header, inside the page on the same background with no border: the horizontal logo (28px) linking to `/app`, the Ask Ryze pill in the centre (up to 560px), then notifications and the avatar menu (picture, display name, server-assigned role, team and sign out; no role switch). Below 768px the logo and icons share the first row and the pill takes a full-width row under them. On Home the header is only the logo and the actions: its Ask Ryze pill sits in the right column
- Ask Ryze pill (`AskPill`) is the single entry point for asking and searching: sparkle, "Ask Ryze or search notes, files and players", a Ctrl K or ⌘K hint (which focuses it) and a mic button. Empty and focused, it suggests questions; while typing, its first row asks Ryze and a Results section lists matching players, opponents, files and insights. Answers open in `AskPanel`, a slide-over from the right
- Ask Ryze pill details: the dropdown is a white card under the pill. Empty: "Try asking" with three suggested question chips. Typing: "Ask Ryze: <question>" first and selected, then Results (up to 5 each of players, opponents, files and insights, labelled by type); arrow keys move, Enter chooses, Escape clears then closes. The mic is disabled until voice input exists
- AskPanel slides in from the right (full height, up to 448px wide): the question as the title, a loading skeleton, the answer in muted text, and Sources chips (VOD chips show the timestamp and open the VOD there)
- Content sits beside the bubble bar (96px left padding from 768px up), up to 1440px wide and centred. Each page starts with its own heading block; Home greets by time of day ("Good morning", "Good afternoon" or "Good evening", then "Coach" or the player's name), with a `--purple` subtitle of real counts: "{n} due today · {n} open action items · {n} to review", leaving out any part that is 0
- Home layout: two columns from 1024px up, the main column about 2/3 and the right column about 1/3, with 24px gaps everywhere; below 1024px the right column stacks under the main one. The main column's top lines up with the right column's Highlights heading. Cards are compact, with no large empty boxes
- Home main column, top to bottom: greeting; Up next card; Get started (4 equal action cards); Dashboard snapshot (3 stat tiles) for coaches or For you for players; the tasks table
- Home right column, top to bottom: Highlights; Schedule; the Ask Ryze card, sticky at the bottom of the column from 1024px up so it is always in reach while scrolling
- Processing tray: a floating card at the bottom right on desktop, and above the bubble bar on phones; collapsible, one row per file
- Player roles are shown with lane position icons (`RoleIcon`), PNGs in `web/public/brand/lane-positions/`. Game icons like these are allowed; Riot Games branding is not
- Settings uses grouped lists with inset dividers (iOS Settings style)
- Segmented control with a sliding thumb for switching views inside a page, such as VOD phases
- Empty areas show a quiet lavender panel that says what will appear there, not a dashed box. On Home, an empty state is one short line plus one action, such as "No tasks yet. Add an action item"
- The landing page and access code screen have no bubble bar or header

### Landing page

- Hero: the horizontal logo with a light sweep, the headline "One mastermind for your whole team.", Try it now (to `/access`) and How it works; the AsciiBrain is on the right, or below the text on mobile
- AsciiBrain: a 64 x 40 hand-set mask with shades 0 to 5, drawn on a canvas in JetBrains Mono. Characters scatter, assemble in about 2 seconds, then shimmer with a wave sweeping across. Capped at about 30fps, paused when off-screen or hidden, and still with reduced motion
- Sections: how it works in three steps, demo video (`web/public/landing/demo.mp4`, or a placeholder), coaches and players, footer with the Riot Games disclaimer
- Sections share one width and vertical rhythm (`landing-section`: 56px, 80px or 112px top and bottom) and rise into place once, staggered, as they scroll into view
- A slim frosted bar with the logo and Try it now slides in after the hero
- No Cloud9, JetBrains or Riot logos

### Access code screen

- One real text field drawn as a box per character, so pasting and screen readers work; dashes are added automatically and a complete code submits itself
- A rejected code shakes once and explains why; an accepted code opens Create team for a new account
- Create team, profile and invite setup lead to the pre-seeded dashboard; leaving the invite step completes the code use
- A returning account resumes unfinished setup or opens its existing team; a member of another team must use an invite from that team's head coach
- `/join/:token` previews the team and fixed role, then collects a profile; players also choose an available roster entry

### Motion

- Movement eases with `--glide`, the iOS sheet curve; small confirmations use `--spring`, which overshoots slightly
- Buttons shrink slightly while pressed
- With reduced motion, nothing moves and all content shows straight away

### Interaction rules

- AI-written text is muted (`--muted`) with a sparkle icon until a coach approves it; approved text turns black
- Every AI answer shows citation chips; a VOD citation opens the VOD and seeks to the timestamp
- Dragging a file anywhere shows a full-page drop overlay
- Processing tray shows each file's stage: Uploading, Transcribing, Reading, Tagging, Ready, Stored (kept without processing), or Failed
- Copy: sentence case, short labels, no exclamation marks

## Tech stack and repo structure

A Next.js frontend talks to a Python FastAPI backend that runs the processing pipeline; Postgres with pgvector stores all the data and Cloudflare R2 stores the uploaded media. Every AI service sits behind an interface with a stub version, so the whole app runs with fake data before any real model is connected.

| Layer | Choice |
| --- | --- |
| IDE and agents | IntelliJ IDEA Ultimate with the Air plugin; Claude Code and Junie run inside Air (see Setup) |
| Frontend | Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui + Lucide icons |
| Data fetching | TanStack Query; Server-Sent Events for processing progress |
| Sign-in | Supabase Auth (anonymous sign-ins); access codes are redeemed by a Postgres function; FastAPI verifies the Supabase token |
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
      auth.py               checks the token, team and role on every request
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
      page.tsx              Landing page
      access/               Access code screen
      app/                  the signed-in app, served under /app
        page.tsx            Home
        library/
        vods/[id]/
        players/[id]/
        opponents/[id]/
        insights/
        settings/
      layout.tsx
    components/
      landing/              Hero, AsciiBrain, HowItWorks, DemoSection, RolesSection
      access/               AccessForm
      shell/                RequireSession, BubbleBar, TopBar, AskPill, AskPanel, AvatarMenu, Tour, DropOverlay, ProcessingTray
      cards/                InsightCard, StatTile, UpNextCard, FolderCard
      vod/                  VodPlayer, PhaseTabs, Timeline, EventsRail, NotesPanel
      ui/                   shadcn components
    lib/
      api.ts                typed API client
      supabase.ts           Supabase client, for sign-in and access codes only
      session.ts            access token, member role from `/me`, redeeming a code
      tokens.css            design tokens
    public/fonts/           Satoshi files
```

## Data model

Everything the team drops in is a `source`; the pipeline turns each source into `insights`, which are the unit people search, approve and share. All ids are UUIDs; every table has `created_at`. Every table that holds team data has a `team_id`, and every query filters by it.

| Table | Key fields | Notes |
| --- | --- | --- |
| `teams` | name, is\_template, logo\_url | One seeded dev team, at most one template team; each user creates one team from a code |
| `players` | team\_id, ign, role (top, jungle, mid, bot, support) | Placeholder names like "Player Top" |
| `opponents` | team\_id, name, region | Fictional names like "Team Alpha" |
| `events` | team\_id, type (scrim, match, review, one\_on\_one, weekly\_sync), title, opponent\_id, starts\_at, ends\_at, meeting\_url, participant\_player\_ids, gcal\_event\_id | Calendar entries; uploads link to one. Without a title, the type and opponent make one ("Scrim vs Team Alpha") |
| `sources` | team\_id, kind (vod, audio, pdf, image, note, sheet), filename, storage\_backend (local, r2), object\_key, review\_key, thumbs\_key, mime, size\_bytes, duration\_seconds, quick\_hash (unique per team), upload\_id, status (uploading, queued, processing, ready, stored, failed), stage, error, event\_id, uploaded\_by, uploaded\_by\_user\_id, player\_id | One row per dropped file; stable uploader ID controls analyst access; player\_id is the player it is about; quick\_hash finds files already uploaded |
| `transcripts` | team\_id, source\_id, text, segments (JSON: start, end, text) | Audio and VOD only |
| `insights` | team\_id, source\_id, text, summary, player\_ids, opponent\_id, phase (draft, early, mid, late), topic, vod\_seconds, author (ai, human), status (suggested, approved), visibility (team, staff\_only), embedding vector(384) | The card people see |
| `action_items` | team\_id, insight\_id (empty for tasks added by hand), player\_id, text, due\_date, source (coach, ai), status (suggested, scheduled, in\_progress, completed, dismissed), priority (high, medium, low), kind (message, call, meeting, review, note), event\_id, opponent\_id, source\_id, created\_by | The Home tasks table: action items from debriefs, tasks coaches add, and AI-suggested to-dos (status suggested until a coach approves or dismisses them). Overdue is not stored: due before today and not completed |
| `vod_markers` | team\_id, source\_id, seconds, kind (event, note), label, insight\_id | Dots on the VOD timeline |
| `vod_drawings` | team\_id, source\_id, seconds, label, shapes (JSON), created\_by | Saved drawings on a VOD frame |
| `glossary_terms` | team\_id, term (unique per team), aliases (list) | Esports dictionary for transcript correction |
| `access_codes` | code\_hash, label, uses, nullable max\_uses, expires\_at, revoked | Only a bcrypt hash is stored; one code can create separate teams for multiple accounts; null max\_uses means unlimited |
| `access_code_claims` | code\_id, unique user\_id, claimed\_at, unique nullable team\_id, redeemed\_at | One claim and at most one team per user; a completed setup counts as a use |
| `redeem_attempts` | user\_id, success | Limits wrong codes to 5 per user in 10 minutes |
| `team_members` | user\_id (unique), team\_id, role (head\_coach, coach, analyst, player), display\_name, avatar\_url, player\_id, tour\_done | One team and one server-assigned role per user |
| `team_invites` | team\_id, role, token\_hash, token\_ciphertext, expires\_at, revoked\_at, created\_by | One active link per invited role; expires after 14 days |

Access codes live in the database, not in FastAPI:

- `create_access_codes(count, prefix, last_day, teams_per_code default null)`: run in the Supabase SQL Editor; returns the codes once. Each code can be shared; the optional limit counts completed team setups, not team members.
- `redeem_access_code(code)`: called after anonymous sign-in. It creates or refreshes one claim per user, returns `create`, `setup`, or `member`, and never creates a team itself. A returning account resumes its unfinished setup or opens its team; another account using the same code creates a separate team.
- `clone_template_team(new_team_id)`: copies rows with new ids. Copied sources keep the same object keys, so media is never duplicated.

`POST /teams` copies the template for the user's active claim and creates its `head_coach` membership. `POST /teams/{id}/finish` increments code usage once when onboarding ends. RLS is on for every table with no policies, so the browser reads and writes data only through FastAPI.

Object keys in storage: `sources/{source_id}/original.{ext}`, `vods/{source_id}/review.mp4`, `vods/{source_id}/thumbs.jpg`.

Topics are a fixed list to start: laning, vision, objectives, teamfight, rotation, draft, communication, mental.

## Pages, components and API

Each page starts with placeholder content from seed data; a placeholder is any box labelled with what will go there, so the layout is final before the logic is.

### Pages

| Route | Page | Main content |
| --- | --- | --- |
| `/` | Landing | Hero with the AsciiBrain, how it works, demo video, coaches and players, footer |
| `/access` | Access and onboarding | Anonymous sign-in, code, Create team, profile and invite links; each distinct account using a shared code gets its own pre-seeded team |
| `/join/:token` | Join team | Previews the fixed role, collects a profile and, for players, an available roster entry |
| `/app` | Home | Two columns. Main: greeting with a summary of real counts; Up next hero card (next event of any type, participants, Meeting brief, and Join now or Record now); Get started (Upload media, Add action item, Recap, Whiteboard; for players: Voice note, My action items, Recap, Watch VODs); Dashboard snapshot (VOD hours processed, insights captured this week, patch changes) or For you for players; tasks table (action items plus AI-suggested to-dos, with filters, views and search). Right: Highlights from the last debrief; this week's schedule; Ask Ryze card |
| `/app/library` | Library | Folder cards: Scrims, Matches, Opponents, Players, Draft, Patch notes; right info panel with tags and linked files |
| `/app/library/[folder]` | Folder | Source list with status, filters by kind, player, opponent, topic |
| `/app/vods/[id]` | VOD review (dark) | Video player; phase tabs (Draft, Early, Mid, Late); timeline with event and note markers; events list on the right; notes panel with add-note at current time |
| `/app/players/[id]` | Player | Insights and action items tagged to this player; 1:1 prep view |
| `/app/opponents/[id]` | Opponent | Everything saved about this opponent; prep brief |
| `/app/insights` | Insights | Review queue of suggested cards; recurring topics; action-item progress per player |
| `/app/settings` | Settings | Glossary editor; speech-to-text engine; integrations (Google Calendar, Discord) as placeholders; storage usage; head-coach-only Members section with member management and invite links |

### Shared components

- `BubbleBar` (floating navigation), `TopBar` (the header inside the page), `AskPill` (ask or search, chips, results, mic), `AskPanel` (slide-over with the answer and citation chips), `AvatarMenu`, `Tour`
- `DropOverlay` (full-page drag target), `ProcessingTray` (per-file stage list)
- `InsightCard` (text, tags, source, timestamp, AI or approved state, approve and edit buttons)
- `StatTile`, `UpNextCard`, `ScheduleList`, `ActionItemList`, `FolderCard`, `InfoPanel`
- `VodPlayer`, `PhaseTabs`, `Timeline`, `EventsRail`, `NotesPanel`

### API endpoints

Every protected endpoint needs a Supabase access token (`Authorization: Bearer`) and returns only the caller's team data. The API reads the role from `team_members`; `X-Ryze-Role` is not used. Another team's ids return 404. Public invite preview is token-gated; local-storage routes use a signed, expiring URL because video tags and direct uploads cannot send headers. Redeeming a code is a Supabase function, not an endpoint.

| Method and path | Purpose | Stub behaviour |
| --- | --- | --- |
| `GET /health` | Health check | Returns ok |
| `POST /uploads/init` | `{filename, size_bytes, mime, quick_hash}`: creates a source and returns upload\_id, part size (16 MB) and a PUT URL per part; returns the existing source if quick\_hash matches | Same flow; with local storage, part URLs point at the API |
| `POST /uploads/complete` | `{source_id, parts: [{part_number, etag}], process}`: joins parts. With `process` true (the default) it queues processing; only head coaches and coaches may send false to store without processing | Runs stub pipeline |
| `POST /uploads/abort` | `{source_id}`: cancels the upload and marks the source failed | Same |
| `PUT /uploads/{id}/parts/{n}` | Receives one part; local storage only | Writes to STORAGE\_DIR |
| `GET /me` | User id, team, one role, display name, avatar, optional player and tour state | From database |
| `PATCH /me/profile` | Display name and uploaded picture or placeholder path | Saves to existing Storage |
| `POST /me/tour` | Remembers the tour was seen | Updates row |
| `POST /teams` | Creates a template copy from the signed-in user's active access-code claim; makes the caller head coach | From database and template |
| `POST /teams/{id}/finish` | Counts the code use once when the head coach leaves onboarding | Updates row |
| `GET /teams/{id}/members` | Lists team members and their server-assigned roles | From database |
| `PATCH /teams/{id}/members/{user_id}` | Head coach changes a member's role; last head coach cannot be demoted | Updates row |
| `DELETE /teams/{id}/members/{user_id}` | Head coach removes a member; last head coach cannot be removed | Deletes row |
| `GET /teams/{id}/invites` | Gets or creates Coach, Analyst and Player links; head coach only | From database |
| `POST /teams/{id}/invites/{role}/reset` | Revokes and replaces one role link; head coach only | From database |
| `GET /invites/{token}` | Public token-gated team and role preview | From database |
| `POST /invites/{token}/redeem` | Joins with the invite's role and saves a profile; player links require a free roster entry | From database |
| `GET /files/{key}` | Serves a stored file with range support; local storage only | Reads from STORAGE\_DIR |
| `GET /storage/usage` | Total bytes stored, the 10 GB limit and the 80% warning | Size of the local folder |
| `GET /sources` | List sources, newest first; filter by kind, status, player. Players get only files tagged to them | From database |
| `GET /sources/{id}` | One source with transcript and the insights the caller may see | From database |
| `GET /sources/{id}/progress` | Server-Sent Events: `{status, stage, error}` now and at each change, ending at ready, stored or failed. Read with fetch, since EventSource cannot send the sign-in headers | Stub stages take about `STUB_STAGE_SECONDS` (1.5) each |
| `POST /sources/{id}/process` | Coach only: process a stored file, or try a failed one again | Runs stub pipeline |
| `GET /insights` | List insights; filter by player, opponent, topic, status | From database |
| `PATCH /insights/{id}` | Edit text or tags, approve | Updates row |
| `GET /search?q=` | Keyword search for the Ask Ryze pill: players, opponents, files and insights the caller may see, up to 5 each | From database |
| `POST /ask` | Question plus scope (all, player, opponent, date range); returns answer and citations | Returns a fixed answer citing 2 insights the caller may see (built early, with the layout revamp) |
| `GET /vods/{id}/playback` | Presigned URL (1 hour) for the review copy, or the original without one | URL of the local file |
| `GET /vods/{id}/markers` | Event and note markers for the timeline | Seeded markers |
| `POST /vods/{id}/notes` | Add a note at a timestamp | Creates human insight and marker |
| `GET /stats/home?today=` | Greeting counts (due today, open action items, to review), the snapshot with last week's numbers (coaches), For you (players), Highlights from the latest debrief, and the latest VOD | From database; patch changes are seeded in `app/patch.py` (TODO: real calculation) |
| `GET /calendar/upcoming?start=&days=7` | Up next (an event in progress counts), the events from start for the given days with opponent and participants, and whether a calendar is connected | Seeded events (Google Calendar later) |
| `POST /events` | Coach only: add an event (type, title, times, opponent, meeting link, participants) | Creates row |
| `GET /events/{id}/brief` | Meeting brief: approved notes about the event's opponent, or about its participants when it has none | From database |
| `GET /tasks?view=&status=&player_id=&q=&limit=&today=` | Tasks: view is all, mine, ai (suggested) or overdue. Suggestions first, completed last. Players get only their own and never unapproved suggestions; dismissed tasks never show | From database |
| `POST /tasks` | Coach only: add an action item | Creates row |
| `PATCH /tasks/{id}` | Edit text, player, due date, priority, type or status. Approve sets scheduled; Dismiss sets dismissed. Players may only move their own tasks between scheduled, in progress and completed | Updates row |
| `POST /share/discord` | Post an insight card to a Discord webhook | Logs the payload |

Citation shape returned by `/ask`: `{ insight_id, source_id, source_kind, label, vod_seconds }`.

### Shared rules (CLAUDE.md and .junie/guidelines.md)

Both files hold the same text, so the two agents follow the same rules.

```
# Ryze rules
- docs/BRIEF.md is the source of truth for scope, design, stack, data model, pages and API. Read it before every step.
- Work only on the step you are given. Plan first, list files to create or change, wait for approval.
- Every AI service (Transcriber, LLM, Embedder, OCR) has an interface and a Stub, selected by USE_STUBS (default true).
- Keep the app runnable after every step.
- Follow the design system exactly: fonts, colour tokens, radii, sentence-case copy.
- League of Legends game icons (such as lane position and champion icons) are fine. No Riot Games branding: no Riot logo, fist mark or wordmark. Fictional team and player names only.
- Mac and Windows must both work: cross-platform paths and scripts.
- Do not add features outside the brief. Ask when unclear.
- End each step with: what was built, how to run it, and how to verify it.
```

### Starting prompt for Junie 

```
Read .junie/guidelines.md and docs/BRIEF.md. Do Step <N> exactly as written in the brief's "Step-by-step prompts" section, and nothing outside it. Show your plan first and wait for my approval. Use the IDE's Database connection to check that any data you write or read is correct. Finish with how to run and verify the step.
```


### Bonus prize checklist (Best AI-Powered Workflow Story)

One of the two formats is required; this list prepares both.

- [ ] Recordings: Air running Claude Code and Junie in parallel; Junie building the VOD timeline; Junie querying the database to check pipeline output; the first real debrief turning into cards
- [ ] Case study published at a public URL (for example your personal site): the problem with Cloud9 staff quotes, which agent did what and why, two or three hard problems and how AI solved them, time saved, lessons
- [ ] 60 to 90 second vertical video: final demo first, then a sped-up montage of the agents building it, ending on the tagline
- [ ] Both URLs ready before 12 January 2027, 11:00am PST

## Step-by-step prompts

Eleven steps take Ryze from an empty folder to a demo-ready skeleton; steps 1 to 8 use stubs only, step 9 swaps in real AI. Each heading names the agent for that step. For Claude Code steps, paste the prompt as written; for Junie steps, paste the Junie starting prompt from Setup with the step number. Check the step's list before committing.

### Step 1: Repo and infrastructure 

```
Step 1. Create the repo structure from the brief (api/, web/, docs/, .env.example). The database is a Supabase project (hosted Postgres 16 + pgvector): Supabase project created, vector extension enabled, DATABASE_URL set in .env. Add .env.example with DATABASE_URL (Supabase session pooler format), USE_STUBS=true, OPENROUTER_API_KEY=, DEEPGRAM_API_KEY=, STORAGE_BACKEND=local, STORAGE_DIR=./storage, R2_ACCOUNT_ID=, R2_ACCESS_KEY_ID=, R2_SECRET_ACCESS_KEY=, R2_BUCKET=, DISCORD_WEBHOOK_URL=, GOOGLE_CLIENT_ID=, GOOGLE_CLIENT_SECRET=. Add a root README with setup for Mac and Windows (uv, Node 22+, ffmpeg) and the Supabase database setup. Add .gitignore for Python, Node, storage/ and .env.
```

- [ ] Supabase project created, vector extension enabled, DATABASE_URL set in .env
- [ ] README setup works on your machine

### Step 2: Backend skeleton, database and seed 

```
Step 2. In api/, set up FastAPI with uv, SQLAlchemy 2 and Alembic. Use the psycopg (v3) driver; Alembic connects through the same Supabase session pooler URL (DATABASE_URL) as the app. Implement config.py (pydantic-settings), db.py, and models.py for every table in the brief's data model, including pgvector embedding vector(384) on insights. Create the first Alembic migration. Add GET /health. Write seed/seed.py that loads seed/data/*.json: one team, 5 players (Player Top, Player Jungle, Player Mid, Player Bot, Player Support), 3 opponents (Team Alpha, Team Bravo, Team Charlie), 6 events over the next 7 days, 4 ready sources (one VOD, one debrief audio, one Notion note, one spreadsheet), 20 insights across players, topics and phases with vod_seconds on the VOD ones, 8 action items, 12 VOD markers, and 30 glossary terms (champion names as text, objectives like drake, grubs, herald, baron, and jargon like bot prio, TP flank). Add pytest with a test for /health and the seed.
```

- [ ] `uv run alembic upgrade head` and `uv run python -m seed.seed` succeed
- [ ] Tables and seed rows visible in DataGrip
- [ ] `uv run pytest` passes

### Step 3: Pipeline with stubs and live progress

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

Built (with stubs):

- `app/services/`: `Transcriber`, `LLM`, `Embedder` and `OCR` interfaces with stubs, chosen by `USE_STUBS`. With stubs each stage pauses about `STUB_STAGE_SECONDS` so progress is visible.
- `app/pipeline/`: `stages.py` (detect_kind, prepare_media, extract, transcribe, correct_with_glossary, split_into_insights, tag, embed, save), `runner.py` (background runs, status and stage saved at each step, readable errors, temp folder always removed) and `progress.py` (events for progress streams).
- VODs and audio run detect_kind, prepare_media, transcribe, correct_with_glossary, split_into_insights, tag, embed, save. PDFs, sheets, notes and images run detect_kind, extract, then the same last five.
- `sources.stage` holds the current stage; when a file fails, it keeps the stage that failed and `error` explains it. A file that fails processing keeps its original, still counts toward the 2 GB, and can be processed again.
- New cards are AI-suggested and team-visible, so players see them once a coach approves. A file tagged to a player tags every card with that player. VOD cards with a time also get a note marker.
- Store only: head coaches and coaches can upload a file without processing it (status `stored`) and process it later with `POST /sources/{id}/process`. Analysts' and players' uploads are always processed.
- When the API starts, files left queued or processing by a stopped server are marked failed ("Processing was interrupted").
- ffmpeg must be installed for VODs and audio; without it they fail with a message saying so.

### Step 4: Frontend shell and design system 

```
Step 4. In web/, create a Next.js App Router project with TypeScript, Tailwind and shadcn/ui. Add design tokens from the brief to lib/tokens.css and the Tailwind config (colours, radii 24/16/pill). Load Inter and JetBrains Mono with next/font/google and Satoshi with next/font/local from public/fonts (if the files are missing, fall back to Mona Sans from Google Fonts and log a warning). Build the app shell: Sidebar (Home, Library, VODs, Players, Opponents, Insights, Settings; Players and Opponents expand from API data), TopBar with a cmd+K search dialog (placeholder results), and an empty AskBar fixed bottom right. Create every route from the brief's page table with a page title and labelled placeholder boxes matching its main content. Add lib/api.ts as a typed client with TanStack Query and an API base URL from env.
```

- [ ] Every route loads with sidebar, top bar and placeholders
- [ ] Fonts and colours match the brief; no default shadcn blue
- [ ] cmd+K (Ctrl+K on Windows) focuses the Ask Ryze pill

### Step 4b: Landing page, access codes and roles 

Built in parts, each planned and approved before it starts.

- **Part A, landing page (built):** the app moved under `/app`; `/` is the landing page with the AsciiBrain; `/access` is the access code screen.
- **Part B, access codes and team scoping (built):** anonymous sign-in, rate-limited code redemption, per-user claims and shared judge codes. Each distinct account using a code gets its own team; repeating in the same browser session reuses that anonymous account and resumes setup or opens its team. RLS is enabled, and FastAPI checks the membership role and team on every protected request.
- **Part C, template team, roles and limits (built):** the "Ryze Demo" template team in `api/template/data`, built by `scripts/build_template.py`, with media added later in `api/template/media`; copies move their dates forward. The access flow creates a team, sets up the head-coach profile and offers Coach, Analyst and Player invite links. `/join/:token` fixes each invitee's role; Settings → Members is head-coach-only. There is no role picker or role switch. Permissions live in `app/permissions.py`; roles come from `team_members`, not request headers. Uploads allow 500 MB per file and 2 GB per team; analysts and players can upload only audio, images and notes, with player uploads tagged to themselves. `GET /me` and `POST /me/tour` serve the profile and tour.

Checks:

- [ ] A shared code creates a separate, pre-seeded team for each distinct anonymous account
- [ ] A wrong code shows a friendly error, and the sixth try in 10 minutes is refused
- [ ] Opening `/app` signed out leads to `/access`
- [ ] Re-entering a code resumes the same account's unfinished setup; only Continue or Skip on the invite card counts a completed setup
- [ ] The API ignores a forged `X-Ryze-Role` header and uses the role from `team_members`
- [ ] `uv run pytest` passes, including the access code and team scoping tests

### Step 5: Home dashboard 

```
Step 5. Implement GET /stats/home, GET /calendar/upcoming, POST /events, GET /events/{id}/brief, GET /tasks, POST /tasks and PATCH /tasks/{id} from seed data, with events gaining title, meeting_url and participant_player_ids, and action_items working as tasks (source, status, priority, kind and what they relate to). Build the two-column Home page from the brief: greeting with a summary of real counts; the Up next hero card on solid --purple-strong with a slow ASCII wave (the AsciiBrain renderer in compact mode, still with reduced motion), participants as an avatar stack, Meeting brief, and Join now or Record now (an in-room recording that goes into the drop zone pipeline); Get started action cards; Dashboard snapshot tiles with change badges (For you for players); the tasks table with Show filters, views (All tasks, My tasks, AI suggested, Overdue), search, status and priority pills, a checkbox per row, Approve and Dismiss on AI suggestions, 5 rows and View all tasks. Right column: Highlights from the latest debrief, this week's schedule with a bar per event type, and the sticky Ask Ryze card. Seed a Weekly sync and AI-suggested to-dos in the template team. Loading skeletons, and one-line empty states with one action.
```

- [ ] Home shows seeded data and matches the two-column layout at 1440px, 1280px and below 1024px
- [ ] Approving an AI suggestion, ticking a task and dismissing one persist after reload
- [ ] No gradients outside supplied avatar art; every colour pairing passes `npm test`
- [ ] Ticking an action item persists after reload

### Step 6: Drop zone and processing tray 

```
Step 6. Build DropOverlay: dragging files anywhere in the app shows a full-page overlay; dropping uploads them with the flow below. Also open a file picker from the Drop files button. Build ProcessingTray (bottom left or as a panel): one row per file with name, kind icon, and the current stage from the SSE progress stream (Uploading, Transcribing, Reading, Tagging, Ready, Failed), with the upload percentage while uploading. When a file is ready, show a toast with a link to its new insights and refresh the relevant queries. Head coaches and coaches choose per drop whether files are processed (transcribed, read and tagged) or stored only; analysts' and players' files are always processed. Follow progress with GET /sources/{id}/progress read through fetch. Map stages to labels: queued (uploaded, waiting for the pipeline) is Queued; prepare_media and transcribe are Transcribing; detect_kind and extract are Reading; correct_with_glossary, split_into_insights, tag, embed and save are Tagging.

Upload flow (lib/uploads.ts), the same for local storage and R2:
- Compute quick_hash in the browser: SHA-256, in lowercase hex, of the file size as a decimal string, then the first 8 MB, then the last 8 MB (the two overlap for small files).
- POST /uploads/init. If it returns duplicate=true, show the existing source and upload nothing.
- PUT each 16 MB part straight to its URL, 4 in parallel, retrying a failed part up to 3 times. Keep each response's ETag header.
- POST /uploads/complete with the part numbers and ETags. If a part fails every retry or the user cancels, POST /uploads/abort.
```

- [ ] Dropping 3 different file types shows 3 rows moving through stages to Ready
- [ ] The tray shows upload percentage, and dropping the same file again reuses the existing source
- [ ] New insights appear in the app without a manual refresh
- [ ] A head coach or coach can drop a file as Store only; analysts and players are never offered that choice

### Step 7: VOD review screen 

```
Step 7. Build /app/vods/[id] as the dark screen from the brief. VodPlayer uses an HTML video element playing the URL from GET /vods/{id}/playback; fetch a new URL if it expires. PhaseTabs (Draft, Early 0-14, Mid 14-25, Late 25+) seek the video. Timeline under the player shows GRID event markers in pale lavender and note markers in purple from GET /vods/{id}/markers, with a playhead; clicking a marker seeks. EventsRail on the right lists events in order with win or loss colouring. NotesPanel lists insights for this VOD sorted by time; Add note captures the current time and calls POST /vods/{id}/notes. Support ?t=seconds in the URL to start at a timestamp. Show timestamps in JetBrains Mono.
```

- [ ] Clicking a marker, an event or a note seeks the video
- [ ] `/app/vods/<id>?t=860` opens at 14:20
- [ ] A new note appears as a marker immediately

### Step 8: Library, insights, players, opponents and Ask Ryze 

```
Step 8. Build Library with FolderCards and an InfoPanel, and folder pages with a filterable source list. Build InsightCard with the AI state (grey text, sparkle icon, Approve and Edit buttons) and approved state; wire PATCH /insights/{id}. Build /app/insights with the review queue of suggested cards. Build player and opponent pages from GET /insights filters, with a prep view. POST /ask (stub), AskPill and AskPanel already exist from the layout revamp: point the non-VOD citation chips and search results at the source pages built here.
```

- [ ] Approving a card changes its style and removes it from the queue
- [ ] Asking any question shows an answer with working citation chips
- [ ] This completes the demo loop with stubs: drop, cards, ask, jump to timestamp

### Step 9: Real AI services 

```
Step 9. Add real implementations behind the existing interfaces, selected when USE_STUBS=false: SherpaTranscriber using sherpa-onnx with an English Parakeet model (download script for Mac and Windows into api/models/, chunk long audio with ffmpeg); OpenRouterLLM using a free model from env OPENROUTER_MODEL with JSON-schema prompts for split_into_insights and tag; FastEmbedEmbedder with a 384-dimension model; OpenRouterOCR using a vision model for notebook photos. Implement glossary correction with fuzzy matching of aliases. Replace the /ask stub with retrieval: embed the question, top 8 insights by cosine distance plus keyword match, filtered by scope, then the LLM answers only from those insights and returns citations by insight id. If no insight is relevant, say so instead of guessing. Keep stubs working for tests.
```

- [ ] A real 2-minute recorded debrief becomes correct-looking cards
- [ ] Champion and player names are spelled right after glossary correction
- [ ] Ask Ryze answers cite real insights, and says when it does not know

### Step 10: Integrations, placeholders first 

```
Step 10. Settings page: Google Calendar connect button (OAuth placeholder flow behind a feature flag), Discord webhook URL field, speech-to-text engine selector (Local Parakeet, Deepgram), glossary editor (list, add, remove). Implement POST /share/discord to post an insight card embed to the webhook when DISCORD_WEBHOOK_URL is set, otherwise log it. Add a Share to Discord button on InsightCard. If time allows, implement real Google Calendar read of upcoming events and link new uploads to the event whose time window contains the upload time.
```

- [ ] Sharing a card posts to a test Discord channel
- [ ] Glossary edits affect the next transcription

### Step 11: Demo polish 

```
Step 11. Prepare the demo. Improve seed data so it tells one story: last night's scrim vs Team Alpha with a VOD, a debrief recording, a coach's notebook photo and a spreadsheet, all producing linked insights. Add empty, loading and error states everywhere they are missing. Check every page at 1280px and 1440px widths. Add a one-command dev start for Mac and Windows (npm script that starts API and web). Update README with screenshots placeholders, architecture summary, and how JetBrains tools and Junie were used.
```

- [ ] A fresh clone runs end to end with one command after setup
- [ ] The 3-minute demo path works without errors three times in a row
