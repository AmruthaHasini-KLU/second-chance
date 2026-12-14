import asyncio

import httpx
import pytest

from app.database import get_db
from app.dependencies import auth as auth_dependencies
from app.dependencies.auth import get_current_user
from app.main import _configured_cors_origins, app, fastapi_app
from app.routers import appointments as appointments_router
from app.routers import auth as auth_router
from app.schemas.common import AppointmentCreate, CaseRescheduleRequest, ReferralCreate
from app.services.cases import ensure_case_access
from fastapi import HTTPException


@pytest.fixture
def client():
    class LocalClient:
        def request(self, method, url, **kwargs):
            async def send():
                transport = httpx.ASGITransport(app=app)
                async with httpx.AsyncClient(
                    transport=transport,
                    base_url="http://test",
                ) as async_client:
                    return await async_client.request(method, url, **kwargs)

            return asyncio.run(send())

        def get(self, url, **kwargs):
            return self.request("GET", url, **kwargs)

        def post(self, url, **kwargs):
            return self.request("POST", url, **kwargs)

        def patch(self, url, **kwargs):
            return self.request("PATCH", url, **kwargs)

        def options(self, url, **kwargs):
            return self.request("OPTIONS", url, **kwargs)

    def fake_db():
        yield None

    app.dependency_overrides[get_db] = fake_db
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "test-admin",
        "name": "Test Admin",
        "role": "admin",
        "department_id": None,
        "active": True,
    }
    yield LocalClient()
    app.dependency_overrides.clear()


def test_health_and_swagger_are_available(client):
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/docs").status_code == 200
    assert "/cases" in client.get("/openapi.json").json()["paths"]


def test_cors_origins_include_local_and_configured_origins(monkeypatch):
    monkeypatch.setenv(
        "CORS_ORIGINS",
        " https://second-chance.example, http://localhost:5173, https://preview.example ",
    )

    origins = _configured_cors_origins()

    assert origins == [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
        "https://second-chance.example",
        "https://preview.example",
    ]


def test_cors_origins_reject_wildcards(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "https://second-chance.example, *")

    with pytest.raises(ValueError, match="explicit origins"):
        _configured_cors_origins()


