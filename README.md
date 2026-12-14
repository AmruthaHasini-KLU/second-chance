# SECOND CHANCE

**Joined-up student support and recovery case management**

SECOND CHANCE is a React and FastAPI application for student support appointments, recovery cases, follow-up work, and cross-department referrals. Its Handoff Intelligence implementation now includes a separate deterministic FastAPI/NetworkX analysis service, backend persistence and review APIs, and Staff/Coordinator UI integration. See the [Handoff Intelligence implementation guide](./docs/HANDOFF_INTELLIGENCE.md) for current setup, contracts, migration, and validation details.

See the [production deployment guide](./docs/DEPLOYMENT.md) for Vercel, Render,
and production environment configuration.

The audit/status sections below are a historical baseline and predate the Handoff Intelligence implementation. Their statements that Handoff Intelligence and task dependencies are not implemented are no longer current.

> [!CAUTION]
> The code changes and mocked/local tests do not certify production readiness. Review and apply the additive database migration only after checking it against the deployed Supabase schema, and configure live database/Auth/service credentials before deployment. The student access issue in the historical audit below has been fixed with regression tests.

## What problem does it address?

Support requests can span several teams. Even when each team completes its own work, a case can stall because ownership is unclear, a referral is not acknowledged, follow-up is missed, or the next action is not visible.

The SECOND CHANCE product concept is a shared case record that connects appointments, recovery work, staff follow-up, department referrals, notifications, and administrative history. The current implementation provides those workflow records and role-based dashboards. It does not yet analyze task dependencies, infer why a case is blocked, or generate recommendations.

## Handoff Intelligence: product direction vs. current code

**Handoff Intelligence is the proposed differentiator, not a feature currently present in the codebase.** The current app has referral acknowledgment states and a coordinator view of referrals awaiting acknowledgment. No AI/ML service, graph engine, dependency-analysis code, or recommendation endpoint was found.

| Coordination capability | Current implementation status | Evidence available today | Future intervention (for staff review) |
|---|---|---|---|
| Unacknowledged handoff | **PARTIALLY IMPLEMENTED** | Referrals have `Pending`/`Acknowledged` state; the coordinator dashboard lists pending referrals and can acknowledge them. No automated analysis explains downstream effects. | Ask the receiving team to acknowledge or return the referral; staff decides and records the action. |
| Blocked dependency | **PLANNED / NOT IMPLEMENTED** | Follow-up tasks have an assignee, due date, and completion state, but no prerequisite/dependency relation or graph. | Identify the incomplete prerequisite and notify the responsible owner. |
| Repeated handoff | **PLANNED / NOT IMPLEMENTED** | Referral rows record department and status, but no repeated-transfer detector or cycle analysis exists. | Review the transfer history and clarify ownership before another referral. |
| No next action | **PARTIALLY IMPLEMENTED** | Cases carry a `nextAction` value and staff can update it. No detector flags missing ownership or an un-actionable next step. | Assign an accountable owner and agree a concrete next step. |
| Inconsistent completion | **PLANNED / NOT IMPLEMENTED** | Cases and follow-up tasks have separate statuses; no analyzer checks that all required tasks are complete before a case is confirmed. | Review unresolved tasks before recording case completion. |
| Downstream impact | **PLANNED / NOT IMPLEMENTED** | No task dependency graph links a blocked item to downstream tasks or departments. | Show affected tasks/teams and let a coordinator choose an escalation or sequencing change. |

There are no implemented severity scores for these six findings. The API has workflow fields such as `isOverdue` and `escalated`, but they are not an AI severity model. Any future recommendations should show supporting evidence and require human review. The current app has no AI-generated actions; authorized staff make workflow changes through the normal API.

### Illustrative scenario (proposed intelligence, not a current AI demo)

Imagine a student requests financial assistance. Student Affairs verifies the request and refers it to Finance. Finance has not acknowledged the referral, and Administration is waiting to complete its process.

