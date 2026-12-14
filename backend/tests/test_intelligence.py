import asyncio
from datetime import date
from uuid import uuid4

import httpx
import pytest
from fastapi import HTTPException

from app.schemas.intelligence import (
    AnalysisCaseInput,
    HandoffAnalysisRequest,
    HandoffAnalysisResponse,
    HandoffDecisionCreate,
)
from app.services.cases import enrich_cases
from app.services import handoff_intelligence as intelligence_service


class Result:
    def __init__(self, first=None, rows=None, rowcount=1):
        self._first = first
        self._rows = rows or []
        self.rowcount = rowcount

    def mappings(self):
        return self

    def first(self):
        return self._first

    def all(self):
        return self._rows


class FakeDatabase:
    def __init__(self, existing=None):
        self.existing = existing
        self.statements = []
        self.commits = 0
        self.rollbacks = 0

    def execute(self, statement, params=None):
        sql = statement.text
        self.statements.append((sql, params or {}))
        if "FROM handoff_analysis_runs" in sql:
            return Result(first=self.existing)
        if "INSERT INTO handoff_analysis_runs" in sql:
            return Result(first={"id": (params or {})["id"]})
        if "FROM handoff_review_decisions" in sql:
            return Result(rows=[])
        if "FROM handoff_findings" in sql:
            return Result(first={"id": (params or {}).get("finding_id")})
        if "FROM handoff_recommendations" in sql:
            return Result(first={"id": (params or {}).get("recommendation_id")})
        return Result()

    def commit(self):
        self.commits += 1

    def rollback(self):
        self.rollbacks += 1


def analysis_request():
    return HandoffAnalysisRequest(
        analysis_id=uuid4(),
        case=AnalysisCaseInput(
            id="CASE-TEST",
            status="In Progress",
            current_department_id="dept-finance",
            next_action=None,
        ),
        departments=[
            {"id": "dept-finance", "name": "Finance", "sla_hours": 24}
        ],
    )


def test_analysis_request_casts_integer_timeline_ids_to_strings():
    class InputDatabase:
        def __init__(self):
            self.statements = []

        def execute(self, statement, _params=None):
            sql = statement.text
            self.statements.append(sql)
            if "FROM recovery_cases WHERE id" in sql:
                return Result(
                    first={
                        "id": "CASE-TEST",
                        "status": "In Progress",
                        "originatingDepartmentId": "dept-finance",
                        "currentDepartmentId": "dept-finance",
                        "nextAction": "Review",
                        "dueDate": date(2030, 1, 15),
                        "lastUpdated": None,
                    }
                )
            if "FROM case_timeline" in sql:
                return Result(
                    rows=[
                        {
                            "id": "17" if "id::text AS id" in sql else 17,
                            "caseId": "CASE-TEST",
                            "stage": "Recovery Case Created",
                            "completed": True,
                            "timestamp": None,
                        }
                    ]
                )
            if "FROM departments" in sql:
                return Result(
                    rows=[
                        {"id": "dept-finance", "name": "Finance", "slaHours": 24}
                    ]
                )
            return Result(rows=[])

    db = InputDatabase()

    request = intelligence_service.build_analysis_request(db, "CASE-TEST")

    assert request.activities[0].id == "17"
    assert any("id::text AS id" in sql for sql in db.statements)


def response_body(request_json, *, findings=None, case_id="CASE-TEST"):
    finding_list = findings
    if finding_list is None:
        finding_list = [
            {
                "id": str(uuid4()),
                "code": "NO_NEXT_ACTION",
                "title": "Case has no recorded next action",
                "severity": "medium",
                "explanation": "The next-action field is empty.",
                "evidence": [
                    {
                        "entityType": "case",
                        "entityId": "CASE-TEST",
                        "field": "nextAction",
                        "value": None,
                    }
                ],
                "affectedTaskIds": [],
                "affectedDepartmentIds": ["dept-finance"],
                "recommendations": [
                    {
                        "id": str(uuid4()),
                        "code": "record_next_action",
                        "suggestedAction": "Agree and record a concrete next action.",
                        "suggestedTeamId": "dept-finance",
                        "rationale": "The case record contains no next action.",
                        "humanApprovalRequired": True,
                    }
                ],
                "humanApprovalRequired": True,
            }
        ]
    return {
        "analysisId": request_json["analysisId"],
        "requestId": request_json["requestId"],
        "caseId": case_id,
        "analyzedAt": request_json["analyzedAt"],
        "engineVersion": intelligence_service.ENGINE_VERSION,
        "findings": finding_list,
        "dataWarnings": [],
    }


