# Ryze

A team knowledge tool for League of Legends coaching staff. Drop in any file (VODs, debrief audio, notes, spreadsheets, notebook photos), and AI splits it into tagged insight cards that anyone on the team can search by asking a question.

Drop it in, ask it anything. Stop asking whoever wrote it. Ask Ryze.

The full brief (scope, design, stack, data model, pages and API) is in [docs/BRIEF.md](docs/BRIEF.md).

## Repo layout

```
api/                 FastAPI backend and processing pipeline (Python)
web/                 Next.js frontend (TypeScript)
docs/BRIEF.md        project brief, the source of truth
docs/AI_LOG.md       log of Claude Code and Junie use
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

### Check pgvector (available after Step 2)

Once `api/` exists, run this from the `api/` folder. It works in bash, zsh and PowerShell:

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

## Running the app

The API and web app are added in later steps. Their run instructions will go here.