1. In the product concept, all three teams work from one shared case.
2. The current app can represent the case and a department referral with a pending acknowledgment. Its department names are currently limited to five fixed values and do not include the exact labels in this fictional scenario.
3. The coordinator dashboard can show that the referral is awaiting acknowledgment.
4. The current app does **not** represent Administration's work as dependent on Finance's task, detect the downstream blockage, or generate a recommendation.
5. A future Handoff Intelligence service could use referral status, task ownership, due dates, and case history to explain the delay and recommend requesting acknowledgment.
6. A staff member would review that evidence and decide what to do. The referral status and case timeline can record supported workflow actions; the proposed AI would not approve, reject, close, or reassign a case automatically.

```mermaid
flowchart LR
    S[Student requests financial assistance] --> SA[Student Affairs verifies request]
    SA --> R[Referral sent to Finance]
    R --> P[Referral acknowledgment: Pending]
    P --> C[Coordinator sees pending-referral queue]
    C --> H[Staff reviews and follows up]
    H --> A[Finance acknowledges or returns referral]
    A --> T[Administration continues its work]

    P -. proposed analysis only .-> AI[Future Handoff Intelligence]
    AI -. evidence-backed recommendation .-> H
    D[Finance task dependency] -. not represented today .-> T
```

In the current code, the pending referral and manual acknowledgment path are implemented; the AI and dependency edges in the diagram are proposed functionality.

## Current feature status

The labels below describe source implementation and audit evidence; they do not imply production readiness.

| Feature | Status | Notes |
|---|---|---|
| Local API health and configured-loopback CORS | **IMPLEMENTED AND VERIFIED** | Health and preflight probes passed only for the isolated local process and configured localhost origin. |
| Frontend API token/refresh/error handling | **IMPLEMENTED AND VERIFIED** | Five isolated tests executed against the actual API-client source; this is not browser or production verification. |
| React role-based workspaces | **IMPLEMENTED BUT NOT RUNTIME VERIFIED** | Student, staff, coordinator, and admin routes exist. Local Vite page/module requests were verified; authenticated browser workflows were not. |
| Supabase-backed login and token refresh | **IMPLEMENTED BUT NOT RUNTIME VERIFIED** | Backend delegates identity/token operations to Supabase. Local login reached FastAPI but returned 503 because Supabase configuration was unavailable. |
| Appointment booking and status changes | **IMPLEMENTED BUT NOT RUNTIME VERIFIED** | Student booking and staff completion/missed flows exist; PostgreSQL persistence was not tested. |
| Recovery cases and student response options | **IMPLEMENTED BUT NOT RUNTIME VERIFIED** | Missed appointments can create recovery cases; students can request a callback, reschedule, or choose alternative support. |
| Follow-up tasks | **IMPLEMENTED BUT NOT RUNTIME VERIFIED** | Tasks are case-linked and have assignee, due date, and completion state. They are not dependency-aware tasks. |
| Department referrals and acknowledgment | **IMPLEMENTED BUT NOT RUNTIME VERIFIED** | Referrals record sending/receiving departments, status, and acknowledgment. They are the current handoff mechanism. |
| Case timeline and audit records | **PARTIALLY IMPLEMENTED** | A fixed set of case stages is upserted by `(case_id, stage)`; this is not an immutable event-by-event chronological log. Audit actions are recorded separately. |
| Dashboards and administration settings | **IMPLEMENTED BUT NOT RUNTIME VERIFIED** | Pages and API routes exist; dashboard data is loaded from the API, with some metrics calculated client-side. |
| Unacknowledged-referral queue | **PARTIALLY IMPLEMENTED** | Pending acknowledgments are listed and counted; there is no impact analysis or recommendation engine. |
| Task dependencies / graph analysis | **PLANNED / NOT IMPLEMENTED** | No dependency schema, graph implementation, or NetworkX use was found. |
| AI/ML analysis and recommendations | **PLANNED / NOT IMPLEMENTED** | No separate Python AI service or connected AI endpoint exists in this repository. |

The audit did verify selected isolated behavior: the backend health endpoint and local CORS preflight, API-client token/error behavior, and mocked backend route/schema tests. It did not verify PostgreSQL persistence, real Supabase authentication, or browser end-to-end workflows.

## How the implemented workflow works

