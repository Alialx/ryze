# AI log

How Claude Code and Junie were used to build Ryze, one row per step. Kept for the Best AI-Powered Workflow Story bonus prize.

| Date | Step | Tool | What it did | What I fixed |
| --- | --- | --- | --- | --- |
| 2026-12-12 | Setup | Claude Code | Read the brief and created CLAUDE.md and .junie/guidelines.md with the same shared rules | Nothing |
| 2026-12-12 | 1 | Claude Code | Created repo structure, .env.example, README setup for Mac and Windows, AI log and .gitignore; moved the brief to docs/BRIEF.md | Nothing |
| 2026-12-12 | 1 | Claude Code | Switched the database from Docker to Supabase because Docker Desktop is not installed: removed docker-compose.yml, Supabase session pooler URL in .env.example, Supabase setup in README, brief updated to match | Chose Supabase instead of installing Docker |
| 2026-12-12 | 2 | Claude Code | Installed uv; built the FastAPI skeleton with GET /health, settings, SQLAlchemy models for all 10 tables (pgvector embedding), the first Alembic migration, a JSON-driven seed with stable ids, and pytest tests that roll back their database changes | Removed the square brackets left around the password in .env so Supabase accepted it |
