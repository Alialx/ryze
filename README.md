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

The database is a hosted Supabase project (Postgres with pgvector), so nothing database-related runs on your machine. Uploaded media goes to a local folder by default, or to Cloudflare R2.

## Prerequisites

| Tool | Why | Version |
| --- | --- | --- |
| uv | Python and package manager for the API | Current |
| Node.js | Runs the web app | 22 or newer |
| ffmpeg | Extracts and splits audio from VODs and recordings | Current |

### Mac

Install [Homebrew](https://brew.sh) first if you don't have it, then:

```bash
brew install uv node@22 ffmpeg
```

If `node -v` doesn't show 22 or newer, run `brew link --overwrite node@22`.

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

### Sign-in and access codes

Visitors sign in anonymously and enter an access code. Supabase handles both.

1. In Supabase, open **Authentication > Sign In / Providers** and turn on **Anonymous sign-ins**.
2. Put the project URL into `.env` as `SUPABASE_URL`.
3. Copy `web/.env.example` to `web/.env.local` and fill in the project URL and the **publishable** key. Never use the secret key there: variables starting with `NEXT_PUBLIC_` end up in the browser.
4. Run the migrations (see Running the API). They enable the `pgcrypto` extension, which hashes the codes. If that fails, enable `pgcrypto` under **Database > Extensions** and run them again.

Create codes in the Supabase **SQL Editor**:

```sql
-- 10 judge codes, valid through 10 February 2027 (UTC), 5 people each
select * from create_access_codes(10, 'RYZE-J', '2027-02-10');

-- 1 code for the seeded dev team
select * from create_access_codes(1, 'RYZE-DEV', '2027-02-10', for_dev_team => true);
```

The codes are shown once, because only hashes are stored. Save them somewhere private, never in this repo. The first person to use a judge code gets a new team, copied from the template team. Until the template team exists, judge codes answer that the demo isn't ready.

### Template team

Judges' teams are copies of the template team, "Ryze Demo": 5 players, 3 opponents, last night's scrim against Team Alpha with five sources, 15 insights (2 for staff only), 6 action items, VOD markers and a saved drawing. Its data is in `api/template/data/`. Names are fictional and there is no GRID data.

Build it, or rebuild it after changing the data, from the `api/` folder:

```
uv run python -m scripts.build_template
```

Put the five media files named in `api/template/media/README.md` into that folder first, or add them later and run the command again. They are uploaded once, under `template/` in storage, and copies share them. Copies made earlier keep their data. A copy's dates move forward to the day its code is first used, so the scrim is always last night.

### Roles

After entering a code, people choose **Enter as coach** or **Enter as player (Player Jungle)**, and can switch from the avatar menu. The API enforces what each role may do:

| | Coach | Player |
| --- | --- | --- |
| Insights | All, and can approve, edit and mark them staff only | Approved insights the team can see |
| Action items | Everyone's | Their own |
| Uploads | Any file, tagged to any player; can store files without processing | Audio, images and notes (.md, .txt), tagged to themselves; always processed |

Uploads stop at 500 MB per file and 2 GB per team (`MAX_FILE_MB`, `TEAM_STORAGE_GB`). Each role shows a three-card tour on its first visit.

```sql
-- See usage
select label, uses, max_uses, expires_at, revoked from access_codes order by label;

-- Stop a code from working for new people
update access_codes set revoked = true where label = 'J03';

-- Also remove everyone who joined with it
delete from memberships where team_id = (select team_id from access_codes where label = 'J03');
```

Row level security is on for every table with no policies, so the browser's key cannot read any data directly. A migration that adds a table must also run `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` on it; a test checks this.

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

## R2 setup

VOD files are too big for Supabase Storage, so uploaded media goes to Cloudflare R2. This is optional for development: with `STORAGE_BACKEND=local`, the default, files go to `STORAGE_DIR` and you can skip this section.

1. In the [Cloudflare dashboard](https://dash.cloudflare.com), open **R2** and create a bucket. Leave public access off: the app reads and writes through presigned URLs.
2. In the R2 API tokens page, create a token with **Object Read and Write** permission, applied to **that bucket only**. Copy the Access Key ID and Secret Access Key, which are shown once.
3. Fill in `.env`. The account ID is on the R2 overview page:

   ```
   STORAGE_BACKEND=r2
   R2_ACCOUNT_ID=<account id>
   R2_ACCESS_KEY_ID=<access key id>
   R2_SECRET_ACCESS_KEY=<secret access key>
   R2_BUCKET=<bucket name>
   ```

4. In the bucket's settings, add this CORS policy:

   ```json
   [{"AllowedOrigins":["http://localhost:3000"],"AllowedMethods":["GET","PUT","HEAD"],"AllowedHeaders":["*"],"ExposeHeaders":["ETag"],"MaxAgeSeconds":3600}]
   ```

   `ExposeHeaders` with `ETag` is required. Without it the browser can't read each part's ETag, and multipart uploads cannot complete.

5. Restart the API and open <http://localhost:8000/storage/usage>. It should show `"backend":"r2"`. If it shows an error instead, check the four values.

Open the web app at `http://localhost:3000`, not `127.0.0.1`, because the CORS policy only allows the first.

The free plan includes 10 GB, and Cloudflare charges for anything above it. Settings shows how much is used and warns from 80%. Ryze keeps both the original and a smaller review copy of each VOD, so a few long ones can fill it.

Files stay in the storage they were uploaded to. VODs uploaded with `STORAGE_BACKEND=local` don't play while it is set to `r2`.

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

3. Load the seed data: one team, 5 players, 3 opponents, 6 events in the next 7 days, 4 sources, 20 insights, 8 action items, 12 VOD markers and 30 glossary terms. Running it again clears and reloads the dev team's data, including anything uploaded to that team. Other teams and access codes are kept.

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

   The database tests run inside a transaction that is rolled back, so it never changes your data. It is skipped when `DATABASE_URL` is not set. The video and audio pipeline tests are skipped when ffmpeg isn't installed.

### Processing

When an upload completes, the API processes the file in the background: it reads or transcribes it, corrects esports words with the team glossary, splits it into insight cards, tags and embeds them, and saves them as suggested cards for a coach to approve. `GET /sources/{id}/progress` streams each stage.

- VODs and audio need ffmpeg (see Prerequisites). Without it they fail with "ffmpeg isn't installed on the server". VODs also get a 720p review copy and a thumbnail sprite.
- With `USE_STUBS=true` the AI parts are fakes, and each stage waits about `STUB_STAGE_SECONDS` (1.5) so the progress is visible. Set it to 0 to skip the wait.
- Coaches can upload with `process: false` to only store a file (status `stored`), and process it later with `POST /sources/{id}/process`, which also retries a failed file.
- Processing runs inside the API process. If the API stops mid-file, that file is marked failed with "Processing was interrupted" the next time the API starts.

## Running the web app

The web app is in `web/` (Next.js, TypeScript, Tailwind CSS, shadcn/ui). Start the API first, so the sidebar can load players and opponents. Then, in a second terminal:

```
cd web
npm install
npm run dev
```

Open http://localhost:3000 for the landing page, or http://localhost:3000/app for the app. In the app, press ⌘K on Mac or Ctrl+K on Windows to jump to the Ask Ryze pill, which also searches.

The web app calls the API at `http://localhost:8000` by default. To change it, edit `web/.env.local` and set `NEXT_PUBLIC_API_URL`. Next.js reads env files from `web/`, not the repo root.

### Landing page demo video

Put a looping demo at `web/public/landing/demo.mp4`. Until the file is there, the landing page shows a placeholder. The check runs when the page is built, so restart `npm run dev` or run `npm run build` again after adding it.

### Heading font (Satoshi)

Headings use Satoshi, which is self-hosted. Download it from [Fontshare](https://www.fontshare.com/fonts/satoshi) and copy `Satoshi-Regular.woff2` and `Satoshi-Medium.woff2` into `web/public/fonts/`. Until those files are there, headings use Mona Sans from Google Fonts, and `npm run dev` and `npm run build` print a warning.

### Checks

```
npm test
npm run lint
npm run build
```