1. A student books an appointment with one of the configured support departments.
2. A staff member, coordinator, or admin can mark an appointment missed.
3. If `auto_create_recovery_on_missed` is enabled, the backend creates a recovery case, links it to the appointment, initializes case stages, and may create a notification. Otherwise, it marks the appointment missed without automatically creating the case.
4. A staff member can create a recovery case from an appointment that is already marked missed.
5. The student can request a callback, reschedule, or select alternative support. Those actions update case fields and may create a student update/notification.
6. Authorized staff can create case-linked follow-up tasks, update the case, add internal notes or student-facing updates, and escalate the case.
7. Staff can create a department referral. The receiving department can acknowledge it or return it for clarification; supported referral status changes can update the case's current department/status.
8. Staff can record an outcome, which marks the case as `Support Confirmed`.

The current task model does not attach tasks to departments or encode prerequisite relationships. Referral acknowledgment is recorded, but there is no AI-generated analysis of the reason a case is stuck.

## Architecture

```mermaid
flowchart LR
    B[Browser]
    FE[React 19 + TypeScript + Vite]
    API[Fetch client: src/services/api.ts]
    BE[FastAPI application]
    DB[(PostgreSQL via SQLAlchemy sessions and parameterized SQL)]
    AUTH[Supabase Auth]
    AI[Separate AI service: not present]
    GRAPH[NetworkX/dependency graph: not present]

    B --> FE
    FE --> API
    API -->|JSON + Bearer token| BE
    BE -->|SQL queries| DB
    BE -->|HTTPX Auth API requests| AUTH
    FE -. no direct Supabase client .-> AUTH
    BE -. no connected service .-> AI
    BE -. no dependency graph .-> GRAPH
```

### Component responsibilities

- **Frontend:** `src/App.tsx` defines public and role-protected routes. `src/context/PlatformContext.tsx` initializes the current user, loads shared platform data, exposes workflow mutations, and surfaces API errors. `src/services/api.ts` builds Fetch requests, adds Bearer tokens, refreshes after a 401, handles errors, and maps API responses to frontend types.
- **Main backend:** `backend/app/main.py` registers FastAPI routers and fixed localhost CORS origins. Routers validate requests with Pydantic models, apply authentication/role checks, and call database helpers.
- **Database:** `backend/app/database.py` creates a SQLAlchemy engine/session from `DATABASE_URL`. Most persistence uses parameterized SQLAlchemy `text()` queries rather than declared ORM entities.
- **Authentication:** The backend calls Supabase Auth via HTTPX. It then finds an active local user profile by email. The frontend stores access and refresh tokens in `localStorage` and sends the access token as a Bearer token.
- **AI and dependency analysis:** No separate AI/ML service, NetworkX integration, dependency graph, or recommendation API is present. AI outputs are therefore not part of the current case record or architecture.

### Data and coordination boundaries

The main data concepts are users/roles, departments, appointments, recovery cases, follow-up tasks, department referrals, notifications, role permissions, settings, audit logs, and case-stage timeline records. The API routes expect these database tables, but this repository contains no database DDL or migration files. PostgreSQL-specific SQL is used.

The `case_timeline` helper upserts a single row per case/stage, updating its completion, timestamp, and detail. It should not be described as a complete immutable chronological event stream. Audit logs provide a separate record of selected actions.

## Technology stack

| Area | Technologies found in manifests/source |
|---|---|
| Frontend | React 19, TypeScript 5.7, Vite 6, React Router 7, Tailwind CSS Vite plugin, Lucide React |
| Backend | Python, FastAPI, Pydantic 2, SQLAlchemy 2, Uvicorn, HTTPX, python-dotenv |
| Database | PostgreSQL through `psycopg2-binary`; SQLAlchemy session/engine and parameterized SQL |
| Authentication | Supabase Auth called by the backend; local active-user profile lookup |
| AI/ML service | **Not implemented / not present** |
| Graph analysis | **Not implemented; NetworkX not found in dependencies or source** |
| Testing | Pytest backend tests; isolated Node `node:test` API-service probes in the audit artifacts |
| Frontend/E2E test frameworks | Vitest, React Testing Library, and Playwright are not application dependencies; audit Playwright/Vitest test definitions were blocked |
| Deployment/infrastructure | No Dockerfile, Compose file, migration configuration, or deployment manifest was found |

