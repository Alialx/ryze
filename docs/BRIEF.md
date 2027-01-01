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
- Home dashboard, Media, Player and Opponent pages
- Drafting: champion pools, priority picks and target bans, a 20-turn draft board with suggestions from the team's own records, and a game plan, by series
- Public landing page with the AsciiBrain hero animation
- Access codes: anonymous sign-in plus a shared code; each distinct account creates its own pre-seeded team
- Head coach, coach, analyst and player roles, role-specific invite links, and upload limits on the hosted demo
- Whiteboard: live team drawing on VOD frames and on blank boards, with name tags showing who drew what
- Patch changes: what each League of Legends patch changed, and what it means for the team and its opponents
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

Ryze uses a light, calm dashboard style taken from the Huddly and Kintsugi references: a near-white page, white rounded cards, black text and black pill buttons. Purple is the accent, lavender tints take the place of neutral greys, and pale blues mark schedules and statuses. Fills are solid throughout the UI; the exceptions are the supplied avatar illustrations, which retain their gradients, the light sweeping across Ask Ryze's progress text, and the drawing colour picker, which has to show every colour. Every screen is light, VOD review included; the Up next card on Home is the one dark card.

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
| `--faint` | `#75718B` | Small labels and notes in the Ask Ryze chat; on white only. |
| `--border` | `#918DAF` | Edges of outline buttons and checkboxes, where the edge shows the control |
| `--field-border` | `#D5D2E6` | Edge of every text box and drop-down |
| `--placeholder` | `#918EA4` | Hints inside text boxes: 3:1 on white and on the page. The field also has a label, or an aria-label for screen readers |
| `--separator` | `#E6E4F3` | Card edges, bar edges and list dividers; never the only sign of a control |
| `--primary` | `#111111` | Main buttons and avatar; white text |
| `--purple` | `#5A55ED` | Small accents: links, focus indicators, selected icons, status dots |
| `--purple-strong` | `#3E3085` | Hover and pressed state of main buttons; text on badges |
| `--purple-soft` | `#9AA0F8` | Non-text accents, including drawings on VODs; not normal text |
| `--purple-tint` | `#ECEBFD` | Selected navigation, hovers, disabled buttons, chips, badges and AI suggestions |
| `--surface-subtle` | `#F5F4FE` | Quiet fills: secondary buttons, skeletons, progress tracks |
| `--brain-light` | `#DADFFC` | Lightest purple in the landing page brain, the bubble bar hover, the question chips in the Ask Ryze card on Home, Suggested pills, change badges and date chips |
| `--blue` | `#77ACF8` | Review events, the Insights stat border; non-text only |
| `--blue-soft` | `#9BCAF8` | Weekly sync events, In progress pills |
| `--blue-tint` | `#C3DDF8` | Scheduled and Medium pills, the Recap tile |
| `--success-tint` / `--success-text` | `#DCFAE6` / `#067647` | Completed and Buff pills, and improved numbers in patch changes |
| `--danger-tint` / `--danger-text` | `#FEE4E2` / `#B42318` | Overdue, High and Nerf pills, negative change badges, and worsened numbers in patch changes |
| `--low-text` | `#6B6B6B` | Text of Low priority pills |
| `--white` | `#FFFFFF` | Text and icons on `--purple` and `--purple-strong` only |
| `--win` / `--loss` | `#22A06B` / `#E5484D` | Wins, losses, stat changes only |

Solid fills only in tokens, components and pages (a test scans the web app for them), except the supplied avatar illustrations. Cards are white, except the Up next card on Home (solid `--purple-strong`). White text and icons are used only on black, `--purple` or `--purple-strong`; on any lighter purple or blue, text and icons are `--purple-strong` (or `--purple` for icons on `--brain-light`). Green and red appear only for completed and overdue, positive and negative changes, and high priority. `--purple-strong` on `--purple-soft` is 4.45:1, below the 4.5:1 WCAG AA threshold for normal text; keep purple-soft for non-text accents and icon tiles. Disabled buttons use a solid tint with `--muted` text, not reduced opacity, so they stay legible. Every text pairing meets WCAG AA, except `--placeholder` hints, and every icon 3:1; `web/tests/design-tokens.test.mjs` checks the pairings below.

Colour on Home, element by element:

| Element | Colours |
| --- | --- |
| Greeting subtitle | `--purple` text on the page |
| Up next card | `--purple-strong` fill, white text; ASCII wave in `--purple-soft`, `--blue-tint` and `--brain-light`; Meeting brief button: `--purple-strong` fill, white border and text; Join now or Record now: white with `--purple-strong` text |
| Get started tiles | Upload media `--purple` with a white icon; Add action item `--purple-strong` with a white icon; Recap `--blue-tint` with a `--purple-strong` icon; Media `--brain-light` with a `--purple` icon |
| Drawings | Purple (`--purple` on boards, `--purple-soft` on VODs), `--blue`, and black on boards or white on VODs are the quick colours; the picker gives any other, saved as a hex code. Notes are solid chips, black or white text on a custom colour, otherwise: `--purple-tint` or `--blue-tint` with `--purple-strong` text, black with white text, or white with black text. Name tags are white with a `--purple-soft` edge and `--purple-strong` text |
| Snapshot tiles | `MetricCard`: white with no border; the label and change badge above, the number (its digits roll up when it comes into view, still with reduced motion), then what it is compared with; change badge `--brain-light` with `--purple-strong` text, or danger tint with danger text when negative |
| Swipe actions | Done, Approve and Reopen `--purple` with white; Remove `--purple-strong` with white; Started and Not started a light grey with black |
| Status pills | Suggested `--brain-light`, Scheduled `--blue-tint`, In progress `--blue-soft`, all with `--purple-strong` text; Completed success tint; Overdue danger tint |
| Priority pills | Not shown in the Home task list; coaches see and set priority when editing a task. High danger tint; Medium `--blue-tint` with `--purple-strong` text; Low `--bg` with `--low-text` and a hairline `--separator` border |
| Highlights | Date chip `--brain-light` with `--purple-strong` text; `--purple` check-circle icons |
| Ask Ryze card | White, like the other cards; question chips `--brain-light` with `--purple-strong` text; the pill white with a `--purple-soft` border |

Event types, as a 3px solid left bar in the schedule. The type is always written next to the time, so colour is never the only cue:

| Type | Bar |
| --- | --- |
| Scrim | `--purple` (#5A55ED) |
| Match | `--purple-strong` (#3E3085) |
| Review | `--blue` (#77ACF8) |
| 1:1 | `--purple-soft` (#9AA0F8) |
| Weekly sync | `--blue-soft` (#9BCAF8) |

VOD review screen: light, like the rest of the app. The header has a back arrow to the Media page's VODs, the VOD's name, the date it was uploaded and its tags as `--brain-light` pills. GRID timeline markers are pale lavender (`--purple-tint`) with a `--purple-soft` edge and note markers are purple (`--purple`). Keep green and red exclusively for win/loss information.

### Shapes and spacing

- Every text box and drop-down shares one style (`web/lib/fields.ts`), and a test checks it: a `--field-border` edge on white, `--placeholder` hints, and in use a `--purple-soft` edge with a `--purple-tint` glow. The Ask Ryze pill, chat box and access code boxes use the same colours; a board's title shows its edge only when pointed at or in use. Drop-down lists use the app's own `Select`: a white 16px card, `--purple-tint` on the highlighted option, and a `--purple` tick on the chosen one
- Card radius 24px, inner elements 16px, buttons and badges fully rounded (pill)
- Cards have a light `--separator` edge and a very faint shadow (`--card-shadow`); no other shadows
- Bars that content scrolls under are translucent with a blur (`frosted`)
- 8px spacing grid; card padding 20 to 24px
- Icons: Lucide (comes with shadcn/ui), 16 to 20px, outline only

### Layout

- Bubble bar (`BubbleBar`): a floating vertical pill on the left, vertically centred, 16px from the edge; white, hairline border, soft shadow, fully rounded. Icon-only 40px round buttons (36px on phones, 32px on the narrowest, so they all fit): Home, Players, Opponents, Drafting, Media (also active on a VOD's page), Patch changes, Insights, then after a gap Settings and Sign out. Active is a `--purple` circle with a white icon; hover is `--brain-light` with a `--purple-strong` icon. Every button has a tooltip, an aria-label and a focus ring
- Players and Opponents open a popover beside the bar listing them (with lane icons for players). The player role does not see Settings or Insights
- Below 768px the bubble bar is a floating horizontal pill at the bottom of the screen, centred, 16px up; its tooltips and popovers open upwards. Pages leave room at the bottom so nothing sits under it
- Header, inside the page on the same background with no border: the horizontal logo (28px) linking to `/app`, the Ask Ryze pill in the centre (up to 560px), then notifications and the avatar menu (picture, display name, server-assigned role, team and sign out; no role switch). Below 768px the logo and icons share the first row and the pill takes a full-width row under them. On Home the header is only the logo and the actions: its Ask Ryze pill sits in the right column
- Ask Ryze pill (`AskPill`) is the single entry point for asking and searching: "Ask Ryze or search notes, files and players", a mic button and an info button; Ctrl K or ⌘K focuses it, with no hint shown. The Open chat button is a separate round button to the right of the pill, on every page, and opens the chat without asking anything. The info button's tooltip reads "Status and privacy"; its popover (Model status) refreshes when opened or on demand. Every member sees "Question limit for demo" (AI questions left today) and a data privacy note; head coaches and coaches also see "Models", one small pill per model with its plain name (for example Gemma 4 31b, Nemotron 3.5 super vl), and "Requests made" with the team's OpenRouter key today. It shows no spending details. Empty and focused, the pill suggests questions; while typing, its first row asks Ryze and a Results section lists matching players, opponents, files and insights. Answers open in `AskPanel`, a slide-over from the right
- Ask Ryze pill details: the dropdown is a white card under the pill. Empty: "Try asking" with three suggested question chips built from the team's data (the next opponent, a player's action items or, for players, their own, and the last debrief), with fixed examples while data loads. Typing: "Ask Ryze: <question>" first and selected, with a hint under it saying how it will be answered ("Instant answer from your tasks", "AI answer from your latest debrief · uses 1 AI question", or a nudge to add a player, opponent, file or topic); while an answer is in progress it reads "Ryze is still answering" and opens that answer. Then Results (up to 5 each of players, opponents, files, insights, drawings and boards, labelled by type); arrow keys move, Enter chooses, Escape clears then closes. The mic is disabled until voice input exists
- AskPanel is a chat that slides in from the right over a dimmed page: about 40% of the screen (420–760px), full width on phones, with straight corners. Header: Ask Ryze and close. Type: questions, answers and other reading text are 14px Inter with one line height; labels ("Try asking", "Matching in your team"), the note, the sources link and suggestion chips are 12px, with labels and the note in `--faint`; the title (16px) and the empty chat's heading (20px) are Satoshi. When focused, the chat box has a `--purple-soft` outline with a `--purple-tint` glow: with the other text boxes, the exception to 3:1 focus outlines, as the cursor (or a purple arrow on drop-downs) also shows it is active. Each question is a right-aligned bubble with Ryze's answer below it: while loading, a skeleton with progress text that shimmers (`TextShimmer`: a `--purple-strong` band sweeping over `--faint`, still with reduced motion) ("Finding team records", then "Writing the answer" for AI questions, and a note that free models can be slow after 15 seconds); then the answer, with a small number at the top right of each sentence's end for each source or action item it cites (hover shows the label, click opens it; a source cited twice keeps its number; an "{n} sources" link at the end of the response opens the numbered list; VOD citations show the timestamp and open the VOD there). AI answers are one short muted paragraph of 1 to 5 sentences in plain, friendly English, with no lead line or headings, the direct answer first, and at most 2 citations beside each point; they state facts from the records, with at most one closing suggestion, worded as one, when the question asks for advice, an explanation or a comparison. Suggest on an insight card gets up to three next steps instead. Record answers are plain text under a short lead line. Under every response is a small muted note, "Ryze can make mistakes. Check important info", beside a copy button that copies the answer's text without its sources. Where an answer came from is not shown, and the AI questions left today are in the pill's info popover. Errors offer Try again. When there isn't enough detail, the answer suggests questions and lists up to four matching players, opponents, files or insights. The chat box sits at the bottom: it grows with the text, Enter sends, Shift Enter adds a line, its placeholder is "Ask Ryze" and there is no text under it. An empty chat shows "Try asking" with the team-based suggestions. One question is answered at a time. Each member has one continuous chat: opening it shows their latest saved turns. There is no New chat button or list of past chats in the demo
- A slim "Ask Ryze" tab on the right edge of every app page (tablet and up) opens the chat; the pill and the Home Ask Ryze card ask into the same chat
- Content sits beside the bubble bar (96px left padding from 768px up), up to 1440px wide and centred. Each page starts with its own heading block; Home greets by time of day ("Good morning", "Good afternoon" or "Good evening", then "Coach" or the player's name), with a `--purple` subtitle of real counts: "{n} due today · {n} open action items · {n} to review", leaving out any part that is 0
- Home layout: two columns from 1024px up, the main column about 2/3 and the right column about 1/3, with 24px gaps everywhere; below 1024px the right column stacks under the main one. The main column's top lines up with the right column's Highlights heading. Cards are compact, with no large empty boxes
- Home main column, top to bottom: greeting; Up next card; Get started (4 equal action cards); Dashboard snapshot (3 stat tiles) for coaches or For you for players; the tasks, a list to swipe (`SwipeActions`), with no tick boxes or columns: each row shows the task, its player, its due date, and a pill when it is suggested, in progress, completed or overdue. Coaches swipe right to finish a task or approve a suggestion, and left to remove it; players swipe right when done and left when started; analysts only look. Every swipe can be undone from its toast, each row's menu has the same actions for keyboards, and coaches click a task to edit it. Finished tasks leave the list; the Completed filter shows them, to reopen
- Home scrolls without showing a scrollbar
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
- `/join/:token` previews the team and fixed role, then collects a profile; players also choose an available roster entry. Opened by someone already in the team with another role, it says so and suggests a private window, with View as for head coaches
- View as: the avatar menu lets a head coach become the team's Demo coach, Demo analyst or demo player (named after the first roster player with action items), per tab, so drawings, uploads and Ask chats are saved as that person. Demo teammates are labelled Demo in Members, can't be changed or removed, don't take a roster entry and share the head coach's AI question limit. It comes with a "Viewing as" bar and Back to head coach. This is how judges try every role with one code
- Signing out asks first, since an anonymous account can't be opened again

### Motion

- Movement eases with `--glide`, the iOS sheet curve; small confirmations use `--spring`, which overshoots slightly
- Buttons shrink slightly while pressed
- With reduced motion, nothing moves and all content shows straight away

### Interaction rules

- AI-written text is muted (`--muted`) until a coach approves it; approved text turns black
- Every AI answer shows numbered citations and a sources list; file citations open the file on the Media page or seek a VOD to the cited timestamp, a drawing's citation opens the VOD with that drawing showing, a board's opens the board, and unlinked action-item citations open the task row
- Dragging a file anywhere shows a full-page drop overlay
- Whiteboard colours, on boards and VODs: three quick ones and More colours, a pop-up with a colour area, a hue slider, an eyedropper (where the browser has one), a code field (hex, RGB, HSL or OKLCH), the contrast with the background, and up to 7 saved colours, kept in this browser
- Whiteboard: tools are Point, Move, Pen, Arrow, Circle, Text and Eraser, with Undo (Ctrl Z or ⌘Z) for what you did: adding, moving or erasing (pictures and teammates' shapes don't come back). Point only points: it shows who made a shape. Move, a hand, drags any line, note or picture, whoever made it, and everyone sees it land. The eraser is round and erases whole shapes as it glides over them; a picture goes only when the stroke touched nothing else. Each finished shape saves itself and appears live on teammates' screens; strokes in progress, cursors and video playback are not shared
- Drawing on a VOD pauses it on a whole second, and playing puts the drawing away. Teammates drawing on the same second join one drawing
- Saved drawings are listed in the Notes panel beside the video, which scrolls. Double-click a name to rename it in place; each row's menu also has Rename, and Delete for those who may
- Opening a saved drawing shows its Details under the Notes list, in full screen too, all optional: a title (the drawing's name, also shown on its row), a category (Macro, Jungle pathing, Objective setup, Teamfight, Vision, Positioning, Draft execution, Other), an observation ("What happened in this moment?") and a coaching takeaway ("What should the team learn or do differently?"), up to 1,000 characters each. The whole team reads them; the drawing's creator, coaches and head coaches edit them. Only changed fields are saved, and teammates see them live. The category shows as a `--brain-light` pill on the drawing's row
- Ask Ryze and its quick results search saved VOD drawings and blank boards beside insights, for every role. Ones with nothing written are skipped. "The last VOD" is the team's newest for every role; players get its drawings and the insights they may see, not its transcript. Questions about an opponent find drawings on VODs of events against them, or that name them; questions about a player find drawings that name them
- To do: link a drawing to an opponent's scouting report, once scouting reports are planned
- Full screen, from the button on the video controls, shows only the video, the drawing tools and Notes, in white. The button or Escape leaves it
- Boards have full screen too, showing only the tools and the board
- In full screen the tools stand upright on the right: beside the board, or between the video and Notes. They take two columns on short screens
- Boards take pasted pictures and text, with Ctrl V or ⌘V, or the Paste button. They land at the pointer, or in the middle. Pictures sit under the lines and are shrunk to 2 MB in the browser; a board holds 20. Text becomes a note of up to 1,000 characters
- Name tags: pointing at a shape shows its author's picture and name; a teammate's new shape shows its tag for about 3 seconds; Show names shows every tag, one per person per area. Notes always carry the author's picture. Someone who left the team keeps their name, with initials
- Processing tray shows each file's stage: Uploading, Transcribing, Reading, Tagging, Ready, Stored (kept without processing), or Failed
- Copy: sentence case, short labels, no exclamation marks

## Tech stack and repo structure

A Next.js frontend talks to a Python FastAPI backend that runs the processing pipeline; Postgres with pgvector stores all the data and Cloudflare R2 stores the uploaded media. AI services have stubs for local demos; Ask Ryze can use OpenRouter from the server, while the other real pipeline integrations remain separate work.

| Layer | Choice |
| --- | --- |
| IDE and agents | IntelliJ IDEA Ultimate with the Air plugin; Claude Code and Junie run inside Air |
| Frontend | Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui + Lucide icons |
| Data fetching | TanStack Query; Server-Sent Events for processing progress |
| Sign-in | Supabase Auth (anonymous sign-ins); access codes are redeemed by a Postgres function; FastAPI verifies the Supabase token |
| Backend | Python 3.11+, FastAPI, SQLAlchemy 2, Alembic, managed with uv |
| Database | Supabase (hosted Postgres 16 + pgvector), session pooler connection; browsed in IntelliJ's Database tool |
| Media | ffmpeg (audio extraction, 720p review copies, VOD thumbnails, splitting) |
| Speech-to-text | `Transcriber` interface: stub, then sherpa-onnx with Parakeet (local, free); Deepgram as optional cloud option |
| LLM (pipeline tagging) | `LLM` interface: stub, then OpenRouter model for splitting and tagging |
| Ask Ryze | Next.js server-side `AskAI` interface, local stub by default. Each question is first read locally, with no model (`lib/ask-question.ts`): greetings get example questions; task questions and lookups are answered straight from the matching records; only questions that ask Ryze to summarise, explain, compare or advise go to the model. FastAPI retrieves permission-visible records in one call (insights, action items, files, transcripts, VOD drawings by their name, category, observation, takeaway and notes, and blank boards by their name and notes): it recognises player and opponent names and role words, resolves "last debrief" and similar to the newest matching file, ranks by keyword matches and returns at most 10 records, with the member's AI quota and any cached answer. AI questions are limited per member per UTC day (`ASK_AI_QUESTIONS_PER_DAY`, default 2), reserved before the call and given back when the provider fails; record answers are unlimited. Model answers are cached per member, question and evidence for `ASK_CACHE_MINUTES`. Questions are asked in a chat saved per member. Task questions stand alone; a lookup or AI question that names no player, opponent or file carries on with the chat's last ones (ids re-checked against what the member may see), and AI questions also give the model the chat's last 3 turns, cut short, as context only; a cached answer must match those turns too. In a chat, a bare "why?" or "how do we fix it?" counts as an AI question. OpenRouter gets one grounded request with the main model and fallbacks, sent in groups of three (OpenRouter's limit) |
| Embeddings | `Embedder` interface: stub, then fastembed (local, 384 dimensions) |
| Images and notebook photos | `OCR` interface: stub, then a vision model through OpenRouter, Tesseract offline |
| File parsing | pypdf (PDF), Python's csv (CSV), openpyxl (XLSX), Markdown as text (Notion export) |
| File storage | Cloudflare R2 (private bucket, presigned URLs, direct browser multipart uploads); local folder for dev |
| Integrations (stretch) | Google Calendar API; Discord webhook |

### Repo structure

Current layout. Pages marked (placeholder) show labelled boxes until their step is built.

```
ryze/
  CLAUDE.md                 shared rules for Claude Code
  README.md                 setup for Mac and Windows
  .env.example              API settings (copy to .env)
  .junie/
    guidelines.md           same rules for Junie
    plans/                  Junie's saved plans
  docs/
    BRIEF.md                this brief, exported as Markdown
  api/                      FastAPI backend, managed with uv
    pyproject.toml
    alembic.ini
    alembic/versions/       0001_initial … 0018_drawing_details
    app/
      main.py
      config.py             pydantic-settings, USE_STUBS
      db.py
      auth.py               checks the Supabase token, team and role on every request
      permissions.py        what each role may see and do
      models.py
      schemas.py
      media_types.py        accepted file extensions and their source kind
      routers/
        storage.py          /storage/usage and signed local file URLs
        uploads.py          /uploads/init, complete, abort, parts
        sources.py          /sources, progress stream, process
        insights.py         /insights: list, edit and approve cards
        search.py           /search for the Ask Ryze pill
        ask.py              /ask/retrieve, /ask/quota, /ask/cache and /ask/chat
        patches.py          /patches: League of Legends patches and their impact on the team
        home.py             /stats/home
        events.py           /calendar/upcoming, /events, meeting brief
        tasks.py            /tasks
        players.py          /players
        opponents.py        /opponents
        vods.py             /vods/{id}/playback
        drawings.py         /vods, /drawings: drawings on VOD frames, with a live stream
        boards.py           /boards: blank boards, with a live stream
        me.py               /me, profile, tour
        teams.py            /teams, finish, members, invites
        invites.py          public /invites/{token} preview and redeem
      pipeline/
        runner.py           runs stages in the background, saves status and stage
        stages.py           detect, prepare media, extract, transcribe, correct, split, tag, embed, save
        progress.py         events for the progress streams
      services/
        storage.py          Storage interface + LocalStorage, R2Storage
        transcriber.py      Transcriber interface + StubTranscriber
        llm.py              LLM interface + StubLLM
        embedder.py         Embedder interface + StubEmbedder
        ocr.py              OCR interface + StubOCR
        ask_retrieval.py    permission-filtered retrieval: names, latest file, ranking and citation evidence
        ask_usage.py        AI questions per member per day, and cached model answers
        folders.py          the folders a question to Ask Ryze can name
        ask_chat.py         saved Ask Ryze chats: turns, follow-up scope and recent turns for the model
        drawing.py          shapes, versions and live updates for drawings and boards
        images.py           avatar uploads
        invites.py          invite tokens
    scripts/
      build_template.py     builds the "Ryze Demo" template team
    template/
      data/                 template team JSON (team, players, opponents, events, sources, insights, tasks, markers, drawings)
      media/                template media, uploaded once and never committed (see its README)
    seed/
      seed.py               dev seed team
      data/                 sample team, notes, events JSON
    tests/                  pytest, one file per area
  web/                      Next.js frontend
    .env.example            web settings (copy to .env.local), including the server-only OpenRouter key
    AGENTS.md               Next.js agent notes, written by next dev
    app/
      page.tsx              Landing page
      access/               Access code screen and onboarding
      join/[token]/         Join team from an invite link
      api/ask/route.ts      Ask Ryze: GET status, POST answer (server-side, holds the OpenRouter key)
      app/                  the signed-in app, served under /app
        layout.tsx          shell: bubble bar, header, drop overlay, processing tray
        page.tsx            Home
        drafting/           Drafting: drafts by series, and [id] with its three steps
        vods/[id]/          VOD review: player and drawings (timeline, events and notes are placeholders)
        media/              Media: VODs, Boards, Audio and Files tabs, and boards/[id]
        players/[id]/       Player: insights, action items, 1:1 prep
        opponents/[id]/     Opponent: insights and prep brief
        insights/           Insights: review queue, recurring topics and action item progress
        settings/           Settings with the Members section
      fonts/                Satoshi (local), Mona Sans fallback
      layout.tsx
      providers.tsx         TanStack Query
      globals.css
    components/
      landing/              Hero, AsciiBrain, HowItWorks, DemoSection, DemoVideo, RolesSection, LandingNav, LandingFooter, LogoReveal, Reveal
      access/               AccessForm, CodeInput
      onboarding/           CreateTeamForm, ProfileForm, AvatarPicker, InviteLinks, JoinFlow, RosterPicker, TeamAvatar, AvatarStack
      home/                 HomeGreeting, UpNextCard, GetStarted, DashboardSnapshot, TasksTable, TaskList, TaskDialog, AddEventDialog, MeetingBriefPanel, RightColumn
      shell/                RequireSession, BubbleBar, TopBar, AskPill (model/quota popover), AskPanel, AvatarMenu, Tour, DropOverlay, ProcessChoiceDialog, ProcessingTray, UploadProvider
      settings/             MembersSection
      drawing/              DrawingSurface, DrawingToolbar, name tags, useCanvas (live updates), useFullscreen
      vod/                  VodReview, VodPlayer, VodNotes, DrawingDetails
      cards/                InsightCard (with InsightList and PrepNotes), InsightDialog
      drafting/             DraftingHome, TeamComps, CompDialog, DraftEditor, SetUp, DraftBoard, DraftPanel, Prepare (pools, notes, patch), GamePlan, champions, useDraftEditor
      insights/             ReviewQueue, RecurringTopics, ActionItemProgress
      players/              PlayerView
      opponents/            OpponentView
      media/                MediaHome, VodTiles, FileList, FilePanel, BoardEditor, BoardImage
      avatars/              AvatarArt
      ui/                   shadcn components and the segmented control
      RoleIcon, Placeholder, GroupedList, EntityTitle, StorageUsage
    lib/
      api.ts                typed API client and query keys
      ask-ai.ts             AskAI interface, StubAskAI and OpenRouterAskAI, and the Ask flow (server only)
      ask-question.ts       reads a question with no model: help, tasks, lookup or AI, and its search filters
      insights.ts           topic and phase labels, and prep notes by topic
      drafting.ts           draft turn order, open positions and suggestions
      drawing.ts            whiteboard shapes, hit testing, name tags and live changes
      supabase.ts           Supabase client, for sign-in and access codes only
      session.ts            access token, member role from `/me`, redeeming a code
      uploads.ts            quick hash and multipart upload flow
      roles.ts, nav.ts, home.ts, access-code.ts, avatars.ts
      tokens.css            design tokens
    public/
      brand/                logo, favicon, lane-positions/
      avatars/              supplied avatar illustrations
      fonts/                Satoshi files (not yet added; headings fall back to Mona Sans)
    tests/                  node --test: design tokens, Ask, uploads, roles, home, landing
```

Still to come from the steps below: `routers/share.py` and the rest of `vod/` (PhaseTabs, Timeline, EventsRail, NotesPanel) components.

## Data model

Everything the team drops in is a `source`; the pipeline turns each source into `insights`, which are the unit people search, approve and share. All ids are UUIDs; every table has `created_at`. Every table that holds team data has a `team_id`, and every query filters by it.

| Table | Key fields | Notes |
| --- | --- | --- |
| `teams` | name, is\_template, logo\_url | One seeded dev team, at most one template team; each user creates one team from a code |
| `players` | team\_id, ign, role (top, jungle, mid, bot, support) | Placeholder names like "Player Top" |
| `opponents` | team\_id, name, region | Fictional names like "Team Alpha" |
| `events` | team\_id, type (scrim, match, review, one\_on\_one, weekly\_sync), title, opponent\_id, starts\_at, ends\_at, meeting\_url, participant\_player\_ids, gcal\_event\_id | Calendar entries; uploads link to one. Without a title, the type and opponent make one ("Scrim vs Team Alpha") |
| `sources` | team\_id, kind (vod, audio, pdf, image, note, sheet), filename, title, description, tags, storage\_backend (local, r2), object\_key, review\_key, thumbs\_key, poster\_key, mime, size\_bytes, duration\_seconds, quick\_hash (unique per team), upload\_id, status (uploading, queued, processing, ready, stored, failed), stage, error, event\_id, uploaded\_by, uploaded\_by\_user\_id, player\_id | One row per dropped file; stable uploader ID controls analyst access; player\_id is the player it is about; quick\_hash finds files already uploaded |
| `transcripts` | team\_id, source\_id, text, segments (JSON: start, end, text) | Audio and VOD only |
| `insights` | team\_id, source\_id, text, summary, player\_ids, opponent\_id, phase (draft, early, mid, late), topic, vod\_seconds, author (ai, human), status (suggested, approved), visibility (team, staff\_only), embedding vector(384) | The card people see |
| `action_items` | team\_id, insight\_id (empty for tasks added by hand), player\_id, text, due\_date, source (coach, ai), status (suggested, scheduled, in\_progress, completed, dismissed), priority (high, medium, low), kind (message, call, meeting, review, note), event\_id, opponent\_id, source\_id, created\_by | The Home tasks table: action items from debriefs, tasks coaches add, and AI-suggested to-dos (status suggested until a coach approves or dismisses them). Overdue is not stored: due before today and not completed |
| `vod_markers` | team\_id, source\_id, seconds, kind (event, note), label, insight\_id | Dots on the VOD timeline |
| `drafts` | team\_id, series\_id, game, opponent\_id, patch, fearless, our\_side (blue, red), we\_pick\_first, prep (JSON: pools by player, priority, bans), turns (JSON: champion ids in turn order, null for a missed turn), plan (JSON: positions, style, win condition, notes), result (win, loss), version, created\_by, created\_by\_name | One game's draft. Games of a series share series\_id. version goes up with every save, so two coaches can't overwrite each other |
| `team_comps` | team\_id, name, positions (JSON: champion id by role), style, notes, created\_by, created\_by\_name | Line-ups the team plays often, as notes |
| `vod_drawings` | team\_id, source\_id, seconds, label, category (macro, jungle\_pathing, objective\_setup, teamfight, vision, positioning, draft\_execution, other), observation, takeaway, shapes (JSON), version, created\_by, created\_by\_name | Saved drawings on a VOD frame, with optional details. Each shape has an id and its author's id and name, set from the sign-in; positions are fractions of the frame. version goes up with every change |
| `boards` | team\_id, title, shapes (JSON), version, created\_by, created\_by\_name | Blank boards for brainstorming, with the same shapes |
| `glossary_terms` | team\_id, term (unique per team), aliases (list) | Esports dictionary for transcript correction |
| `access_codes` | code\_hash, label, uses, nullable max\_uses, expires\_at, revoked | Only a bcrypt hash is stored; one code can create separate teams for multiple accounts; null max\_uses means unlimited |
| `access_code_claims` | code\_id, unique user\_id, claimed\_at, unique nullable team\_id, redeemed\_at | One claim and at most one team per user; a completed setup counts as a use |
| `redeem_attempts` | user\_id, success | Limits wrong codes to 5 per user in 10 minutes |
| `ask_usage` | team\_id, user\_id, status (pending, used) | One row per Ask Ryze question that needed the AI model. Pending while the model answers, used once it did; a provider failure deletes the pending row. Counted per member per UTC day |
| `ask_turns` | team\_id, user\_id, chat\_id, question, kind (help, tasks, lookup, ai), answer (JSON), scope (player, opponent and file ids) | One answered Ask Ryze question in a member's chat, private to that member. Failed questions are not saved. Each member keeps their latest 200 turns |
| `ask_cache` | team\_id, user\_id, cache\_key (unique per user), answer (JSON), expires\_at | A model answer reused for the same member, question and evidence. Keys are per member, so a cached answer never reaches anyone else |
| `team_members` | user\_id (unique), team\_id, role (head\_coach, coach, analyst, player), display\_name, avatar\_url, player\_id, tour\_done | One team and one server-assigned role per user |
| `team_invites` | team\_id, role, token\_hash, token\_ciphertext, expires\_at, revoked\_at, created\_by | One active link per invited role; expires after 14 days |

Access codes live in the database, not in FastAPI:

- `create_access_codes(count, prefix, last_day, teams_per_code default null)`: run in the Supabase SQL Editor; returns the codes once. Each code can be shared; the optional limit counts completed team setups, not team members.
- `redeem_access_code(code)`: called after anonymous sign-in. It creates or refreshes one claim per user, returns `create`, `setup`, or `member`, and never creates a team itself. A returning account resumes its unfinished setup or opens its team; another account using the same code creates a separate team.
- `clone_template_team(new_team_id)`: copies rows with new ids. Copied sources keep the same object keys, so media is never duplicated.

`POST /teams` copies the template for the user's active claim and creates its `head_coach` membership. `POST /teams/{id}/finish` increments code usage once when onboarding ends. RLS is on for every table with no policies, so the browser reads and writes data only through FastAPI.

Object keys in storage: `sources/{source_id}/original.{ext}`, `vods/{source_id}/review.mp4`, `vods/{source_id}/poster.jpg`. `thumbs_key` is unused: nothing makes timeline previews until the timeline needs them.

Topics are a fixed list to start: laning, vision, objectives, teamfight, rotation, draft, communication, mental.

## Pages, components and API

Each page starts with placeholder content from seed data; a placeholder is any box labelled with what will go there, so the layout is final before the logic is.

### Pages

| Route | Page | Main content |
| --- | --- | --- |
| `/` | Landing | Hero with the AsciiBrain, how it works, demo video, coaches and players, footer |
| `/access` | Access and onboarding | Anonymous sign-in, code, Create team, profile and invite links; each distinct account using a shared code gets its own pre-seeded team |
| `/join/:token` | Join team | Previews the fixed role, collects a profile and, for players, an available roster entry |
| `/app` | Home | Two columns. Main: greeting with a summary of real counts; Up next hero card (next event of any type, participants, Meeting brief, and Join now or Record now); Get started (Upload media, Add action item, Recap, Media; for analysts: Voice note, Recap, Media, Insights; for players: Voice note, My action items, Recap, Watch VODs); Dashboard snapshot (VOD hours processed, insights captured this week, patch changes) or For you for players; tasks to swipe (action items plus AI-suggested to-dos, with filters, views and search). Right: Highlights from the last debrief; this week's schedule; Ask Ryze card |
| `/app/drafting` | Drafting | Team comps on top: line-ups the team plays often, each with a name, a champion per position, a style and notes, kept as notes and not linked to drafts. Below, every saved draft by series. Coaches add and edit both |
| `/app/drafting/[id]` | Draft | One game of a series (up to 5), in three steps. Set up: opponent, patch, side of the map, who picks first (chosen apart from the side) and Fearless. Draft, one page for preparing and drafting: on the left the board, the team's own champion pools per player (carried over from the newest draft), approved draft notes on the opponent and what the newest patch changed; on the right a panel as tall as the screen, with suggestions, priority picks, target bans and the champion search. Once an opponent is chosen, both lists offer champions to add, with reasons: for picks, notes on what we play against them, champions of theirs that are in our pools, and buffed champions in our pools; for bans, notes on what they play and their picks in saved drafts. Nothing is added by itself. The square whose turn it is is solid `--purple` with a softly pulsing ring (a still ring with reduced motion). On wide screens the page fills the window and doesn't scroll: the title, steps, board and panel stay put, the cards under the board scroll in their own area, and the champion list scrolls inside the panel. The board has 20 turns in tournament order (A bans first and picks first: ABABAB bans, ABBAAB picks, BABA bans, BAAB picks), champion search, position filters, Undo; with Fearless, champions either team picked earlier in the series are locked, and bans aren't. Game plan: positions, team style, win condition, notes and result. Suggestions, at most five, each give their reasons: priority picks, pools of positions still open, target bans, approved notes, counts from finished saved drafts, and patch changes as a supporting reason. Records only: no scores and no predictions. Coaches edit; everyone else reads. GRID is not used |
| `/app/vods/[id]` | VOD review | Name, upload date and tags; video player with full screen; phase tabs (Draft, Early, Mid, Late); timeline with event and note markers; events list on the right; Notes panel on the right with saved drawings, and later typed notes with add-note at current time |
| `/app/media` | Media | Everything the team has saved, in four tabs (`?tab=`). VODs: a tile for each uploaded VOD with a still from the video, its length, title, upload date, number of notes, description and tags; a VOD's drawings are inside it, under Notes. Boards: the team's blank boards, with New board. Audio: debriefs and voice notes. Files: PDFs, images, notes and spreadsheets. Audio and Files filter by player and opponent, and Files by type; players see only the ones tagged to them. `?file=<id>` opens a file there: status, tags, event, insights, transcript and linked files. Citations for files other than VODs open it. Players who can't open the file see only its insights shared with the team. The old `/app/whiteboard` and `/app/library` links lead here |
| `/app/media/boards/[id]` | Board | A white 16:9 board with the drawing tools, live for the whole team |
| `/app/players/[id]` | Player | Insights and action items tagged to this player; 1:1 prep view |
| `/app/opponents/[id]` | Opponent | Everything saved about this opponent; prep brief |
| `/app/patches` | Patch changes | Open to every role, from the bubble bar and the Patch changes tile on Home. A picker for the last 5 patches and a link to Riot's full notes. At the top, a summary of icons straight on the page: a column each for Buff (triangle up), Nerf (triangle down) and Adjusted (both) with its counts, champions above items; each icon jumps to its change. "What this means for (team name)": for each changed champion named in the team's insights or drawing notes, a card for your own team or that opponent with advice and the notes it came from. Then champions and items as full-width rows: on the left the name and Buff, Nerf or Adjusted above the picture (champions as a tall portrait with their positions in the corner, the main one first; items as a square icon), then each ability with its old and new values side by side. Only the numbers that changed are marked, `--success-tint` when they help and `--danger-tint` when they hurt (`--blue-tint` when unclear). No descriptions. Search and a filter sit above. Skins and chromas are only listed by name. Other modes and bug fixes are left to the full notes. Pictures are not saved in the project or our storage: `patch_notes` keeps only their addresses on Riot's servers. The Next.js server fetches each one when it is first needed, shrinks it to the size shown and caches the copy for 31 days (`web/next.config.ts`), so artwork Riot replaces at the same address can take that long to change. If a portrait can't be loaded, the square icon shows, then the first letter of the name |
| `/app/insights` | Insights | Review queue of suggested cards; recurring topics; action-item progress per player (open, overdue and done), each opening that player's tasks on Home |
| `/app/settings` | Settings | Glossary editor; speech-to-text engine; integrations (Google Calendar, Discord) as placeholders; storage usage; Members section with invite links: head coaches manage members and reset links, coaches see members and copy links |

### Shared components

- `BubbleBar` (floating navigation), `TopBar` (the header inside the page), `AskPill` (ask or search, chips, results, mic), `AskPanel` (slide-over with the answer, numbered citations and sources list), `AvatarMenu`, `Tour`
- `DropOverlay` (full-page drag target), `ProcessingTray` (per-file stage list)
- `InsightCard` (text, tags, source, timestamp, AI or approved state; Edit and Suggest buttons for coaches. Edit has Save and approve. Suggest asks Ryze what to do about the card)
- `StatTile`, `UpNextCard`, `ScheduleList`, `ActionItemList`, `FolderCard`, `InfoPanel`
- `VodPlayer`, `PhaseTabs`, `Timeline`, `EventsRail`, `NotesPanel`

### API endpoints

Every protected endpoint needs a Supabase access token (`Authorization: Bearer`) and returns only the caller's team data. The API reads the role from `team_members`; `X-Ryze-Role` is not used. `X-Ryze-View-As` (coach, analyst or player) lets a head coach act with that role's access; it is ignored for everyone else, so it can only lower access. The request then acts as that role's demo teammate: a `team_members` row with its own name and picture and no sign-in, added when first needed (`services/demo.py`). Another team's ids return 404. Public invite preview is token-gated; local-storage routes use a signed, expiring URL because video tags and direct uploads cannot send headers. Redeeming a code is a Supabase function, not an endpoint.

| Method and path | Purpose | Stub behaviour |
| --- | --- | --- |
| `GET /health` | Health check | Returns ok |
| `POST /uploads/init` | `{filename, title?, description?, tags?, size_bytes, mime, quick_hash, player_id?}`: creates a source and returns upload\_id, part size (16 MB) and a PUT URL per part; returns the existing source if quick\_hash matches | Same flow; with local storage, part URLs point at the API |
| `POST /uploads/complete` | `{source_id, parts: [{part_number, etag}], process}`: joins parts. With `process` true (the default) it queues processing; only head coaches and coaches may send false to store without processing | Runs stub pipeline |
| `POST /uploads/abort` | `{source_id}`: cancels the upload and marks the source failed. Each time the API starts, it does the same to uploads left unfinished for over a day | Same |
| `PUT /uploads/{id}/parts/{n}` | Receives one part; local storage only | Writes to STORAGE\_DIR |
| `GET /me` | User id, team, one role, display name, avatar, optional player and tour state | From database |
| `PATCH /me/profile` | Display name and uploaded picture or placeholder path | Saves to existing Storage |
| `POST /me/tour` | Remembers the tour was seen | Updates row |
| `POST /teams` | Creates a template copy from the signed-in user's active access-code claim; makes the caller head coach | From database and template |
| `POST /teams/{id}/finish` | Counts the code use once when the head coach leaves onboarding | Updates row |
| `GET /teams/{id}/members` | Lists team members and their server-assigned roles | From database |
| `PATCH /teams/{id}/members/{user_id}` | Head coach changes a member's role; last head coach cannot be demoted | Updates row |
| `DELETE /teams/{id}/members/{user_id}` | Head coach removes a member; last head coach cannot be removed | Deletes row |
| `GET /teams/{id}/invites` | Gets or creates Coach, Analyst and Player links; head coaches and coaches | From database |
| `POST /teams/{id}/invites/{role}/reset` | Revokes and replaces one role link; head coach only | From database |
| `GET /invites/{token}` | Public token-gated team and role preview | From database |
| `POST /invites/{token}/redeem` | Joins with the invite's role and saves a profile; player links require a free roster entry | From database |
| `GET /files/{key}` | Serves a stored file with range support; local storage only | Reads from STORAGE\_DIR |
| `GET /storage/usage` | Total bytes stored, the 10 GB limit and the 80% warning | Size of the local folder |
| `GET /champions` | Champion ids, names and positions, and the version for picture addresses | Saved in `api/app/data/champions.json`; `uv run python -m scripts.update_champions` refreshes it |
| `GET /drafts`, `POST /drafts`, `GET/PATCH/DELETE /drafts/{id}` | The team's drafts. POST `{after}` adds the next game of a series. PATCH needs the version last read (409 if it changed). Coaches only, except reading | From database |
| `GET/POST /team-comps`, `PATCH/DELETE /team-comps/{id}` | The team's usual line-ups, at most 30. Coaches only, except reading | From database |
| `GET /drafts/{id}/context` | For suggestions: how often this opponent picked and banned each champion in finished saved drafts, approved notes that say they or we play it, and its change in the newest patch | From database |
| `GET /sources` | List sources, newest first; filter by kind, status, player, opponent and topic; kind can be given more than once. Player, opponent and topic also match through the insights the caller may see. Players get only files tagged to them | From database |
| `GET /sources/{id}` | One source with transcript, the insights the caller may see, its event, and up to 5 other files from that event | From database |
| `GET /sources/{id}/progress` | Server-Sent Events: `{status, stage, error}` now and at each change, ending at ready, stored or failed. Read with fetch, since EventSource cannot send the sign-in headers | Stub stages take about `STUB_STAGE_SECONDS` (1.5) each |
| `POST /sources/{id}/process` | Coach only: process a stored file, or try a failed one again | Runs stub pipeline |
| `GET /insights` | List insights with their file's name and kind; filter by player, opponent, source, topic, status. Players get approved, team-visible ones only | From database |
| `PATCH /insights/{id}` | Head coaches and coaches: edit text or tags, approve (Undo sets an AI card back to suggested). Only the fields sent change; there is no reject | Updates row |
| `GET /players`, `GET /opponents` | The team's roster and opponents for the bubble bar popovers | From database |
| `POST /ask/retrieve` | Called only by the Next.js Ask route: `{filters, cache_scope?, chat_id?, history?, insight_id?}` in. With insight\_id (404 unless the caller may see it), that card comes first, then records about its player or opponent. With chat_id, a question naming no player, opponent or file carries on with the chat's; with history, the chat's last 3 turns come back for the model. Recognises player and opponent names in the question, resolves the latest file of a kind, ranks by keyword matches and returns at most 10 permission-visible records with server-owned citation IDs, whether the match is strong, what it resolved, the member's AI quota, and any cached answer with its cache key | From database |
| `GET /ask/quota` | The member's AI questions today: used, limit, remaining and the UTC reset time | From database |
| `POST /ask/quota/claim` | Reserves one AI question before the model call; `claim_id` is null when none are left | From database |
| `POST /ask/quota/{claim_id}/confirm`, `.../release` | Counts the reserved question once the model answered, or gives it back when the provider failed | From database |
| `GET /ask/chat` | The member's latest chat, up to 50 turns, oldest first; only their own | From database |
| `POST /ask/chat/turns` | Called by the Next.js Ask route: saves an answered question with its chat id, kind, answer and scope; trims the member's turns to the latest 200 | From database |
| `PUT /ask/cache/{cache_key}` | Keeps a model answer for this member for `ASK_CACHE_MINUTES` | From database |
| `GET /search?q=` | Keyword search for the Ask Ryze pill: players, opponents, files and insights the caller may see, and drawings and boards, up to 5 each | From database |
| `GET /api/ask` (Next.js) | Checks the member through FastAPI. Returns the member's AI questions today; for head coaches and coaches also the models in order and the requests made today with the OpenRouter key. Never returns the key or spending details | Reports the local stub, with no AI limit |
| `POST /api/ask` (Next.js) | Takes `{question, chat_id?, insight_id?}`; insight\_id comes from Suggest and always asks the model for next steps. Reads the question locally, then: help with examples, or one `/ask/retrieve` call (which also checks the session). Tasks and lookups are answered from the records. AI questions use a cached answer if there is one, otherwise reserve an AI question and make one OpenRouter request (one more if the reply is unusable), validating the answer and its citations. AI follow-ups may include up to three recent questions and shortened answers from the member's chat as context. Saves the answered turn to the chat. Returns `answered_by` (model, records, cache or help), the model, any notice (AI limit reached, weak match), the AI quota and the chat id | `StubAskAI` answers AI questions from the retrieved evidence without using the AI limit |
| `GET /vods/{id}/playback` | Presigned URL (1 hour) for the review copy, or the original without one | URL of the local file |
| `GET /vods` | The team's VODs, newest first, for every role, each with a signed link to its saved thumbnail. A VOD without one gets it made in the background, once | From database |
| `GET /drawings?vod_id=` | Saved drawings: one VOD's in time order, or the team's newest first | From database |
| `POST /vods/{id}/drawings` | `{seconds, label?, shape}`: starts a drawing with its first shape | Creates row |
| `GET /boards`, `POST /boards` | List blank boards, or make one (`{name?}`) | From database |
| `GET`, `PATCH`, `DELETE /drawings/{id}` and `/boards/{id}` | Open, rename (`{name}`) or delete. Anyone renames; the creator, head coaches and coaches delete | From database |
| `PATCH /drawings/{id}/details` | `{name?, category?, observation?, takeaway?}`: changes only the fields sent; null empties one. The creator, head coaches and coaches edit | Updates row |
| `POST /drawings/{id}/shapes`, `DELETE .../shapes/{shape_id}`, and the same for boards | Add or erase one shape. Everyone draws; members erase their own shapes, head coaches and coaches any. At most 300 shapes | Updates row |
| `PATCH /drawings/{id}/shapes/{shape_id}`, and the same for boards | Move a shape (`{x, y}` of its anchor), kept inside the frame. Everyone moves any shape; its author stays the same | Updates row |
| `POST /boards/{id}/images`, `GET .../images/{shape_id}` | Add a pasted picture (file, id, x, y, w, h), or get a link to it that lasts an hour. Erasing it or deleting the board removes the file | Storage and row |
| `GET /drawings/{id}/live`, `GET /boards/{id}/live` | Server-Sent Events: the whole drawing, then each change (`added`, `moved`, `removed`, `renamed`, `details`, `deleted`). Rechecks the database every 15 seconds, for changes made in another API process and members who were removed | From database |
| `GET /vods/{id}/markers` | Event and note markers for the timeline | Seeded markers |
| `POST /vods/{id}/notes` | Add a note at a timestamp | Creates human insight and marker |
| `GET /stats/home?today=` | Greeting counts (due today, open action items, to review), the snapshot with last week's numbers (coaches), For you (players), Highlights from the latest debrief, and the latest VOD | From database; patch changes count the champions changed by the newest patch, against the one before |
| `GET /patches` | The last 5 patches, and whether new ones are being read now | From database. Riot has no API for patch notes, so `services/patch_notes.py` reads its public news pages in the background. There is no scheduled job: when the API starts or someone opens Home or the page, it checks if the last check was over a day ago, so on a day nobody does, nothing is read until the next visit. A check saves patches Ryze doesn't have to `patch_notes` and reads the newest one again, since Riot edits it after release. After a failure, saved patches stay and it tries again on a visit at least an hour later. Champion positions come from Riot's game client data, published by CommunityDragon, and known ones stay if that can't be read. `PATCH_NOTES_ENABLED=false` turns it off |
| `GET /patches/{version}` | Changed champions and items, skins and chromas, and the impact on the caller's team and opponents | From database. Impact uses only insights the caller may see and drawing notes; `PatchAnalyst` writes the advice, with fixed wording until Step 9 (TODO: a real model). Ryze has no champion pools, so a champion must be named in a note |
| `GET /calendar/upcoming?start=&days=7` | Up next (an event in progress counts), the events from start for the given days with opponent and participants, and whether a calendar is connected | Seeded events (Google Calendar later) |
| `POST /events` | Coach only: add an event (type, title, times, opponent, meeting link, participants) | Creates row |
| `GET /events/{id}/brief` | Meeting brief: approved notes about the event's opponent, or about its participants when it has none | From database |
| `GET /tasks?view=&status=&open_only=&player_id=&q=&limit=&today=` | Tasks: view is all, mine, ai (suggested) or overdue. Suggestions first, completed last; open_only leaves completed out. Players get only their own and never unapproved suggestions; dismissed tasks never show | From database |
| `POST /tasks` | Coach only: add an action item | Creates row |
| `PATCH /tasks/{id}` | Edit text, player, due date, priority, type or status. Approve sets scheduled; Remove sets dismissed. Undo sets the old status again, so coaches can bring back a removed task, and AI ones can return to suggested. Players may only move their own tasks between scheduled, in progress and completed | Updates row |
| `POST /share/discord` | Post an insight card to a Discord webhook | Logs the payload |

Citation shape returned by `POST /api/ask`: `{ kind, insight_id?, action_item_id?, source_id?, source_kind?, label, vod_seconds? }`; citation IDs from the model are validated against retrieved records. A drawing is a `source` whose citation ID is `drawing:<id>`; a board is one with `board:<id>`, source\_kind `board` and no source\_id. An optional scope selects one virtual Library folder or one accessible file. No folder table is added.

### Shared rules (CLAUDE.md and .junie/guidelines.md)

Both files hold the same text, so the two agents follow the same rules.

```
# Ryze rules
- docs/BRIEF.md is the source of truth for scope, design, stack, data model, pages and API. Read it before every step.
- Work only on the step you are given. Plan first, list files to create or change, wait for approval.
- Every AI service (Transcriber, LLM, Embedder, OCR in the API; AskAI in the Next.js server) has an interface and a Stub, selected by USE_STUBS (default true).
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

Eleven steps take Ryze from an empty folder to a demo-ready skeleton; steps 1 to 8 use stubs only, step 9 swaps in real AI. Each heading names the agent for that step. For Claude Code steps, paste the prompt as written; for Junie steps, paste the starting prompt for Junie (above) with the step number. Check the step's list before committing.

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
Step 3. Build the processing pipeline with stubs. services/: Transcriber, LLM, Embedder, OCR as abstract interfaces plus Stub implementations (stub transcript with timed segments, stub LLM that returns 3 insight cards with tags, stub embeddings of 384 random-but-seeded floats, stub OCR text). pipeline/stages.py: detect_kind (reuse app/media_types.py), prepare_media (below), extract (16 kHz mono audio for vod/audio, pypdf for pdf, csv and openpyxl for csv/xlsx, raw text for md/txt, OCR for images), transcribe, correct_with_glossary, split_into_insights, tag, embed, save. pipeline/runner.py runs stages in a FastAPI background task, updates sources.status and stage, and publishes progress events. Uploads already exist (/uploads/init, /complete, /abort, see services/storage.py): start the pipeline from POST /uploads/complete. Implement GET /sources, GET /sources/{id}, and GET /sources/{id}/progress as Server-Sent Events. Failures set status=failed with an error message. Add tests for each stage using stubs and LocalStorage.

Media processing (prepare_media), in a temp folder that is always deleted, including on failure:
- Get the original through the Storage interface: download it from R2, or read it directly with LocalStorage.
- Save duration_seconds from ffprobe for VODs and audio.
- VODs that browsers already play well (H.264 8-bit 4:2:0 and AAC, up to 720p, 30 fps and 5 Mbps, with regular keyframes) are not encoded: an MP4 is played as it is, without a review copy, and other files are remuxed to MP4 (-c copy, +faststart) as review.mp4. When unsure, encode.
- Other VODs: make a 720p30 review copy (H.264 CRF 23, -preset veryfast, AAC 128k, +faststart), upload it to vods/{id}/review.mp4 and set review_key. Only if this encode fails, remux the original to MP4 (-c copy, +faststart) and upload that as review.mp4 instead.
- Process one VOD or recording at a time; the others stay queued. Documents and images don't wait.
- VODs: just after upload, processed or not, save one still (640px wide, a fifth of the way in) to vods/{id}/poster.jpg and set poster_key.
- VODs and audio: extract 16 kHz mono audio for speech-to-text. It stays in the temp folder only.
```

- [ ] Uploading each file type through `/uploads/init` and `/uploads/complete` ends in status `ready` with insights created
- [ ] A VOD gets a thumbnail, and a review copy unless it is already a browser-ready MP4, and no temp files are left behind
- [ ] Progress stream shows each stage in order
- [ ] A corrupt file ends in `failed` with a readable error

Built (with stubs):

- `app/services/`: `Transcriber`, `LLM`, `Embedder` and `OCR` interfaces with stubs, chosen by `USE_STUBS`. With stubs each stage pauses about `STUB_STAGE_SECONDS` so progress is visible.
- `app/pipeline/`: `stages.py` (detect_kind, prepare_media, extract, transcribe, correct_with_glossary, split_into_insights, tag, embed, save), `runner.py` (background runs, one video or recording at a time, status and stage saved at each step, readable errors, temp folder always removed) and `progress.py` (events for progress streams).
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
- **Part C, template team, roles and limits (built):** the "Ryze Demo" template team in `api/template/data`, built by `scripts/build_template.py`, with media added later in `api/template/media`; copies move their dates forward. The access flow creates a team, sets up the head-coach profile and offers Coach, Analyst and Player invite links. `/join/:token` fixes each invitee's role; Settings → Members is for head coaches, who manage members and reset links, and coaches, who can copy links. There is no role picker. A head coach can look at the app as another role ("View as"). Permissions live in `app/permissions.py`; roles come from `team_members`, not request headers. Uploads allow 500 MB per file and 2 GB per team; analysts and players can upload only audio, images and notes, with player uploads tagged to themselves. `GET /me` and `POST /me/tour` serve the profile and tour.

Checks:

- [ ] A shared code creates a separate, pre-seeded team for each distinct anonymous account
- [ ] A wrong code shows a friendly error, and the sixth try in 10 minutes is refused
- [ ] Opening `/app` signed out leads to `/access`
- [ ] Re-entering a code resumes the same account's unfinished setup; only Continue or Skip on the invite card counts a completed setup
- [ ] The API ignores a forged `X-Ryze-Role` header and uses the role from `team_members`
- [ ] `uv run pytest` passes, including the access code and team scoping tests

### Step 5: Home dashboard (done)

```
Step 5. Implement GET /stats/home, GET /calendar/upcoming, POST /events, GET /events/{id}/brief, GET /tasks, POST /tasks and PATCH /tasks/{id} from seed data, with events gaining title, meeting_url and participant_player_ids, and action_items working as tasks (source, status, priority, kind and what they relate to). Build the two-column Home page from the brief: greeting with a summary of real counts; the Up next hero card on solid --purple-strong with a slow ASCII wave (the AsciiBrain renderer in compact mode, still with reduced motion), participants as an avatar stack, Meeting brief, and Join now or Record now (an in-room recording that goes into the drop zone pipeline); Get started action cards; Dashboard snapshot tiles with change badges (For you for players); the tasks table with Show filters, views (All tasks, My tasks, AI suggested, Overdue), search, status and priority pills, a checkbox per row, Approve and Dismiss on AI suggestions, 5 rows and View all tasks. Right column: Highlights from the latest debrief, this week's schedule with a bar per event type, and the sticky Ask Ryze card. Seed a Weekly sync and AI-suggested to-dos in the template team. Loading skeletons, and one-line empty states with one action.
```

- [x] Home shows seeded data and matches the two-column layout at 1440px, 1280px and below 1024px
- [x] Approving an AI suggestion, finishing a task and removing one by swiping persist after reload
- [x] No gradients outside supplied avatar art, Ask Ryze's shimmering progress text and the colour picker; every colour pairing passes `npm test`
- [x] Ticking an action item persists after reload

### Step 6: Drop zone and processing tray (done; mixed-file processing deferred)

```
Step 6. Build DropOverlay: dragging files anywhere in the app shows a full-page overlay; dropping uploads them with the flow below. Also open a file picker from the Drop files button. Build ProcessingTray (bottom left or as a panel): one row per file with name, kind icon, and the current stage from the SSE progress stream (Uploading, Transcribing, Reading, Tagging, Ready, Failed), with the upload percentage while uploading. When a file is ready, show a toast with a link to its new insights and refresh the relevant queries. Head coaches and coaches choose per drop whether files are processed (transcribed, read and tagged) or stored only; analysts' and players' files are always processed. Follow progress with GET /sources/{id}/progress read through fetch. Map stages to labels: queued (uploaded, waiting for the pipeline) is Queued; prepare_media and transcribe are Transcribing; detect_kind and extract are Reading; correct_with_glossary, split_into_insights, tag, embed and save are Tagging.

Upload flow (lib/uploads.ts), the same for local storage and R2:
- Compute quick_hash in the browser: SHA-256, in lowercase hex, of the file size as a decimal string, then the first 8 MB, then the last 8 MB (the two overlap for small files).
- POST /uploads/init. If it returns duplicate=true, show the existing source and upload nothing.
- PUT each 16 MB part straight to its URL, 4 in parallel, retrying a failed part up to 3 times. Keep each response's ETag header.
- POST /uploads/complete with the part numbers and ETags. If a part fails every retry or the user cancels, POST /uploads/abort.
```

- [x] The tray shows upload percentage, and dropping the same file again reuses the existing source
- [x] New insights appear in the app without a manual refresh
- [x] A head coach or coach can drop a file as Store only; analysts and players are never offered that choice

Deferred follow-up: implement and verify simultaneous processing of three different file types through to Ready; this is intentionally scheduled after Ask Ryze.

### Step 7: VOD review screen 

```
Step 7. Build /app/vods/[id] as the light screen from the brief. VodPlayer uses an HTML video element playing the URL from GET /vods/{id}/playback; fetch a new URL if it expires. PhaseTabs (Draft, Early 0-14, Mid 14-25, Late 25+) seek the video. Timeline under the player shows GRID event markers in pale lavender and note markers in purple from GET /vods/{id}/markers, with a playhead; clicking a marker seeks. EventsRail on the right lists events in order with win or loss colouring. NotesPanel lists insights for this VOD sorted by time; Add note captures the current time and calls POST /vods/{id}/notes. Support ?t=seconds in the URL to start at a timestamp. Show timestamps in JetBrains Mono.
```

- [ ] Clicking a marker, an event or a note seeks the video
- [ ] `/app/vods/<id>?t=860` opens at 14:20
- [ ] A new note appears as a marker immediately

### Step 8: Library (now Media), insights, players, opponents and Ask Ryze

```
Step 8. Build Library with FolderCards and an InfoPanel, and folder pages with a filterable source list. Build InsightCard with the AI state (grey text, Approve and Edit buttons) and approved state; wire PATCH /insights/{id}. Build /app/insights with the review queue of suggested cards. Build player and opponent pages from GET /insights filters, with a prep view. AskPill and AskPanel use the same-origin Next.js POST /api/ask route; the Next.js server derives bounded filters locally, and the FastAPI POST /ask/retrieve endpoint returns only the signed-in member's authorized evidence. OpenRouter makes one grounded answer request after retrieval. Point the non-VOD citations and search results at the source pages built here.
```

Built: prep views use saved records, not AI-written text: approved insights grouped by topic, the next event, and action items for players. Cards have Edit and Suggest; approving is Save and approve inside Edit, with Undo. Suggest opens Ask Ryze and asks what to do about the card, using one AI question: the card is always the first record, then records about its player (when it names one) or its opponent, and the answer may give up to three next steps worded as suggestions. Recurring topics on the Insights page counts the newest 200 insights by topic, the most common first, or says "No topics came up yet".

- [ ] Approving a card changes its style and removes it from the queue
- [ ] Asking any question shows an answer with working citations
- [ ] This completes the demo loop with stubs: drop, cards, ask, jump to timestamp

### Step 9: Real AI services 

```
Step 9. Add real implementations behind the existing interfaces, selected when USE_STUBS=false: SherpaTranscriber using sherpa-onnx with an English Parakeet model (download script for Mac and Windows into api/models/, chunk long audio with ffmpeg); OpenRouterLLM using OPENROUTER_MODEL with JSON-schema prompts for split_into_insights and tag; FastEmbedEmbedder with a 384-dimension model; OpenRouterOCR using a vision model for notebook photos. Implement glossary correction with fuzzy matching of aliases. **Ask Ryze first slice (implemented):** the Next.js server owns the `AskAI` stub and OpenRouter provider, using the official `@openrouter/sdk`; set `USE_STUBS=false`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL=google/gemma-4-31b-it:free` and `OPENROUTER_FALLBACK_MODELS=google/gemma-4-26b-a4b-it:free,z-ai/glm-5.3:free,nvidia/nemotron-3.5-super-vl:free` in `web/.env.local` (up to 5 fallbacks, spread across providers; OpenRouter takes 3 models a request, so later ones are tried in a second request only when the first group is rate-limited or down) (never expose the key with a `NEXT_PUBLIC_` prefix). The server derives bounded filters locally, calls the single authenticated FastAPI `retrieve()` endpoint, and sends only returned, permission-filtered evidence to OpenRouter for one grounded answer request. Responses use JSON mode when supported, are validated with Zod, are written as a paragraph with record numbers in it, which the server splits into cited passages (`web/lib/ask-prose.ts`), leaving out sentences without a citation and anything past 5 sentences, and accept citations only when their IDs belong to retrieved records; provider errors do not fall back to fabricated answers. Reasoning is off by default (`OPENROUTER_REASONING_ENABLED=false`) and is switched off explicitly for known reasoning models, since some free models reason by default. The answer request allows 4096 completion tokens and times out after 45 seconds; an unusable reply (broken JSON or no citations) is asked for once more; each record sent to the model is cut to 1,200 characters. Citation IDs are validated as GUIDs, not RFC UUIDs, because `clone_template_team` copies ids as `md5(...)::uuid`. Server logs record only the failure stage, code, HTTP status, provider name, limit source and finish reason. Private reasoning details are never returned to the browser; capabilities are enabled only for models with verified support. Insights use keyword search and tasks use current database fields with validated status/date/player filters; optional folder scopes use virtual Library metadata and file scopes resolve only accessible files. The info popover fetches current-key quota metadata for display only; it does not block or preflight an Ask. Semantic vector ranking and re-embedding stub-created records remain deferred until a real Embedder is integrated. Continue implementing the pipeline services above while keeping stubs working for tests.
```

- [ ] A real 2-minute recorded debrief becomes correct-looking cards
- [ ] Champion and player names are spelled right after glossary correction
- [ ] Ask Ryze answers cite real insights, and says when it does not know (live OpenRouter verification pending)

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
