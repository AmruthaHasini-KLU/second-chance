import asyncio

import httpx
import pytest

from app.database import get_db
from app.dependencies import auth as auth_dependencies
from app.dependencies.auth import get_current_user
from app.main import app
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
