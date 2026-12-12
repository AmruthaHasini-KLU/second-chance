from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies.auth import get_current_user
from app.utils.database import camel_row

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


def _scope(user: dict, table_alias: str) -> tuple[str, dict]:
    if user["role"] == "student":
        return f" WHERE {table_alias}.student_id = :user_id", {"user_id": user["student_or_staff_id"]}
    if user["role"] == "staff":
        return (
            f" WHERE {table_alias}.assigned_staff_id = :user_id",
            {"user_id": user["student_or_staff_id"]},
        )
    return "", {}


@router.get("/stats")
def dashboard_stats(
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> dict:
    appointment_scope, params = _scope(user, "a")
    case_scope, _ = _scope(user, "c")

    appointment_counts = db.execute(
        text(
            """
            SELECT count(*) AS total,
                   count(*) FILTER (WHERE status = 'Missed') AS missed
            FROM appointments a
            """
            + appointment_scope
        ),
        params,
    ).mappings().one()
    case_counts = db.execute(
        text(
            """
            SELECT count(*) FILTER (WHERE status != 'Support Confirmed') AS active,
                   count(*) FILTER (WHERE status = 'Support Confirmed') AS completed,
                   count(*) FILTER (WHERE due_date < CURRENT_DATE AND status != 'Support Confirmed') AS overdue,
                   count(*) FILTER (WHERE status = 'Callback Requested') AS pending_callbacks
            FROM recovery_cases c
            """
            + case_scope
        ),
        params,
    ).mappings().one()
    referral_scope = ""
    if user["role"] == "student":
        referral_scope = " JOIN recovery_cases c ON c.id = r.case_id WHERE c.student_id = :user_id"
    elif user["role"] == "staff":
        referral_scope = " WHERE r.receiving_department_id = :department_id"
    referral_params = (
        {"user_id": user["student_or_staff_id"]}
        if user["role"] == "student"
        else {}
    )
    if user["role"] == "staff":
        referral_params["department_id"] = user.get("department_id")
    pending_referrals = db.execute(
        text(
            "SELECT count(*) FROM department_referrals r"
            + referral_scope
            + (" AND" if referral_scope and " WHERE " in referral_scope else " WHERE ")
            + " r.acknowledgment_status = 'Pending'"
        ),
        referral_params,
    ).scalar_one()

    department_cases = db.execute(
        text(
            """
            SELECT d.id AS "departmentId", d.name AS department, count(c.id) AS count
            FROM departments d
            LEFT JOIN recovery_cases c ON c.current_department_id = d.id
            """
            + (" AND c.student_id = :user_id" if user["role"] == "student" else "")
            + (" AND c.assigned_staff_id = :user_id" if user["role"] == "staff" else "")
            + " GROUP BY d.id, d.name ORDER BY d.name"
        ),
        params,
    ).mappings()
    appointment_statuses = db.execute(
        text(
            "SELECT status, count(*) AS count FROM appointments a"
            + appointment_scope
            + " GROUP BY status ORDER BY status"
        ),
        params,
    ).mappings()
    case_statuses = db.execute(
        text(
            "SELECT status, count(*) AS count FROM recovery_cases c"
            + case_scope
            + " GROUP BY status ORDER BY status"
        ),
        params,
    ).mappings()

    staff_params: dict = {}
    if user["role"] == "staff":
        staff_params["user_id"] = user["student_or_staff_id"]
    workload = db.execute(
        text(
            """
            SELECT u.student_or_staff_id AS "staffId", u.id AS "userId",
                   u.name AS "staffName",
                   count(c.id) FILTER (WHERE c.status != 'Support Confirmed') AS activeCases,
                   count(c.id) FILTER (WHERE c.due_date < CURRENT_DATE AND c.status != 'Support Confirmed') AS overdueCases
            FROM users u
            LEFT JOIN recovery_cases c ON c.assigned_staff_id = u.student_or_staff_id
            WHERE u.role = 'staff' AND u.active = true
            """
            + (" AND u.student_or_staff_id = :user_id" if user["role"] == "staff" else "")
            + " GROUP BY u.id, u.student_or_staff_id, u.name ORDER BY u.name"
        ),
        staff_params,
    ).mappings()
    return {
        "totalAppointments": appointment_counts["total"],
        "missedAppointments": appointment_counts["missed"],
        "activeRecoveryCases": case_counts["active"],
        "completedRecoveryCases": case_counts["completed"],
        "overdueCases": case_counts["overdue"],
        "pendingCallbacks": case_counts["pending_callbacks"],
        "pendingReferrals": pending_referrals,
        "departmentCaseDistribution": [camel_row(row) for row in department_cases],
        "appointmentStatusDistribution": [camel_row(row) for row in appointment_statuses],
        "recoveryCaseStatusDistribution": [camel_row(row) for row in case_statuses],
        "staffWorkload": [camel_row(row) for row in workload],
    }