def test_cors_preflight_allows_frontend_origin_and_authorization_header(client):
    response = client.options(
        "/intelligence/organization",
        headers={
            "Origin": "http://127.0.0.1:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://127.0.0.1:5173"
    assert response.headers["access-control-allow-credentials"] == "true"
    assert "GET" in response.headers["access-control-allow-methods"]
    assert "authorization" in response.headers["access-control-allow-headers"].lower()


def test_organization_intelligence_get_has_cors_header_and_no_import_error(client):
    class EmptyResult:
        def mappings(self):
            return self

        def all(self):
            return []

        def scalar_one(self):
            return 0

    class EmptyDatabase:
        def execute(self, _statement):
            return EmptyResult()

    def empty_db():
        yield EmptyDatabase()

    app.dependency_overrides[get_db] = empty_db
    response = client.get(
        "/intelligence/organization",
        headers={"Origin": "http://localhost:5173"},
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert response.json()["summary"]["totalCasesAnalyzed"] == 0
    assert len(response.json()["categories"]) == 6


def test_cors_headers_are_added_to_unhandled_error_responses(client):
    async def fail_unexpectedly():
        raise RuntimeError("test-only failure")

    fastapi_app.add_api_route(
        "/_test-cors-unhandled-error",
        fail_unexpectedly,
        methods=["GET"],
    )

    async def request():
        transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.get(
                "/_test-cors-unhandled-error",
                headers={"Origin": "http://127.0.0.1:5173"},
            )

    try:
        response = asyncio.run(request())
    finally:
        fastapi_app.router.routes = [
            route
            for route in fastapi_app.router.routes
            if getattr(route, "path", None) != "/_test-cors-unhandled-error"
        ]

    assert response.status_code == 500
    assert response.headers["access-control-allow-origin"] == "http://127.0.0.1:5173"


def test_get_system_settings_returns_schema_fields_without_database_id(client):
    settings = {
        "autoCreateRecoveryOnMissed": True,
        "noSilentClosurePolicy": True,
        "noForcedReasonPolicy": False,
        "defaultFollowUpSlaHours": 24,
        "escalationThresholdHours": 48,
        "studentNotificationsEnabled": True,
    }

    class SettingsResult:
        def mappings(self):
            return self

        def first(self):
            return settings

    class SettingsDatabase:
        def execute(self, statement):
            assert "SELECT id," not in statement.text
            return SettingsResult()

    def settings_db():
        yield SettingsDatabase()

    app.dependency_overrides[get_db] = settings_db
    response = client.get("/system-settings")

    assert response.status_code == 200
    assert response.json() == settings


def test_logout_accepts_supabase_no_content_response(client, monkeypatch):
    class NoContentResponse:
        status_code = 204
        is_error = False

        def json(self):
            raise ValueError("204 responses do not contain JSON.")

    class SupabaseClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def request(self, method, url, headers, json):
            assert method == "POST"
            assert url.endswith("/auth/v1/logout")
            assert headers["Authorization"] == "Bearer test-access-token"
            assert json == {}
            return NoContentResponse()

    monkeypatch.setattr(auth_dependencies.httpx, "Client", SupabaseClient)
    app.dependency_overrides[get_current_user] = lambda: {
        "access_token": "test-access-token",
    }

    response = client.post("/auth/logout")

    assert response.status_code == 204
    assert response.content == b""


def test_get_notifications_returns_paginated_database_rows(client):
    notification = {
        "id": "notification-test",
        "targetRole": "student",
        "targetUserId": "STU-TEST-1",
        "title": "Test notification",
        "message": "Test message",
        "type": "recovery",
        "read": False,
        "createdAt": "2026-12-12T10:00:00+00:00",
        "relatedCaseId": None,
    }
    queries = []

    class NotificationsResult:
        def mappings(self):
            return self

        def __iter__(self):
            return iter([notification])

        def scalar_one(self):
            return 1

    class NotificationsDatabase:
        def execute(self, statement, params=None):
            queries.append((statement.text, params))
            return NotificationsResult()

    def notifications_db():
        yield NotificationsDatabase()

    app.dependency_overrides[get_db] = notifications_db
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "test-student",
        "name": "Test Student",
        "student_or_staff_id": "STU-TEST-1",
        "role": "student",
        "department_id": None,
        "active": True,
    }

    response = client.get("/notifications?limit=200&offset=0")

    assert response.status_code == 200
    assert response.json() == {
        "count": 1,
        "limit": 200,
        "offset": 0,
        "items": [notification],
    }
    assert len(queries) == 2
    assert "FROM notifications" in queries[0][0]
    assert "FROM notifications" in queries[1][0]


def test_protected_endpoint_requires_bearer_auth(client):
    app.dependency_overrides.pop(get_current_user)
    response = client.get("/auth/me")
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "test-admin",
        "name": "Test Admin",
        "role": "admin",
        "department_id": None,
        "active": True,
    }
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_login_returns_supabase_tokens_and_database_user(client, monkeypatch):
    monkeypatch.setattr(
        auth_router,
        "authenticate_email_password",
        lambda db, email, password: (
            {
                "access_token": "test-access",
                "refresh_token": "test-refresh",
                "token_type": "bearer",
                "expires_in": 3600,
            },
            {
                "id": "student-1",
                "name": "Test Student",
                "initials": "TS",
                "email": email,
                "student_or_staff_id": "STU-1",
                "role": "student",
                "department": None,
                "department_id": None,
                "title": "",
                "phone": None,
                "preferred_contact": None,
                "active": True,
            },
        ),
    )

    response = client.post(
        "/auth/login",
        json={"email": "student@example.test", "password": "not-a-real-password"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["accessToken"] == "test-access"
    assert body["refreshToken"] == "test-refresh"
    assert body["user"]["role"] == "student"
    assert "password" not in body["user"]


def test_invalid_department_name_is_rejected(client):
    response = client.post(
        "/departments",
        json={
            "id": "dept-invalid",
            "name": "Unlisted Department",
            "leadName": "Test Lead",
            "slaHours": 24,
            "active": True,
            "modes": ["Online"],
        },
    )
    assert response.status_code == 422


def test_student_cannot_access_another_students_case():
    user = {
        "id": "user-internal-1",
        "student_or_staff_id": "STU-1",
        "role": "student",
    }
    case = {"studentId": "STU-2"}
    with pytest.raises(HTTPException) as error:
        ensure_case_access(user, case)
    assert error.value.status_code == 403


def test_student_cannot_list_staff_cases_or_internal_notes(client):
    executed = False

    class ForbiddenDatabase:
        def execute(self, *_args, **_kwargs):
            nonlocal executed
            executed = True
            raise AssertionError("Unauthorized request must not query case data.")

    def forbidden_db():
        yield ForbiddenDatabase()

    app.dependency_overrides[get_db] = forbidden_db
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "test-student",
        "name": "Test Student",
        "student_or_staff_id": "STU-1",
        "role": "student",
        "department_id": None,
        "active": True,
    }

    response = client.get("/cases/by-staff/STF-1")

    assert response.status_code == 403
    assert executed is False


@pytest.mark.parametrize(
    ("role", "reference", "expected_status"),
    [
        ("staff", "STF-2", 403),
        ("staff", "STF-1", 200),
        ("coordinator", "CRD-1", 200),
        ("admin", "ADM-1", 200),
    ],
)
def test_staff_case_list_preserves_authorized_roles(
    client, role, reference, expected_status
):
    statements = []

    class EmptyResult:
        def mappings(self):
            return self

        def __iter__(self):
            return iter(())

    class CaseDatabase:
        def execute(self, statement, params=None):
            statements.append((statement.text, params))
            return EmptyResult()

    def case_db():
        yield CaseDatabase()

    app.dependency_overrides[get_db] = case_db
    app.dependency_overrides[get_current_user] = lambda: {
        "id": f"user-{role}",
        "name": f"Test {role}",
        "student_or_staff_id": "STF-1" if role == "staff" else reference,
        "role": role,
        "department_id": "dept-1",
        "active": True,
    }

    response = client.get(f"/cases/by-staff/{reference}")

    assert response.status_code == expected_status
    if expected_status == 200:
        assert len(statements) == 1
        assert statements[0][1] == {"staff_id": reference}


def test_student_access_uses_reference_id_not_internal_user_id():
    user = {
        "id": "user-internal-1",
        "student_or_staff_id": "STU-1",
        "role": "student",
    }
    ensure_case_access(user, {"studentId": "STU-1"})


def test_staff_cannot_access_admin_audit_logs(client):
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "test-staff",
        "name": "Test Staff",
        "role": "staff",
        "department_id": "dept-1",
        "student_or_staff_id": "STF-1",
        "active": True,
    }
    response = client.get("/audit-logs")
    assert response.status_code == 403


def test_student_cannot_list_platform_users(client):
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "test-student",
        "name": "Test Student",
        "role": "student",
        "department_id": None,
        "student_or_staff_id": "STU-1",
        "active": True,
    }
    response = client.get("/users")
    assert response.status_code == 403