Pinned backend packages are listed in [`backend/requirements.txt`](backend/requirements.txt); backend test dependencies are in [`backend/requirements-dev.txt`](backend/requirements-dev.txt). Frontend dependencies and scripts are defined in [`package.json`](package.json).

## Project structure

```text
.
|-- backend/
|   |-- app/
|   |   |-- dependencies/   # Supabase token validation and role dependencies
|   |   |-- routers/        # Auth, users, appointments, cases, tasks, referrals,
|   |   |   |               # support/admin, departments, dashboard
|   |   |-- schemas/        # Pydantic request/response models and aliases
|   |   |-- services/       # Case access and response enrichment
|   |   |-- utils/          # SQL helpers, audit/notification/timeline helpers
|   |   |-- database.py     # SQLAlchemy engine/session
|   |   `-- main.py         # FastAPI app, CORS, router registration, health routes
|   |-- tests/              # Pytest suites
|   |-- .env.example        # Variable names only; values are blank
|   |-- requirements.txt
|   |-- requirements-dev.txt
|   `-- seed.py             # Inserts sample rows; use only with a disposable DB
|-- public/                 # Static frontend assets
|-- src/
|   |-- components/         # Shared UI components and route guard
|   |-- context/            # Platform data, auth state, and mutations
|   |-- data/               # Static UI options
|   |-- pages/               # Public, student, staff, coordinator, and admin pages
|   |-- services/api.ts      # Fetch API client and response transformations
|   `-- types/               # Frontend domain/API types
|-- e2e/                    # Audit Playwright config/specifications
|-- frontend-tests/         # Audit Vitest config/specifications
|-- test-reports/           # First- and second-round audit reports
|-- index.html
|-- package.json
|-- package-lock.json
`-- vite.config.ts
```

The `e2e/`, `frontend-tests/`, and `test-reports/` entries are audit/testing material, not separate production services. No `ai-service/`, model-serving app, dependency-graph module, SQL migration directory, or deployment folder exists in the inspected tree.

## Main backend API

The FastAPI application has no versioned `/api` prefix. Pydantic models accept camelCase aliases; paginated list routes generally return `{count, limit, offset, items}`. All authentication and role descriptions below are based on source inspection. They are not a guarantee of correct record-level authorization; see the security notice.

### Authentication, users, and departments

| Method and endpoint | Purpose / request | Authentication | Response |
|---|---|---|---|
| `POST /auth/login` | `{email, password}`; calls Supabase password grant | Public | Access/refresh tokens and user profile |
| `POST /auth/refresh` | `{refreshToken}`; calls Supabase refresh grant | Public | Refreshed token pair |
| `POST /auth/logout` | No body; calls Supabase logout | Bearer token | `204 No Content` |
| `GET /auth/me` | Current authenticated profile | Bearer token | User profile |
| `GET /users` | Optional role/department filters, `limit`, `offset` | Admin or coordinator | Paginated users; currently filters to active users only |
| `GET /users/{user_id}` | Retrieve a profile | Bearer; record-level checks for student/staff | User profile |
| `GET /users/by-reference/{reference}` | Retrieve by student/staff reference | Bearer; record-level checks | User profile |
| `POST /users` | Create local profile fields | Admin | Created profile; does **not** create a Supabase identity |
| `PATCH /users/{user_id}` | Partial profile/active/department update | Admin | Updated profile |
| `PATCH /users/me/profile` | Phone, preferred contact, or title | Bearer token | Updated profile |
| `GET /departments` | Optional `active_only` filter | Bearer token | Department array |
| `GET /departments/{department_id}` | Retrieve department | Bearer token | Department |
| `POST /departments` | Department fields | Admin | Created department |
| `PATCH /departments/{department_id}` | Partial department update | Admin | Updated department |
| `PATCH /departments/{department_id}/active` | `{active}` | Admin | Updated department |

### Appointments and recovery cases

