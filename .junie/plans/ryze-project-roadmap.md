---
sessionId: session-261213-013244-oqkv
---

# Design requirements

### Scope
Revamp the existing frontend design system and branding before resuming the roadmap below. Replace lime and AI gradients with the supplied purple and blue palette, retain the current typography, radii, layouts and dark VOD screen, and do not implement unfinished product features.

- Use `web/public/brand/ryze-horizontal.svg` in the sidebar and `web/public/brand/favicon.svg` as the browser icon.
- Define `--primary: #5A55ED`, `--primary-strong: #3E3085`, `--primary-soft: #9AA0F8`, `--primary-tint: #DADFFC`, `--bg: #F8F9FD`, `--blue: #77ACF8`, `--blue-soft: #9BCAF8`, and `--blue-tint: #C3DDF8`. Keep white cards, `#111111` text, and existing green/red exclusively for wins/losses.
- Main actions and links use primary; hover/pressed actions use primary-strong. Selected navigation, chips, badges and AI suggestions use primary-tint; blue shades serve AI/data surfaces. In the future VOD timeline, GRID markers are blue and note markers purple.
- White text is allowed only on primary or primary-strong; text on the soft purple, tint and blue surfaces must use primary-strong. Check applicable WCAG AA text and non-text contrast, including focus and selected states.

# Design implementation

### Approach
`web/app/globals.css` uses Tailwind 4 `@theme inline`; there is no separate Tailwind config. Centralize the named values in `web/lib/tokens.css` and expose semantic utilities in that existing theme mapping. Replace the gradient utility and lime/live mappings rather than maintaining legacy aliases. Preserve the dark VOD backgrounds and neutral text while making purple action tokens consistent across themes.

Use the supplied SVGs unchanged: the horizontal artwork already has a purple wordmark and a white mark on purple. Configure the SVG favicon in Next metadata and remove the competing default `favicon.ico` so browsers resolve the new icon consistently. Retain an accessible home-link name for the sidebar logo.

Use primary-tint with primary-strong for both top-level and nested selected nav items and badges; primary-strong text on blue-tint for the existing AI panel. Default buttons use primary/white and solid primary-strong on hover and press. Use a sufficiently contrasting primary focus indicator on light surfaces and primary-soft on dark surfaces, with an additional contrasting outline where needed. Map destructive/invalid styling away from red while retaining accessible text, icon or state cues.

`#3E3085` on `#9AA0F8` is only 4.45:1, so do not place normal-sized text on primary-soft; use it for non-text accents on dark surfaces or with a separate contrasting indicator. It is also only 2.28:1 against the page background, so it cannot be the sole visible active border there. Do not rely on opacity-mixed hover or focus colours without checking their rendered contrast. These constraints preserve the exact requested values without claiming a failing pairing meets AA.

Update `docs/BRIEF.md` as the project's design source of truth: replace conflicting lime, black-button and gradient guidance, including the later Home step's gradient instruction, with the approved palette and VOD marker rules. The unfinished timeline remains a placeholder; its marker colours are a contract for the later VOD step, not new functionality in this revamp.

### Files
- Modify `docs/BRIEF.md` for the revised design specification.
- Modify `web/lib/tokens.css` and `web/app/globals.css` for light/dark tokens, Tailwind semantic colours and solid AI surfaces.
- Modify `web/app/layout.tsx` and remove `web/app/favicon.ico`; reference the existing, unchanged files under `web/public/brand/`.
- Modify `web/components/shell/Sidebar.tsx`, `web/app/(dashboard)/page.tsx`, and `web/app/(dashboard)/vods/[id]/page.tsx` for branding, selected states and the existing AI/dark placeholders.
- Modify `web/components/ui/button.tsx`, `web/components/ui/badge.tsx`, `web/components/ui/input.tsx`, `web/components/ui/input-group.tsx`, and `web/components/ui/textarea.tsx` for shared hover, focus and invalid-state styling.
- Add `web/tests/design-tokens.test.mjs` using Node's built-in test runner for palette and contrast regression checks. `web/components/StorageUsage.tsx` and `web/components/shell/TopBar.tsx` inherit their primary colour through the theme and need no direct change unless verification exposes a contrast issue.