class MockResponse:
    is_error = False

    def __init__(self, body):
        self.body = body
        self.status_code = 200

    def json(self):
        return self.body


class MockAsyncClient:
    def __init__(self, post_result=None, post_error=None, **_kwargs):
        self.post_result = post_result
        self.post_error = post_error
        self.request_json = None

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return False

    async def post(self, _url, *, headers, json):
        assert headers["Authorization"] == "Bearer service-test-token"
        self.request_json = json
        if self.post_error:
            raise self.post_error
        return MockResponse(self.post_result(json))


def patch_request(monkeypatch, request):
    monkeypatch.setattr(
        intelligence_service,
        "build_analysis_request",
        lambda _db, _case_id: request,
    )
    monkeypatch.setenv("HANDOFF_AI_BASE_URL", "http://127.0.0.1:8001")
    monkeypatch.setenv("HANDOFF_AI_SERVICE_TOKEN", "service-test-token")


def test_analysis_persists_response_and_does_not_mutate_workflow(monkeypatch):
    request = analysis_request()
    patch_request(monkeypatch, request)
    monkeypatch.setattr(
        intelligence_service,
        "httpx",
        type(
            "Httpx",
            (),
            {
                "AsyncClient": lambda **kwargs: MockAsyncClient(
                    post_result=response_body, **kwargs
                ),
                "Timeout": httpx.Timeout,
                "TimeoutException": httpx.TimeoutException,
                "RequestError": httpx.RequestError,
            },
        ),
    )
    db = FakeDatabase()

    result = asyncio.run(intelligence_service.analyze_case(db, "CASE-TEST", "user-1"))

    assert result["status"] == "completed"
    assert result["findings"][0]["code"] == "NO_NEXT_ACTION"
    assert any("INSERT INTO handoff_findings" in sql for sql, _ in db.statements)
    assert any("INSERT INTO handoff_recommendations" in sql for sql, _ in db.statements)
    assert not any(
        "UPDATE recovery_cases" in sql
        or "UPDATE follow_up_tasks" in sql
        or "UPDATE department_referrals" in sql
        for sql, _ in db.statements
    )


def test_empty_findings_are_a_valid_persisted_analysis(monkeypatch):
    patch_request(monkeypatch, analysis_request())
    monkeypatch.setattr(
        intelligence_service,
        "httpx",
        type(
            "Httpx",
            (),
            {
                "AsyncClient": lambda **kwargs: MockAsyncClient(
                    post_result=lambda body: response_body(body, findings=[]),
                    **kwargs,
                ),
                "Timeout": httpx.Timeout,
                "TimeoutException": httpx.TimeoutException,
                "RequestError": httpx.RequestError,
            },
        ),
    )

    result = asyncio.run(intelligence_service.analyze_case(FakeDatabase(), "CASE-TEST", None))

    assert result["status"] == "completed"
    assert result["findings"] == []


def test_evidence_validation_compares_dates_using_wire_format():
    request = analysis_request()
    request.case.due_date = date(2030, 1, 15)
    body = response_body(
        request.model_dump(mode="json", by_alias=True),
        findings=[
            {
                "id": str(uuid4()),
                "code": "NO_NEXT_ACTION",
                "title": "Date evidence",
                "severity": "low",
                "explanation": "The date is source-backed.",
                "evidence": [
                    {
                        "entityType": "case",
                        "entityId": "CASE-TEST",
                        "field": "dueDate",
                        "value": "2030-01-15",
                    }
                ],
                "recommendations": [
                    {
                        "id": str(uuid4()),
                        "code": "review",
                        "suggestedAction": "Review the date.",
                        "rationale": "It came from the case record.",
                    }
                ],
            }
        ],
    )

    intelligence_service._validate_evidence(
        request, HandoffAnalysisResponse.model_validate(body)
    )