| Method and endpoint | Purpose / request | Authentication | Response |
|---|---|---|---|
| `GET /appointments` | Filters: student, department, date, status, pagination | Bearer; student/staff results are scoped | Paginated appointments |
| `GET /appointments/{appointment_id}` | Retrieve appointment | Bearer; record-level ownership/assignment checks | Appointment |
| `POST /appointments` | Department, category, type, date, time slot | Student | Created appointment |
| `PATCH /appointments/{appointment_id}` | Partial category/type/date/time/staff update | Staff, coordinator, or admin; assignment check | Updated appointment |
| `POST /appointments/{appointment_id}/reschedule` | Date, time slot, optional type | Bearer; record-level access check | Updated appointment |
| `POST /appointments/{appointment_id}/missed` | Mark missed; may create a recovery case according to settings | Staff, coordinator, or admin | Appointment and optional `recoveryCaseId` |
| `POST /appointments/{appointment_id}/complete` | Mark completed | Staff, coordinator, or admin | Updated appointment |
| `GET /cases` | Student/staff/department/status/overdue filters and pagination | Bearer; scoped for student/staff | Paginated cases |
| `GET /cases/{case_id}` | Retrieve case and related updates/tasks/timeline | Bearer; case access check | Recovery case |
| `GET /cases/by-student/{student_id}` | List cases for student | Bearer; students may request only their own ID | `{count, items}` |
| `GET /cases/by-staff/{staff_id}` | List cases assigned to staff member | Bearer; **known authorization defect: students are not rejected** | `{count, items}`; may include internal notes |
| `POST /cases` | `{appointmentId}`; case can be created only from a missed appointment | Staff, coordinator, or admin | Created recovery case |
| `PATCH /cases/{case_id}` | Case status, next action, assignment, or student reconnection fields | Bearer; role-specific field restrictions | Updated recovery case |
| `POST /cases/{case_id}/callback` | Preferred time, contact method, optional note | Student | Updated recovery case |
| `POST /cases/{case_id}/alternative-support` | Option label and optional target department | Student | Updated recovery case |
| `POST /cases/{case_id}/reschedule` | New date, time slot, and appointment type | Student, staff, coordinator, or admin; case access check | New/updated appointment |
| `POST /cases/{case_id}/escalate` | Mark case escalated | Staff, coordinator, or admin | Updated recovery case |
| `POST /cases/{case_id}/outcome` | `{summary}`; records `Support Confirmed` | Staff, coordinator, or admin | Updated recovery case |
| `GET /cases/{case_id}/timeline` | Read stage records | Bearer; case access check | Timeline-stage array |
| `PUT /cases/{case_id}/timeline` | Stage, completion, optional timestamp/detail | Staff, coordinator, or admin | Timeline-stage array |

### Tasks, referrals, notifications, and administration

| Method and endpoint | Purpose / request | Authentication | Response |
|---|---|---|---|
| `GET /tasks` | Optional case/overdue filters and pagination | Bearer; student/staff scoped | Paginated tasks |
| `GET /cases/{case_id}/tasks` | List tasks for a case | Bearer; case access check | Task array |
| `POST /cases/{case_id}/tasks` | Title, assignee, due date | Staff, coordinator, or admin | Created follow-up task |
| `PATCH /tasks/{task_id}` | Partial title/assignee/due/completion update | Staff, coordinator, or admin; case access check | Updated task |
| `POST /tasks/{task_id}/complete` | Mark task complete | Staff, coordinator, or admin; case access check | Updated task |
| `DELETE /tasks/{task_id}` | Delete task | Staff, coordinator, or admin; case access check | `204 No Content` |
| `GET /referrals` | Optional case/department/pending-ack filters and pagination | Bearer; student/staff scoped | Paginated referrals |
| `GET /referrals/{referral_id}` | Retrieve referral | Bearer; record-level checks | Referral |
| `POST /referrals` | Case, receiving department, team, reason | Staff, coordinator, or admin | Created referral, initially pending acknowledgment |
| `PATCH /referrals/{referral_id}` | Referral status and/or acknowledgment status | Staff, coordinator, or admin; receiving-department checks for staff | Updated referral |
| `POST /referrals/{referral_id}/reject` | Rejection route | Staff, coordinator, or admin | Currently returns `409`; database status domain has no `Rejected` value |
| `GET /cases/{case_id}/notes` | List internal notes | Staff, coordinator, or admin | Note array |
| `POST /cases/{case_id}/notes` | `{note}` | Staff, coordinator, or admin | Created internal note |
| `GET /cases/{case_id}/updates` | List student-facing updates | Bearer; case access check | Update array |
| `POST /cases/{case_id}/updates` | `{message}` | Staff, coordinator, or admin | Created student update |
| `GET /notifications` | Optional unread/role/case filters and pagination | Bearer; scoped to current user/role | Paginated notifications |
| `POST /notifications` | Target role/user, title, message, type, optional case | Staff, coordinator, or admin | Created notification |
| `PATCH /notifications/{notification_id}/read` | Mark owned notification read | Bearer; ownership checked | `{id, read}` |
| `POST /notifications/read-all` | Mark current user's notifications read | Bearer | `{updated}` |
| `GET /role-permissions` | Read permission configuration | Bearer | Permission array |
| `PATCH /role-permissions/{permission_id}` | Role booleans | Admin | Updated permission |
| `GET /system-settings` | Read system settings | Bearer | Settings object |
| `PATCH /system-settings` | Partial setting update | Admin | Updated settings |
| `GET /audit-logs` | Paginated action history | Admin | Paginated audit entries |
| `GET /dashboard/stats` | Appointment/case/referral aggregates | Bearer; some aggregates scoped by role | Statistics object |
| `GET /health` | Process health | Public | `{"status":"ok"}` |
| `GET /db-health` | Executes `SELECT 1` | No explicit auth dependency | `{"status":"connected"}` or 503 |