# Design verification

- Run `node --test tests/design-tokens.test.mjs`, `npm run lint`, and `npm run build` from `web/`; check exact tokens, prohibited legacy lime/gradient values and the specified foreground/background contrast ratios.
- Start the app using the documented web command and check the home and VOD routes, responsive shell, active top-level/nested navigation, focus/hover/pressed states, AI surface, dark VOD tabs and logo. Confirm the served icon metadata points to the supplied SVG and no default favicon takes precedence. Use browser automation if available for rendered contrast and interaction checks; report any checks that cannot be performed.
- Verify green/red are reserved for win/loss, no white text appears on light purple/blue, no normal text uses the failing primary-soft pairing, and light/dark focus and active indicators are distinguishable. Inactive disabled controls are assessed under WCAG's disabled-control exception.

# Current state

### Context
`docs/BRIEF.md` is the source of truth. No `junie.md` was found; `.junie/guidelines.md` and `CLAUDE.md` contain the shared rules. The MVP is the complete stubbed loop: upload → insight cards → cited answer → VOD timestamp.

### Observed status
- Steps 1–2: infrastructure, FastAPI models, migrations and seed fixtures exist; Supabase configuration, seed contents and acceptance checks were not verified.
- Step 3: not implemented: `api/app/routers/uploads.py` leaves completed uploads queued; there are no pipeline or AI service modules.
- Step 4: shell, route placeholders, design system and typed API client exist ahead of Step 3; full acceptance remains unverified.
- Steps 5–11: core features remain; `web/app/(dashboard)/page.tsx`, `vods/[id]/page.tsx`, `insights/page.tsx` and much of settings are placeholders. VOD playback, uploads, storage usage, and API-backed player/opponent navigation already have partial support.

The earlier roadmap review ran no tests or services. Defer Step 3 until after the requested design revamp, then confirm Step 4 acceptance before Step 5. The following roadmap is retained for later and is not approval to implement any product step.

# Roadmap

### Steps and how to proceed
The owners below are assigned by the brief. Paths are anticipated areas, not an approved change list; each selected step needs its own concrete file list and approval.

1. **Infrastructure — Claude Code; present, verify.** Check `.env.example`, `README.md`, Supabase session-pooler connectivity and pgvector. Verify setup works on Mac and Windows.
2. **Backend and seed — Claude Code; present, verify.** Check `api/app/models.py`, `api/alembic/`, `api/seed/` and `api/tests/`. Run migrations, seed and tests; confirm the specified rows and `/health`.
3. **Stub processing pipeline — Claude Code; missing.** Add the four interface/stub pairs under `api/app/services/`, processing stages and runner under `api/app/pipeline/`, and sources/progress routes. Connect `api/app/routers/uploads.py` to background processing; use existing `media_types.py` and storage abstraction. Verify supported formats, VOD derivatives and cleanup, ordered progress, and readable failures.
4. **Frontend shell — Claude Code; present, verify.** Check `web/app/`, `web/components/shell/`, `web/lib/api.ts` and design tokens against the revised brief. Verify every route, fonts, updated colours and Cmd/Ctrl+K.
5. **Home dashboard — Junie; placeholder.** Add home stats/calendar and action-item updates in `api/app/routers/`; connect `web/app/(dashboard)/page.tsx` and reusable cards through `web/lib/api.ts`. Verify seeded content, loading/empty states and checkbox persistence.
6. **Drop zone and processing tray — Claude Code; missing.** Add shell components and `web/lib/uploads.ts`; use existing multipart upload endpoints and Step 3 progress SSE. Verify hashing/deduplication, 16 MB parts with retries, cancellation, progress and refreshed insights.
7. **VOD review — Junie; placeholder with playback endpoint.** Extend `api/app/routers/vods.py` with markers and notes; implement `web/app/(dashboard)/vods/[id]/page.tsx` and `web/components/vod/`. Verify marker/event/note seeking, `?t=860`, playback URL refresh and immediate new markers.
8. **Library, insights and Ask — Claude Code; placeholders.** Add source/insight APIs and stub `/ask`; implement Library, player/opponent and insight pages plus cards and Ask UI under `web/app/` and `web/components/`. Verify approval and citation navigation, completing the stubbed demo loop.
9. **Real AI — Junie; missing.** Extend Step 3 service interfaces with Parakeet, OpenRouter and FastEmbed implementations and glossary correction; replace the Ask stub with scoped retrieval and cited answers. Verify a short debrief, glossary spelling and a no-relevant-insight response while preserving stubs.
10. **Integrations — Junie; mostly placeholders.** Implement the brief’s settings controls, glossary editor and Discord sharing across settings, API routes and insight cards; Google Calendar remains feature-flagged/optional. Verify webhook sharing and glossary edits affecting the next transcription.
11. **Demo polish — Claude Code; pending.** Update `api/seed/data/`, missing UI states, root scripts and `README.md`; verify both target widths, cross-platform startup and the three-minute demo three consecutive times.