@pytest.mark.parametrize(
    "body_factory",
    [
        lambda body: response_body(body, case_id="CASE-OTHER"),
        lambda body: response_body(
            body,
            findings=[
                {
                    "id": str(uuid4()),
                    "code": "NO_NEXT_ACTION",
                    "title": "No action",
                    "severity": "medium",
                    "explanation": "No action is recorded.",
                    "evidence": [
                        {
                            "entityType": "case",
                            "entityId": "CASE-TEST",
                            "field": "nextAction",
                            "value": "invented",
                        }
                    ],
                    "recommendations": [
                        {
                            "id": str(uuid4()),
                            "code": "record",
                            "suggestedAction": "Record an action",
                            "rationale": "No action exists",
                        }
                    ],
                }
            ],
        ),
    ],
)
def test_invalid_ai_responses_are_rejected(monkeypatch, body_factory):
    patch_request(monkeypatch, analysis_request())
    monkeypatch.setattr(
        intelligence_service,
        "httpx",
        type(
            "Httpx",
            (),
            {
                "AsyncClient": lambda **kwargs: MockAsyncClient(
                    post_result=body_factory, **kwargs
                ),
                "Timeout": httpx.Timeout,
                "TimeoutException": httpx.TimeoutException,
                "RequestError": httpx.RequestError,
            },
        ),
    )
    db = FakeDatabase()

    with pytest.raises(HTTPException) as error:
        asyncio.run(intelligence_service.analyze_case(db, "CASE-TEST", "user-1"))

    assert error.value.status_code == 502
    assert any(
        "SET status = 'failed'" in sql for sql, _ in db.statements
    )


def test_ai_timeout_is_reported_and_run_marked_failed(monkeypatch):
    patch_request(monkeypatch, analysis_request())
    monkeypatch.setattr(
        intelligence_service,
        "httpx",
        type(
            "Httpx",
            (),
            {
                "AsyncClient": lambda **kwargs: MockAsyncClient(
                    post_error=httpx.ReadTimeout("timeout"), **kwargs
                ),
                "Timeout": httpx.Timeout,
                "TimeoutException": httpx.TimeoutException,
                "RequestError": httpx.RequestError,
            },
        ),
    )
    db = FakeDatabase()

    with pytest.raises(HTTPException) as error:
        asyncio.run(intelligence_service.analyze_case(db, "CASE-TEST", None))

    assert error.value.status_code == 504
    assert any("SET status = 'failed'" in sql for sql, _ in db.statements)


def test_ai_unavailable_is_explicit_when_not_configured(monkeypatch):
    monkeypatch.delenv("HANDOFF_AI_BASE_URL", raising=False)
    monkeypatch.delenv("HANDOFF_AI_SERVICE_TOKEN", raising=False)
    monkeypatch.setattr(
        intelligence_service,
        "build_analysis_request",
        lambda *_args: analysis_request(),
    )

    with pytest.raises(HTTPException) as error:
        asyncio.run(intelligence_service.analyze_case(FakeDatabase(), "CASE-TEST", None))

    assert error.value.status_code == 503


def test_duplicate_completed_analysis_is_reused_without_ai_call(monkeypatch):
    request = analysis_request()
    body = response_body(
        {
            "analysisId": str(request.analysis_id),
            "requestId": str(request.request_id),
            "analyzedAt": request.analyzed_at.isoformat(),
        }
    )
    db = FakeDatabase(
        existing={
            "id": request.analysis_id,
            "status": "completed",
            "response_json": body,
        }
    )
    monkeypatch.setattr(
        intelligence_service,
        "build_analysis_request",
        lambda *_args: request,
    )
    monkeypatch.setattr(
        intelligence_service,
        "_review_decisions",
        lambda *_args: [],
    )
    monkeypatch.delenv("HANDOFF_AI_BASE_URL", raising=False)
    monkeypatch.delenv("HANDOFF_AI_SERVICE_TOKEN", raising=False)

    result = asyncio.run(intelligence_service.analyze_case(db, "CASE-TEST", None))

    assert result["status"] == "completed"
    assert result["analysisId"] == str(request.analysis_id)
    assert not any("INSERT INTO handoff_analysis_runs" in sql for sql, _ in db.statements)