No separate AI-service routes are present.

## Installation and local execution (Windows PowerShell)

### Prerequisites

- Python 3.10 or later (the audit ran on Python 3.12).
- Node.js supported by the installed Vite 6 version (Node 18, 20, or 22+).
- npm.
- PostgreSQL with the application schema provisioned separately.
- Supabase Auth project settings and an active local user profile whose email matches the Supabase identity for sign-in.

**Schema limitation:** no SQL schema, migration configuration, or table-creation script was found in the repository. The backend expects pre-existing PostgreSQL tables. `backend/seed.py` inserts sample data and is not a schema initializer; use it only against a disposable database after provisioning the expected schema. Do not run it against production.

### Backend

From the repository root:

```powershell
Set-Location .\backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Set the following values in the local, ignored `backend\.env` (or as environment variables in the same PowerShell session). Keep real values out of Git:

```dotenv
DATABASE_URL=postgresql+psycopg2://<user>:<password>@<host>:5432/<database>
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_ANON_KEY=<provided-key>
```

The API requires `DATABASE_URL` during import. Supabase settings are required for login/refresh and current-user verification. The local user row must already exist and be active; `POST /users` does not provision its Supabase identity.

Start the API from the `backend` directory:

```powershell
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Local URLs:

- API root: `http://127.0.0.1:8000/`
- Health: `http://127.0.0.1:8000/health`
- Database connectivity probe: `http://127.0.0.1:8000/db-health`
- Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`
- OpenAPI JSON: `http://127.0.0.1:8000/openapi.json`

For a frontend production build and local preview, the scripts defined in `package.json` are:

```powershell
# From the repository root
$env:VITE_API_BASE_URL = "http://127.0.0.1:8000"
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```

The production build/preview commands were not executed as part of the audit.

### Frontend

From a second PowerShell window at the repository root:

```powershell
Set-Location C:\path\to\second-chance
npm ci
$env:VITE_API_BASE_URL = "http://127.0.0.1:8000"
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173`. The Vite configuration applies the React and Tailwind CSS plugins. `VITE_API_BASE_URL` is a build-time frontend variable. If it is absent, the API client falls back to `http://127.0.0.1:8000`, which is not an appropriate production API URL. The backend's current CORS list permits only localhost/127.0.0.1 on ports 5173 and 4173; a deployed origin is not configured.

### AI service

There is no AI service to install or start in this repository. No AI dependency, analysis route, NetworkX graph, or recommendation model is implemented.

## Testing and audit results

The results below are evidence from the audit; mocked tests and local smoke checks are not proof of production connectivity.

