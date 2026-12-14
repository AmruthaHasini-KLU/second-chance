# Production deployment

This repository deploys as three services: the Vite frontend on Vercel, the
main FastAPI backend on Render, and the handoff AI FastAPI service on Render.
The backend connects directly to the existing Supabase PostgreSQL database and
calls Supabase Auth for token operations. The browser calls only the backend;
the backend calls the AI service with a shared Bearer token.

## Vercel frontend

Configure the project root (the directory containing `package.json`) with:

- Framework preset: Vite
- Install command: `npm ci`
- Build command: `npm run build`
- Output directory: `dist`
- Production environment variable: `VITE_API_BASE_URL=https://<backend-render-host>`

`VITE_API_BASE_URL` is public and compiled into the frontend bundle. Do not put
database credentials, Supabase settings, or service tokens in Vercel. The
`vercel.json` rewrite sends BrowserRouter paths to `index.html`.

## Render services

The root `render.yaml` defines both services and disables automatic deployments.
Set every `sync: false` value through the Render dashboard; no secret values
belong in that file.

| Service | Root directory | Build command | Start command | Health check |
|---|---|---|---|---|
| Main backend | `backend` | `pip install -r requirements.txt` | `python -m uvicorn app.main:app --host 0.0.0.0 --port $PORT` | `/health` |
| Handoff AI | `ai-service` | `pip install -r requirements.txt` | `python -m uvicorn app.main:app --host 0.0.0.0 --port $PORT` | `/health` |

Choose a Python runtime supported by both services' pinned dependencies. Render
provides `PORT`; do not hardcode it.

## Environment variables

Configure variables on the service that consumes them:

| Variable | Vercel frontend | Render backend | Render AI |
|---|---:|---:|---:|
| `VITE_API_BASE_URL` | Required | — | — |
| `DATABASE_URL` | — | Required | — |
| `SUPABASE_URL` | — | Required | — |
| `SUPABASE_ANON_KEY` | — | Required | — |
| `HANDOFF_AI_BASE_URL` | — | Required | — |
| `HANDOFF_AI_SERVICE_TOKEN` | — | Required | Required |
| `CORS_ORIGINS` | — | Required for production browser access | — |

Use the existing Supabase project values; do not rotate or replace credentials
as part of deployment preparation. Set `DATABASE_URL` to the Supabase
PostgreSQL connection string with the SSL and connection mode recommended for
the project. Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` to the existing Auth
configuration.

Set `HANDOFF_AI_BASE_URL` to the AI Render service's HTTPS base URL without a
path. The backend appends `/ai/analyze-case`. Set the same high-entropy
`HANDOFF_AI_SERVICE_TOKEN` in both Render services. Never expose this token to
the browser.

Set `CORS_ORIGINS` to a comma-separated list of exact frontend origins, for
example `https://<your-app>.vercel.app,https://<your-custom-domain>`. Whitespace
around entries is ignored. The backend always preserves its four localhost
development origins and rejects wildcard entries because credentialed CORS
requires explicit origins.

## Database migration and rollout

The repository does not include the baseline schema migration for the existing
application tables. The additive
[`20261213_handoff_intelligence.sql`](../backend/migrations/20261213_handoff_intelligence.sql)
migration adds Handoff Intelligence/dependency tables and alters
`follow_up_tasks`; it is required for those routes. The migration documentation
states it has not been run against Supabase.

Before any production migration, verify the existing table names and column
types, back up the database, and test the complete migration against a
non-production copy. Apply it only through the approved database process after
explicit approval. This deployment preparation does not run migrations, alter
Supabase data, or invoke `seed.py`.

Recommended order: validate/apply the approved migration; deploy and health
check the AI service; deploy and health/database-check the backend; then deploy
the frontend. Verify an active Supabase Auth identity also has a matching,
active application user row.