def test_review_uses_authenticated_reviewer_and_only_appends_audit_and_decision():
    db = FakeDatabase()
    user = {
        "id": "internal-user-1",
        "name": "Authorized Coordinator",
        "role": "coordinator",
    }
    payload = HandoffDecisionCreate(decision="accepted", rationale="Reviewed evidence.")

    result = intelligence_service.record_review_decision(
        db, "CASE-TEST", uuid4(), payload, user
    )

    decision_insert = next(
        params
        for sql, params in db.statements
        if "INSERT INTO handoff_review_decisions" in sql
    )
    assert decision_insert["reviewer_id"] == "internal-user-1"
    assert result["reviewerId"] == "internal-user-1"
    assert result["decision"] == "accepted"
    assert any("INSERT INTO audit_logs" in sql for sql, _ in db.statements)
    assert not any(
        "UPDATE recovery_cases" in sql or "UPDATE follow_up_tasks" in sql
        for sql, _ in db.statements
    )


def test_review_decisions_are_added_to_staff_case_timeline_only():
    review_row = {
        "caseId": "CASE-TEST",
        "reviewerName": "Authorized Coordinator",
        "decision": "accepted",
        "timestamp": "2030-01-10T12:05:00Z",
    }

    class Rows:
        def __init__(self, rows=()):
            self.rows = rows

        def mappings(self):
            return self

        def __iter__(self):
            return iter(self.rows)

    class TimelineDatabase:
        def execute(self, statement, _params=None):
            if "FROM handoff_review_decisions" in statement.text:
                return Rows([review_row])
            return Rows()

    case = {
        "id": "CASE-TEST",
        "callbackPreferredTime": None,
        "callbackContactMethod": None,
        "callbackNote": None,
        "outcomeSummary": None,
        "outcomeConfirmedAt": None,
        "outcomeRecordedBy": None,
    }

    enrich_cases(TimelineDatabase(), [case], include_internal=True)

    assert case["timeline"] == [
        {
            "stage": "Handoff Review",
            "completed": True,
            "timestamp": "2030-01-10T12:05:00Z",
            "detail": "Authorized Coordinator recorded decision: accepted.",
        }
    ]


def test_student_is_denied_intelligence_route_before_database_access(monkeypatch):
    from fastapi.testclient import TestClient

    from app.database import get_db
    from app.dependencies.auth import get_current_user
    from app.main import app

    executed = False

    class ForbiddenDatabase:
        def execute(self, *_args, **_kwargs):
            nonlocal executed
            executed = True
            raise AssertionError("Denied request must not query case data.")

    def unused_db():
        yield ForbiddenDatabase()

    app.dependency_overrides[get_db] = unused_db
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "student",
        "name": "Student",
        "student_or_staff_id": "STU-1",
        "role": "student",
        "department_id": None,
        "active": True,
    }
    try:
        response = TestClient(app).get("/cases/CASE-TEST/intelligence")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 403
    assert executed is False


def test_student_is_denied_organization_intelligence_before_database_access():
    from fastapi.testclient import TestClient

    from app.database import get_db
    from app.dependencies.auth import get_current_user
    from app.main import app

    executed = False

    class ForbiddenDatabase:
        def execute(self, *_args, **_kwargs):
            nonlocal executed
            executed = True
            raise AssertionError("Student must be denied before organization queries.")

    def unused_db():
        yield ForbiddenDatabase()

    app.dependency_overrides[get_db] = unused_db
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "student",
        "name": "Student",
        "student_or_staff_id": "STU-1",
        "role": "student",
        "department_id": None,
        "active": True,
    }
    try:
        response = TestClient(app).get("/intelligence/organization")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 403
    assert executed is False


def test_student_cannot_explain_another_students_case():
    from app.services.cases import ensure_case_access

    user = {
        "id": "student-a",
        "student_or_staff_id": "STU-A",
        "role": "student",
    }
    with pytest.raises(HTTPException) as error:
        ensure_case_access(user, {"studentId": "STU-B", "id": "CASE-B"})

    assert error.value.status_code == 403