| Check | Result | Scope |
|---|---|---|
| First-round backend suite, independently rerun | 32 passed | SQLite URL and mocked auth/database behavior |
| Round-two backend deep tests | 17 passed, 1 failed | 18 route/contract cases; the failed assertion reproduced the case-access vulnerability |
| Frontend API service tests | 5 passed | Actual TypeScript API client bundled temporarily; token, refresh, validation-error, and network-error behavior |
| Local runtime probes | 4 checks passed | Health, API request transport, allowed CORS preflight, rejected CORS preflight; login returned 503 due missing Supabase configuration |
| E2E browser workflows | 0 executed; 12 blocked | Playwright, test accounts, and an isolated deployment/database unavailable |
| PostgreSQL connectivity | Not verified | No disposable PostgreSQL endpoint was supplied |
| Real Supabase connectivity | Not verified | No Supabase credentials/configuration were supplied; no external request was made |

Backend tests can be run with the repository's test requirements. For the mocked suite, use an isolated SQLite URL and loopback-only placeholder auth configuration:

```powershell
Set-Location .\backend
python -m pip install -r requirements-dev.txt
$env:DATABASE_URL = "sqlite://"
$env:SUPABASE_URL = "http://127.0.0.1:9"
$env:SUPABASE_ANON_KEY = "test-placeholder"
python -m pytest -q tests
```

The test URL above is for tests that mock auth; do not substitute a production database or real auth credentials. The round-two security test is run separately:

```powershell
python -m pytest -q ..\test-reports\round-2\tests\backend\test_deep_contracts.py
```

The frontend package exposes `dev`, `build`, and `preview` scripts, but no frontend test script. Vitest/React Testing Library and Playwright are not installed as application dependencies. The isolated API-service test uses Node's built-in runner and the existing esbuild package:

```powershell
node --test test-reports\round-2\tests\frontend\api-client.test.mjs
```

The runtime probe requires the isolated backend above and intentionally expects login to be blocked when Supabase settings are absent:

```powershell
node --test test-reports\round-2\tests\frontend\runtime-api.integration.mjs
```

### Audit reports

- [Backend run instructions](backend/README.md)
- [First-round reports](test-reports/)
- [Second-round reports](test-reports/round-2/)
- [Final deployment readiness](test-reports/round-2/FINAL_DEPLOYMENT_READINESS.md)
- [API contract verification](test-reports/round-2/api-contract-verification.md)
- [Security and deployment review](test-reports/round-2/security-deployment-review.md)
- [Runtime integration report](test-reports/round-2/runtime-integration-report.md)
- [E2E verification report](test-reports/round-2/e2e-verification-report.md)

The audit reports and test files are currently separate working-tree artifacts and are not part of this README-only commit unless published independently.

## Known limitations and deployment risks

1. **Critical access-control defect:** a student can access another staff member's cases through `GET /cases/by-staff/{staff_id}`, including internal-note data. Do not deploy until the authorization boundary is corrected and regression-tested.
2. **CORS:** only local development/preview origins are configured.
3. **API URL:** the frontend fallback targets loopback; a production build must use the correct API URL.
4. **Account lifecycle:** profile creation does not create a Supabase Auth identity; inactive accounts are omitted from the only user-list route and cannot be reactivated through the current list flow.
5. **Database setup:** schema/migrations are absent; PostgreSQL behavior and persistence were not verified.
6. **Testing gaps:** authenticated CRUD and browser workflows remain unverified. A static endpoint match is not proof of a functioning deployment.
7. **Referral rejection:** the endpoint currently returns 409 because the database status domain has no `Rejected` value.
8. **Timeline semantics:** case timeline stages are upserted rather than stored as an immutable chronological sequence.
9. **No AI recommendations:** all six Handoff Intelligence detections remain future work; the current app does not automatically infer blockers or downstream impact.

## Future enhancements

These are possible future directions, not current features:

- A validated dependency model and graph analysis for blocked tasks and downstream impact.
- Handoff Intelligence for unacknowledged/repeated referrals and missing next actions.
- Evidence-backed recommendations with explicit severity and mandatory human review.
- Historical case-pattern analysis and validated feedback loops.
- Configurable organizational workflows and department integrations.
- A maintained schema/migration strategy and automated staging/E2E deployment pipeline.