def test_coordinator_cannot_update_role_permissions(client):
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "test-coordinator",
        "name": "Test Coordinator",
        "role": "coordinator",
        "department_id": "dept-5",
        "student_or_staff_id": "CRD-1",
        "active": True,
    }
    response = client.patch("/role-permissions/perm-1", json={"student": False})
    assert response.status_code == 403


def test_frontend_appointment_payload_fields_are_accepted():
    appointment = AppointmentCreate.model_validate(
        {
            "department": "Academic Support",
            "category": "Academic Stress",
            "type": "Online",
            "date": "2026-12-18",
            "timeSlot": "10:00 AM – 11:00 AM",
        }
    )
    assert appointment.department == "Academic Support"
    assert appointment.type == "Online"


def test_created_appointment_preserves_full_student_reference():
    student = {"student_or_staff_id": "STU-2026-0412"}
    assert appointments_router._student_reference(student) == "STU-2026-0412"


def test_frontend_case_action_payloads_are_accepted():
    reschedule = CaseRescheduleRequest.model_validate(
        {
            "newDate": "2026-12-19",
            "newTimeSlot": "02:00 PM – 03:00 PM",
            "newType": "In-Person",
        }
    )
    referral = ReferralCreate.model_validate(
        {
            "caseId": "REC-1",
            "receivingDepartment": "Career Guidance",
            "assignedTeam": "Career Advisors",
            "reason": "Student requested career support.",
        }
    )
    assert reschedule.new_type == "In-Person"
    assert referral.case_id == "REC-1"
