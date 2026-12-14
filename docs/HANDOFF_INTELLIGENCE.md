# Handoff Intelligence

Handoff Intelligence is an advisory, deterministic rules service. The existing
FastAPI backend prepares minimized case records, calls the separate service,
validates its evidence against the supplied source records, and stores the
result. Staff and Coordinators can review recommendations; no recommendation
changes case status, task assignment, referral state, or other authoritative
workflow data.

## Services and configuration

The frontend calls only the authenticated main backend. The backend calls the
private AI service over HTTP using a shared bearer token.

| Component | Default address | Configuration |
|---|---|---|
| React/Vite | `http://127.0.0.1:5173` | Root `.env`: `VITE_API_BASE_URL` |
| Main FastAPI | `http://127.0.0.1:8000` | `backend/.env`: existing DB/Auth vars, `HANDOFF_AI_BASE_URL`, `HANDOFF_AI_SERVICE_TOKEN` |
| AI FastAPI | `http://127.0.0.1:8001` | `ai-service/.env`: `HANDOFF_AI_SERVICE_TOKEN` |

Copy `.env.example` to the corresponding local `.env` files. Set the same
high-entropy `HANDOFF_AI_SERVICE_TOKEN` in both services; do not expose it to
the browser or commit it. The main backend still needs valid `DATABASE_URL`,
`SUPABASE_URL`, and `SUPABASE_ANON_KEY` values for live operation. No live
credentials are included here.

PowerShell start commands, from the project root:

```powershell
# Terminal 1: AI service
cd .\ai-service
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload

# Terminal 2: main backend
cd .\backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# Terminal 3: frontend
npm run dev
```

Install dependencies into isolated environments before first run:

```powershell
cd .\ai-service
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

cd ..\backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt -r requirements-dev.txt

cd ..
npm ci
```

## Detection behavior

The engine builds a NetworkX graph from the supplied case, department,
referral, task, task dependency, and timeline activity records. It uses only
those records and emits evidence referring to source entity IDs, fields, and
values. It does not receive student names, internal notes, or referral free
text.

| Detector | Evidence-backed rule |
|---|---|
| `UNACKNOWLEDGED_HANDOFF` | A referral remains pending acknowledgment; severity considers the receiving department SLA when dates are available. |
| `BLOCKED_DEPENDENCY` | An incomplete prerequisite blocks an incomplete dependent task. |
| `REPEATED_HANDOFF` | The chronological referral route revisits a department or repeats a department edge. |
| `NO_NEXT_ACTION` | The case next-action field is empty or whitespace. |
| `INCONSISTENT_COMPLETION` | A case is `Support Confirmed` while linked tasks remain incomplete. |
| `DOWNSTREAM_IMPACT` | Graph traversal finds downstream tasks reachable from a blocked prerequisite. |

Missing task/referral sets generate data warnings rather than fabricated
findings. Conflicting referral acknowledgment/status fields produce a warning
and suppress the ambiguous unacknowledged-handoff finding. Invalid or cyclic
dependency input is rejected. All recommendations require human approval.

## API contract

All case-facing paths are served by the main backend. They require a Bearer
token and a Staff, Coordinator, or Admin role; Staff access is further limited
to assigned cases by the existing case-access check.

| Method and path | Behavior |
|---|---|
| `POST /cases/{caseId}/intelligence/analyze` | Run or reuse a deduplicated analysis for the current case snapshot. |
| `GET /cases/{caseId}/intelligence` | Return the latest status, analysis/findings, and human review history. |
| `POST /cases/{caseId}/intelligence/findings/{findingId}/decisions` | Append one `accepted`, `dismissed`, or `deferred` review decision. |

Decision request:

```json
{
  "decision": "accepted",
  "recommendationId": "00000000-0000-4000-8000-000000000001",
  "rationale": "Finance confirmed the referral is awaiting assignment."
}
```

The authenticated user supplies the reviewer identity; callers cannot choose
`reviewerId`. The backend validates the finding and recommendation belong to
the requested case/finding. Decisions are append-only and audit-logged. Case
workspace timeline responses include each human decision for Staff,
Coordinators, and Admins. Accepting a recommendation records review only; it
does not execute the suggested action.

The private service endpoint is `POST /ai/analyze-case`, authenticated using
`Authorization: Bearer <HANDOFF_AI_SERVICE_TOKEN>`. Request and response use
camelCase JSON and are validated with Pydantic. The request includes
`analysisId`, `requestId`, `analyzedAt`, `case`, `departments`, `tasks`,
`referrals`, `dependencies`, and `activities`. The response includes matching
`analysisId`, `requestId`, `caseId`, `analyzedAt`, `engineVersion`, `findings`,
and `dataWarnings`. Each finding includes `id`, `code`, `title`, `severity`,
`explanation`, `evidence`, affected task/department IDs, recommendations, and
`humanApprovalRequired: true`.

The backend hashes the minimized snapshot plus analysis date and engine
version. A completed matching run is reused; a concurrent matching run
returns HTTP 409. AI timeout, unavailable service, and invalid responses
surface as 504, 503, and 502 respectively. Event-triggered attempts are
logged; existing case mutations do not fail solely because the AI service is
unavailable.

## Fictional handoff example

This request uses fictional IDs and no real student data. Student Affairs has
completed verification, Finance has not acknowledged its referral, and an
Administration task depends on Finance's incomplete task:

```json
{
  "analysisId": "10000000-0000-4000-8000-000000000001",
  "requestId": "10000000-0000-4000-8000-000000000002",
  "analyzedAt": "2030-01-10T12:00:00Z",
  "case": {
    "id": "CASE-FICTIONAL-001",
    "status": "In Progress",
    "originatingDepartmentId": "dept-student-affairs",
    "currentDepartmentId": "dept-finance",
    "nextAction": "Finance to verify the payment"
  },
  "departments": [
    {"id": "dept-student-affairs", "name": "Student Affairs", "slaHours": 24},
    {"id": "dept-finance", "name": "Finance", "slaHours": 24},
    {"id": "dept-administration", "name": "Administration", "slaHours": 24}
  ],
  "tasks": [
    {"id": "TASK-VERIFY", "caseId": "CASE-FICTIONAL-001", "departmentId": "dept-student-affairs", "completed": true},
    {"id": "TASK-FINANCE", "caseId": "CASE-FICTIONAL-001", "departmentId": "dept-finance", "completed": false},
    {"id": "TASK-ADMIN", "caseId": "CASE-FICTIONAL-001", "departmentId": "dept-administration", "completed": false}
  ],
  "referrals": [
    {
      "id": "REF-FICTIONAL-001",
      "caseId": "CASE-FICTIONAL-001",
      "sendingDepartmentId": "dept-student-affairs",
      "receivingDepartmentId": "dept-finance",
      "referralDate": "2030-01-09",
      "lastUpdated": "2030-01-09T12:00:00Z",
      "acknowledgmentStatus": "Pending",
      "referralStatus": "Awaiting Acknowledgment"
    }
  ],
  "dependencies": [
    {"taskId": "TASK-FINANCE", "dependsOnTaskId": "TASK-VERIFY"},
    {"taskId": "TASK-ADMIN", "dependsOnTaskId": "TASK-FINANCE"}
  ],
  "activities": []
}
```

The deterministic engine evaluates that graph and records findings supported by
the submitted referral and dependency edges. This excerpt is from an actual
local HTTP response for the fictional payload above (one finding shown; IDs
are generated by the service):

```json
{
  "analysisId": "10000000-0000-4000-8000-000000000001",
  "requestId": "10000000-0000-4000-8000-000000000002",
  "caseId": "CASE-FICTIONAL-001",
  "analyzedAt": "2030-01-10T12:00:00Z",
  "engineVersion": "handoff-rules-1.0.0",
  "findings": [
    {
      "id": "74d84c5b-cc62-4292-8e56-df9a07e47b0e",
      "code": "UNACKNOWLEDGED_HANDOFF",
      "title": "Referral awaiting acknowledgment",
      "severity": "medium",
      "explanation": "The referral to Finance is still pending acknowledgment.",
      "evidence": [
        {
          "entityType": "referral",
          "entityId": "REF-FICTIONAL-001",
          "field": "acknowledgmentStatus",
          "value": "Pending"
        },
        {
          "entityType": "referral",
          "entityId": "REF-FICTIONAL-001",
          "field": "receivingDepartmentId",
          "value": "dept-finance"
        }
      ],
      "affectedTaskIds": [],
      "affectedDepartmentIds": ["dept-student-affairs", "dept-finance"],
      "recommendations": [
        {
          "id": "5782365d-1e10-445b-9b34-2c75c0e714f3",
          "code": "request_acknowledgment",
          "suggestedAction": "Ask the receiving team to acknowledge or return the referral.",
          "suggestedTeamId": "dept-finance",
          "rationale": "The referral record is still awaiting acknowledgment.",
          "humanApprovalRequired": true
        }
      ],
      "humanApprovalRequired": true
    }
  ],
  "dataWarnings": []
}
```

That same response also contained `BLOCKED_DEPENDENCY` and
`DOWNSTREAM_IMPACT` findings for `TASK-FINANCE` → `TASK-ADMIN`. Authorized
staff can record a review with the decision endpoint; the API does not advance
the case or modify tasks. A review response includes the decision, the
authenticated reviewer identity and role, and `recordedAt`; the staff case
timeline renders it as a `Handoff Review` event.

## Database migration

The additive migration is
[`backend/migrations/20261213_handoff_intelligence.sql`](../backend/migrations/20261213_handoff_intelligence.sql).
It creates analysis runs, findings, recommendations, append-only review
decisions, department assignment for existing tasks, and task dependencies.
It derives FK ID types from the existing PostgreSQL catalog, adds case/task
integrity checks and a cycle-prevention trigger, enables RLS on the new
intelligence/dependency tables without granting browser access, and does not
reset or reseed existing data. The backend's trusted database connection must
have the privileges needed to read/write these tables.

**The migration has not been run against Supabase.** Before applying it, review
the actual deployed names and types for `recovery_cases`, `users`,
`follow_up_tasks`, and `departments`, take the normal database backup, and
apply the complete SQL file using the project's approved migration process
(for example, the Supabase SQL Editor or `psql` connected to a reviewed
non-production database first). Verify the five new tables, dependency
trigger, indexes, and RLS state before deploying code that queries them. Then
apply the same reviewed migration to the target database. No live DB operation
is run by the application or test suite.

## Verification

Run isolated tests:

```powershell
cd .\ai-service
.\.venv\Scripts\python.exe -m pytest -q

cd ..\backend
$env:DATABASE_URL = "sqlite://"
$env:SUPABASE_URL = "http://127.0.0.1:9"
$env:SUPABASE_ANON_KEY = "test-placeholder"
.\.venv\Scripts\python.exe -m pytest -q tests

cd ..
npm test
npm run build
```

Backend tests use mocked authentication/database/service responses; they are
not live Supabase integration tests. The database migration and production
Supabase schema compatibility require manual review and application.
