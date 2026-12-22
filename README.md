# Ryze

A team knowledge tool for League of Legends coaching staff. Ryze turns VODs, debrief audio, notes, spreadsheets and notebook photos into searchable insight cards.

See [docs/BRIEF.md](docs/BRIEF.md) for the project's scope, design, stack, data model, pages and API.

## Repository

- `api/` — FastAPI backend and processing pipeline
- `web/` — Next.js frontend
- `docs/BRIEF.md` — project brief and source of truth

## Prerequisites

- `uv` and Python 3.12 for the API
- Node.js 22 or newer and npm for the web app
- `ffmpeg` for audio and video processing
- PostgreSQL 16 with `pgvector` for database-backed use (the hosted demo uses Supabase)
- Cloudflare R2 is optional; local file storage is available for development
