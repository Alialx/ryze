# Ryze

A team knowledge tool for League of Legends coaching staff. Drop in any file (VODs, debrief audio, notes, spreadsheets, notebook photos), and AI splits it into tagged insight cards that anyone on the team can search by asking a question.

Drop it in, ask it anything. Stop asking whoever wrote it. Ask Ryze.

The full brief (scope, design, stack, data model, pages and API) is in [docs/BRIEF.md](docs/BRIEF.md).

## Repo layout

```
api/                 FastAPI backend and processing pipeline (Python)
web/                 Next.js frontend (TypeScript)
docs/BRIEF.md        project brief, the source of truth
.env.example         environment variables to copy into .env
```

The database is a hosted Supabase project (Postgres with pgvector), so nothing database-related runs on your machine.

## Prerequisites

| Tool | Why | Version |
| --- | --- | --- |
| uv | Python and package manager for the API | Current |
| Node.js | Runs the web app | 20 or newer |
| ffmpeg | Extracts and splits audio from VODs and recordings | Current |

### Mac

Install [Homebrew](https://brew.sh) first if you don't have it, then:

```bash
brew install uv node@20 ffmpeg
```

If `node -v` doesn't show 20 or newer, run `brew link --overwrite node@20`.

### Windows

In PowerShell:

```powershell
winget install -e --id astral-sh.uv
winget install -e --id OpenJS.NodeJS.LTS
winget install -e --id Gyan.FFmpeg
```

Restart PowerShell after installing so the new commands are on your PATH.

### Check the tools

These work on both Mac and Windows:

```
uv --version
node -v
ffmpeg -version
```

## Database (Supabase)

1. Sign in at [supabase.com](https://supabase.com) and create a new project on the free plan. Pick the **Singapore** region and save the database password somewhere safe.
2. In the project, open **Database > Extensions**, search for `vector` and enable it.
3. Click **Connect** at the top of the project and choose **Session pooler**. Don't use the Direct connection: it is IPv6-only on the free plan and won't connect from most networks.
4. Copy the environment file.

   Mac:
   ```bash
   cp .env.example .env
   ```
   Windows (PowerShell):
   ```powershell
   Copy-Item .env.example .env
   ```

5. Put the Session pooler string into `.env` as `DATABASE_URL`, in this format:

   ```
   DATABASE_URL=postgresql+psycopg://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
   ```

   Supabase gives you a string starting with `postgresql://`. Change that to `postgresql+psycopg://` (the API uses the psycopg 3 driver), replace `[YOUR-PASSWORD]` with your database password, and add `?sslmode=require` to the end. If the host Supabase shows starts with something other than `aws-0-`, keep the host exactly as shown.

`.env` is ignored by git, so your password stays on your machine.

### Check pgvector

Run this from the `api/` folder after `uv sync`. It works in bash, zsh and PowerShell:

```
uv run python -c "import os, psycopg; from dotenv import load_dotenv; load_dotenv('../.env'); url = os.environ['DATABASE_URL'].replace('+psycopg', ''); row = psycopg.connect(url).execute('SELECT extversion FROM pg_extension WHERE extname = %s', ('vector',)).fetchone(); print(row[0] if row else 'vector extension not enabled')"
```

It should print a version number such as `0.8.0`. If it prints `vector extension not enabled`, go back to step 2 above.

### Paused projects

Free Supabase projects pause after a period of inactivity (about a week). When paused, connections fail. To restore one, open the [Supabase dashboard](https://supabase.com/dashboard), select the project and click **Restore project**. It takes a few minutes to come back, and your data is kept.

### IntelliJ Database tool

IntelliJ's Database tool can connect to Supabase with the same details, which lets Junie query the real data. Add a PostgreSQL data source with:

| Field | Value |
| --- | --- |
| Host | `aws-0-<region>.pooler.supabase.com` (from your Session pooler string) |
| Port | `5432` |
| Database | `postgres` |
| User | `postgres.<project-ref>` |
| Password | Your database password |
| SSL | Required (on the SSH/SSL tab, tick Use SSL and set mode to `require`) |

## Running the API

All commands run from the `api/` folder and work the same on Mac and Windows. The API reads `DATABASE_URL` and the other settings from the `.env` file in the repo root.

1. Install the Python packages (uv installs Python 3.12 for the project if needed):

   ```
   cd api
   uv sync
   ```

2. Create the tables. This also enables the `vector` extension if it isn't on yet:

   ```
   uv run alembic upgrade head
   ```

3. Load the seed data: one team, 5 players, 3 opponents, 6 events in the next 7 days, 4 sources, 20 insights, 8 action items, 12 VOD markers and 30 glossary terms. Running it again clears and reloads the same data.

   ```
   uv run python -m seed.seed
   ```

4. Start the API:

   ```
   uv run uvicorn app.main:app --reload
   ```

   Open http://localhost:8000/health (should show `{"status":"ok"}`) or http://localhost:8000/docs for the Swagger page.

5. Run the tests:

   ```
   uv run pytest
   ```

   The database test seeds inside a transaction and rolls it back, so it never changes your data. It is skipped when `DATABASE_URL` is not set.

## Running the web app

The web app is in `web/` (Next.js, TypeScript, Tailwind CSS, shadcn/ui). Start the API first, so the sidebar can load players and opponents. Then, in a second terminal:

```
cd web
npm install
npm run dev
```

Open http://localhost:3000. Press ⌘K on Mac or Ctrl+K on Windows to open search.

The web app calls the API at `http://localhost:8000` by default. To change it, copy `web/.env.example` to `web/.env.local` and edit `NEXT_PUBLIC_API_URL`. Next.js reads env files from `web/`, not the repo root.

### Heading font (Satoshi)

Headings use Satoshi, which is self-hosted. Download it from [Fontshare](https://www.fontshare.com/fonts/satoshi) and copy `Satoshi-Regular.woff2` and `Satoshi-Medium.woff2` into `web/public/fonts/`. Until those files are there, headings use Mona Sans from Google Fonts, and `npm run dev` and `npm run build` print a warning.

### Checks

```
npm run lint
npm run build
```