### Rules for every selected step
Read the brief again; plan and list exact files; wait for approval; implement only that step; keep the app runnable. Preserve `USE_STUBS=true` by default, the specified design system, fictional names and cross-platform support. Finish with what was built, how to run it and how to verify it.

# Run and verify

### Existing setup
Follow `README.md` for prerequisites, `.env`, Supabase and pgvector. From `api/`, run `uv sync`, `uv run alembic upgrade head`, `uv run python -m seed.seed`, then `uv run uvicorn app.main:app --reload`. Seeding clears and reloads seed data; use an appropriate database.

From `web/`, run `npm install` and `npm run dev`. Open `http://localhost:3000`; check `http://localhost:8000/health`.

### Checks
Run `uv run pytest` in `api/`, and `npm run lint` plus `npm run build` in `web/`. Database-dependent tests can be skipped if `DATABASE_URL` is unset; these commands were not run during this review.

# Delivery Steps

### ✓ Step 1: Establish accessible palette and shared controls
The documented design system and shared controls use the new purple-and-blue palette without lime or gradients.

- Update `docs/BRIEF.md`, `web/lib/tokens.css` and the Tailwind 4 mapping in `web/app/globals.css` with the exact requested tokens and VOD marker guidance.
- Replace the home AI gradient with blue-tint and primary-strong text in `web/app/(dashboard)/page.tsx` when removing the gradient utility, keeping the application buildable.
- Update shared button, badge, input, input-group and textarea styles for solid hover/pressed states, accessible focus and non-red invalid/destructive states.
- Add `web/tests/design-tokens.test.mjs` to assert token values and contrast, including the primary-soft exception; run the test and lint.

### * Step 2: Apply branding and selected navigation
The sidebar displays the supplied logo and the browser uses the supplied SVG favicon.

- Replace the lime-dot wordmark and restyle selected top-level and nested links in `web/components/shell/Sidebar.tsx`.
- Set icon metadata in `web/app/layout.tsx` and remove `web/app/favicon.ico`, leaving the source SVGs unchanged.
- Verify logo accessibility, active navigation, icon resolution and focus contrast.

###   Step 3: Apply and verify dark VOD treatments
The VOD placeholder follows the new palette while its future functionality remains unchanged.

- Update the existing VOD phase selection in `web/app/(dashboard)/vods/[id]/page.tsx`; retain the dark screen and do not implement a timeline.
- Check the home AI surface, theme-inherited storage bar and avatar, rendered palette pairings, and green/red usage.
- Run the Node test, `npm run lint` and `npm run build`; check both light and dark states and report any unavailable visual checks.