def test_student_case_payload_never_includes_internal_notes():
    case = {
        "id": "CASE-A",
        "callbackPreferredTime": None,
        "callbackContactMethod": None,
        "callbackNote": None,
        "outcomeSummary": None,
        "outcomeConfirmedAt": None,
        "outcomeRecordedBy": None,
        "internalStaffNotes": [{"note": "confidential"}],
    }

    class StudentDatabase:
        def execute(self, *_args, **_kwargs):
            class EmptyRows:
                def mappings(self):
                    return []
            return EmptyRows()

    enrich_cases(
        StudentDatabase(),
        [case],
        include_internal=False,
    )

    assert case["internalStaffNotes"] == []


def test_existing_case_analysis_reuses_completed_snapshot_and_analyzes_missing(monkeypatch):
    class CaseListDatabase:
        def execute(self, _statement, _params=None):
            return Result(rows=[{"id": "CASE-A"}, {"id": "CASE-B"}])

    request_a = analysis_request()
    request_a.case.id = "CASE-A"
    request_b = analysis_request()
    request_b.case.id = "CASE-B"
    analyzed_cases = []

    async def analyze(_db, case_id, requested_by):
        analyzed_cases.append((case_id, requested_by))
        return {"status": "completed"}

    monkeypatch.setattr(
        intelligence_service, "_service_config", lambda: ("http://ai", "token")
    )
    monkeypatch.setattr(
        intelligence_service,
        "build_analysis_request",
        lambda _db, case_id: {"CASE-A": request_a, "CASE-B": request_b}[case_id],
    )
    monkeypatch.setattr(
        intelligence_service, "_snapshot_hash", lambda request: request.case.id
    )
    monkeypatch.setattr(
        intelligence_service,
        "_latest_snapshot_run",
        lambda _db, case_id, _hash: (
            {"status": "completed", "response_json": {"findings": []}}
            if case_id == "CASE-A"
            else None
        ),
    )
    monkeypatch.setattr(intelligence_service, "analyze_case", analyze)

    result = asyncio.run(
        intelligence_service.analyze_existing_cases(CaseListDatabase(), "admin-1")
    )

    assert result == {
        "totalCases": 2,
        "analyzed": 1,
        "alreadyAnalyzed": 1,
        "alreadyRunning": 0,
        "failed": 0,
        "errors": [],
    }
    assert analyzed_cases == [("CASE-B", "admin-1")]


@pytest.mark.parametrize("role", ["student", "staff", "coordinator"])
def test_non_admin_is_denied_existing_case_analysis_before_database_access(role):
    from fastapi.testclient import TestClient

    from app.database import get_db
    from app.dependencies.auth import get_current_user
    from app.main import app

    executed = False

    class ForbiddenDatabase:
        def execute(self, *_args, **_kwargs):
            nonlocal executed
            executed = True
            raise AssertionError("Denied request must not query existing cases.")

    def unused_db():
        yield ForbiddenDatabase()

    app.dependency_overrides[get_db] = unused_db
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "student",
        "name": "Student",
        "student_or_staff_id": "STU-1",
        "role": role,
        "department_id": None,
        "active": True,
    }
    try:
        response = TestClient(app).post("/intelligence/organization/analyze-existing")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 403
    assert executed is False


def test_admin_existing_case_analysis_uses_authenticated_admin_identity(monkeypatch):
    from fastapi.testclient import TestClient

    from app.database import get_db
    from app.dependencies.auth import get_current_user
    from app.main import app
    from app.routers import intelligence as intelligence_router

    requested_by = []

    async def fake_analyze_existing_cases(_db, user_id):
        requested_by.append(user_id)
        return {
            "totalCases": 1,
            "analyzed": 1,
            "alreadyAnalyzed": 0,
            "alreadyRunning": 0,
            "failed": 0,
            "errors": [],
        }

    monkeypatch.setattr(
        intelligence_router, "analyze_existing_cases", fake_analyze_existing_cases
    )

    def unused_db():
        yield None

    app.dependency_overrides[get_db] = unused_db
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "admin-user-1",
        "name": "Admin",
        "role": "admin",
        "department_id": None,
        "active": True,
    }
    try:
        response = TestClient(app).post("/intelligence/organization/analyze-existing")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.json()["analyzed"] == 1
    assert requested_by == ["admin-user-1"]
