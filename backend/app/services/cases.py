from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.utils.database import camel_row

CASE_SELECT = """
SELECT c.id, c.appointment_id AS "appointmentId",
       c.student_id AS "studentId", c.student_name AS "studentName",
       c.student_ref AS "studentRef",
       c.originating_department_id AS "originatingDepartmentId",
       od.name AS "originatingDepartment",
       c.current_department_id AS "currentDepartmentId",
       cd.name AS "currentDepartment",
       c.assigned_staff_id AS "assignedStaffId",
       c.assigned_staff_name AS "assignedStaffName",
       c.assigned_coordinator_name AS "assignedCoordinatorName",
       c.status, c.reconnection_choice AS "reconnectionChoice",
       c.callback_preferred_time AS "callbackPreferredTime",
       c.callback_contact_method AS "callbackContactMethod",
       c.callback_note AS "callbackNote",
       c.alternative_support_choice AS "alternativeSupportChoice",
       c.rescheduled_appointment_id AS "rescheduledAppointmentId",
       c.next_action AS "nextAction", c.due_date AS "dueDate",
       (c.due_date < CURRENT_DATE AND c.status != 'Support Confirmed') AS "isOverdue",
       c.escalated,
       c.assigned_date AS "assignedDate", c.last_updated AS "lastUpdated",
       c.outcome_summary AS "outcomeSummary",
       c.outcome_confirmed_at AS "outcomeConfirmedAt",
       c.outcome_recorded_by AS "outcomeRecordedBy"
FROM recovery_cases c
JOIN departments od ON od.id = c.originating_department_id
JOIN departments cd ON cd.id = c.current_department_id
"""


def enrich_cases(db: Session, cases: list[dict], include_internal: bool) -> list[dict]:
    if not cases:
        return cases
    placeholders = ", ".join(f":case_{index}" for index in range(len(cases)))
    params = {f"case_{index}": case["id"] for index, case in enumerate(cases)}
    by_id = {case["id"]: case for case in cases}

    queries = {
        "studentVisibleUpdates": (
            f"""
            SELECT id, case_id AS "caseId", update_date AS date, message, author
            FROM student_updates WHERE case_id IN ({placeholders}) ORDER BY update_date
            """,
            "studentVisibleUpdates",
        ),
        "followUpTasks": (
            f"""
            SELECT id, case_id AS "caseId", title, assigned_to AS "assignedTo",
                   due_date AS "dueDate", completed, completed_at AS "completedAt",
                   department_id AS "departmentId"
            FROM follow_up_tasks WHERE case_id IN ({placeholders}) ORDER BY due_date
            """,
            "followUpTasks",
        ),
        "timeline": (
            f"""
            SELECT id, case_id AS "caseId", stage, completed,
                   event_timestamp AS timestamp, detail
            FROM case_timeline WHERE case_id IN ({placeholders}) ORDER BY id
            """,
            "timeline",
        ),
    }
    if include_internal:
        queries["internalStaffNotes"] = (
            f"""
            SELECT id, case_id AS "caseId", note_date AS date, note, author, role
            FROM internal_notes WHERE case_id IN ({placeholders}) ORDER BY note_date
            """,
            "internalStaffNotes",
        )

    for key in queries:
        for case in cases:
            case[key] = []
    if not include_internal:
        for case in cases:
            case["internalStaffNotes"] = []
    for query, key in queries.values():
        rows = db.execute(text(query), params).mappings()
        for row in rows:
            child = camel_row(row)
            by_id[child["caseId"]][key].append(
                {name: value for name, value in child.items() if name != "caseId"}
            )

    if include_internal:
        review_rows = db.execute(
            text(
                f"""
                SELECT finding.case_id AS "caseId", reviewer.name AS "reviewerName",
                       decision.decision, decision.recorded_at AS timestamp
                FROM handoff_review_decisions decision
                JOIN handoff_findings finding ON finding.id = decision.finding_id
                JOIN users reviewer ON reviewer.id = decision.reviewer_id
                WHERE finding.case_id IN ({placeholders})
                ORDER BY finding.case_id, decision.recorded_at, decision.id
                """
            ),
            params,
        ).mappings()
        for row in review_rows:
            review = camel_row(row)
            by_id[review["caseId"]]["timeline"].append(
                {
                    "stage": "Handoff Review",
                    "completed": True,
                    "timestamp": review["timestamp"],
                    "detail": (
                        f'{review["reviewerName"]} recorded decision: '
                        f'{review["decision"]}.'
                    ),
                }
            )

    for case in cases:
        callback_fields = (
            case.get("callbackPreferredTime"),
            case.get("callbackContactMethod"),
            case.get("callbackNote"),
        )
        case["callbackPreference"] = (
            {
                "preferredTime": callback_fields[0],
                "contactMethod": callback_fields[1],
                "note": callback_fields[2],
            }
            if any(callback_fields)
            else None
        )
        case["outcomeRecorded"] = (
            {
                "summary": case["outcomeSummary"],
                "confirmedAt": case["outcomeConfirmedAt"],
                "recordedBy": case["outcomeRecordedBy"],
            }
            if case.get("outcomeSummary")
            else None
        )
        case.pop("callbackPreferredTime", None)
        case.pop("callbackContactMethod", None)
        case.pop("callbackNote", None)
        case.pop("outcomeSummary", None)
        case.pop("outcomeConfirmedAt", None)
        case.pop("outcomeRecordedBy", None)
    return cases


def get_case(db: Session, case_id: str, user: dict | None = None) -> dict:
    row = db.execute(
        text(CASE_SELECT + " WHERE c.id = :id"),
        {"id": case_id},
    ).mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="Recovery case not found.")
    include_internal = user is not None and user["role"] != "student"
    return enrich_cases(db, [camel_row(row)], include_internal)[0]


def ensure_case_access(user: dict, case: dict) -> None:
    if user["role"] == "student" and case["studentId"] != user["student_or_staff_id"]:
        raise HTTPException(status_code=403, detail="Students may only access their own recovery cases.")
    if user["role"] == "staff" and case.get("assignedStaffId") != user["student_or_staff_id"]:
        raise HTTPException(status_code=403, detail="Staff may only manage cases assigned to them.")


def get_case_accessible(db: Session, case_id: str, user: dict) -> dict:
    case = get_case(db, case_id, user)
    ensure_case_access(user, case)
    return case


def check_staff_assignment(db: Session, staff_id: str | None, department_id: str) -> dict | None:
    if staff_id is None:
        return None
    row = db.execute(
        text(
            """
            SELECT id, student_or_staff_id, name FROM users
            WHERE student_or_staff_id = :id AND role = 'staff' AND active = true
              AND department_id = :department_id
            """
        ),
        {"id": staff_id, "department_id": department_id},
    ).mappings().first()
    if row is None:
        raise HTTPException(
            status_code=400,
            detail="Assigned staff must be active and belong to the case department.",
        )
    return dict(row)
