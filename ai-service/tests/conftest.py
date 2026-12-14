from datetime import date, datetime, timezone

import pytest

from app.schemas import AnalysisRequest


@pytest.fixture
def base_request():
    return AnalysisRequest.model_validate(
        {
            "requestId": "c0c5b6b9-1216-46d3-bab0-80c13ac66902",
            "analyzedAt": datetime(2026, 12, 13, tzinfo=timezone.utc),
            "case": {
                "id": "CASE-DEMO-1",
                "status": "In Progress",
                "currentDepartmentId": "dept-finance",
                "assignedStaffId": "STF-DEMO",
                "nextAction": "Await Finance verification",
                "dueDate": date(2026, 12, 20),
            },
            "departments": [
                {"id": "dept-student-affairs", "name": "Student Affairs", "slaHours": 24},
                {"id": "dept-finance", "name": "Finance", "slaHours": 24},
                {"id": "dept-administration", "name": "Administration", "slaHours": 24},
            ],
            "tasks": [
                {
                    "id": "TASK-FINANCE",
                    "caseId": "CASE-DEMO-1",
                    "departmentId": "dept-finance",
                    "dueDate": "2026-12-10",
                    "completed": False,
                },
                {
                    "id": "TASK-ADMIN",
                    "caseId": "CASE-DEMO-1",
                    "departmentId": "dept-administration",
                    "dueDate": "2026-12-15",
                    "completed": False,
                },
            ],
            "referrals": [
                {
                    "id": "REF-1",
                    "caseId": "CASE-DEMO-1",
                    "sendingDepartmentId": "dept-student-affairs",
                    "receivingDepartmentId": "dept-finance",
                    "referralDate": "2026-12-10",
                    "lastUpdated": "2026-12-10T10:00:00Z",
                    "acknowledgmentStatus": "Pending",
                    "referralStatus": "Awaiting Acknowledgment",
                }
            ],
            "dependencies": [
                {"taskId": "TASK-ADMIN", "dependsOnTaskId": "TASK-FINANCE"}
            ],
        }
    )
