# SECOND CHANCE backend

## Run locally

From PowerShell:

```powershell
cd .\backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --reload
```

The API is available at `http://127.0.0.1:8000`; Swagger UI is at
`http://127.0.0.1:8000/docs`.

The existing `DATABASE_URL` setting is used by `app/database.py`. Add these
values to the local, ignored `.env` file to enable Supabase Auth:

```dotenv
SUPABASE_URL=
SUPABASE_ANON_KEY=
```

Do not put credentials in `.env.example` or commit `.env`. Supabase Auth handles
password storage and token issuance. The API matches a Supabase Auth identity to
the application `users` row by email; that row must be provisioned first. The
user-creation API creates the application row only and does not create an Auth
identity.

## API areas

- `/auth`: login, refresh, logout, current user
- `/departments`, `/users`, `/appointments`
- `/cases`, `/tasks`, `/referrals`
- `/notifications`, `/role-permissions`, `/system-settings`, `/audit-logs`
- `/dashboard/stats`, `/health`, `/db-health`

Lists support pagination with `limit` and `offset`. Responses use camelCase
field names to match the frontend contracts. Student and staff queries are
restricted to their own or assigned records; coordinators and admins can access
cross-department views.

The database constrains department names to its existing five values and does
not permit a `Rejected` referral status. The API enforces the department list
and returns a conflict if rejection is requested; the schema must be changed
separately before that status can be supported.

## Frontend integration

The Vite frontend reads `VITE_API_BASE_URL` from the project-root `.env` file
(default: `http://127.0.0.1:8000`). It uses the backend login, refresh, logout,
and current-user routes; the API client sends the access token as a Bearer
token and relies on backend role-scoped responses. No Supabase key belongs in
the frontend.

The API currently has no password-reset route, email-or-ID login (login takes
email), appointment-slot availability lookup, inactive-user listing, or
reconnection-time analytics. User creation provisions only the SECOND CHANCE
profile row; a matching Supabase Auth identity must be provisioned separately.
The frontend identifies these limitations rather than reporting them as
completed live operations.

## Tests

Run the isolated tests from `backend`:

```powershell
python -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest -q
```

The tests use mocked authentication and do not write to the configured Supabase
database. Do not run `seed.py` as part of application startup or tests.
