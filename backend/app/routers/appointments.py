from datetime import date

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies.auth import get_current_user, require_roles
from app.schemas.common import (
    AppointmentCreate,
    AppointmentResponse,
    AppointmentStatus,
    AppointmentUpdate,
    PaginatedResponse,
    RescheduleRequest,
)
from app.services.handoff_intelligence import run_triggered_analysis
from app.utils.database import audit, camel_row, new_id, notify, now_utc, timeline_stage

router = APIRouter(prefix="/appointments", tags=["Appointments"])

_SELECT = """
SELECT a.id, a.student_id AS "studentId", a.student_name AS "studentName",
       a.student_ref AS "studentRef", a.department_id AS "departmentId",
       d.name AS department, a.category, a.appointment_type AS "type",
       a.appointment_date AS "date", a.time_slot AS "timeSlot",
       a.status, a.created_at AS "createdAt",
       a.recovery_case_id AS "recoveryCaseId",
       a.assigned_staff_id AS "assignedStaffId",
       u.name AS "assignedStaffName"
FROM appointments a
JOIN departments d ON d.id = a.department_id
LEFT JOIN users u ON u.student_or_staff_id = a.assigned_staff_id
"""


def _appointment(db: Session, appointment_id: str) -> dict:
    row = db.execute(
        text(_SELECT + " WHERE a.id = :id"),
        {"id": appointment_id},
    ).mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="Appointment not found.")
    return camel_row(row)


def _authorize_appointment(user: dict, row: dict) -> None:
    if user["role"] == "student" and row["studentId"] != user["student_or_staff_id"]:
        raise HTTPException(status_code=403, detail="Students may only access their own appointments.")
    if user["role"] == "staff" and row.get("assignedStaffId") != user["student_or_staff_id"]:
        raise HTTPException(status_code=403, detail="Staff may only access appointments assigned to them.")


def _student_reference(user: dict) -> str:
    return user["student_or_staff_id"]


def _validate_staff(db: Session, staff_id: str | None, department_id: str) -> None:
    if staff_id is None:
        return
    valid = db.execute(
        text(
            """
            SELECT 1 FROM users
            WHERE student_or_staff_id = :staff_id AND role = 'staff' AND active = true
              AND department_id = :department_id
            """
        ),
        {"staff_id": staff_id, "department_id": department_id},
    ).first()
    if valid is None:
        raise HTTPException(
            status_code=400,
            detail="Assigned staff must be active and belong to the appointment department.",
        )


@router.get("", response_model=PaginatedResponse)
def list_appointments(
    student_id: str | None = None,
    department_id: str | None = None,
    appointment_date: date | None = None,
    appointment_status: AppointmentStatus | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> dict:
    filters = []
    params: dict = {"limit": limit, "offset": offset}
    if user["role"] == "student":
        filters.append("a.student_id = :current_user_id")
        params["current_user_id"] = user["student_or_staff_id"]
    elif user["role"] == "staff":
        filters.append("a.assigned_staff_id = :current_user_id")
        params["current_user_id"] = user["student_or_staff_id"]
    if student_id:
        filters.append("a.student_id = :student_id")
        params["student_id"] = student_id
    if department_id:
        filters.append("a.department_id = :department_id")
        params["department_id"] = department_id
    if appointment_date:
        filters.append("a.appointment_date = :appointment_date")
        params["appointment_date"] = appointment_date
    if appointment_status:
        filters.append("a.status = :status")
        params["status"] = appointment_status
    where = (" WHERE " + " AND ".join(filters)) if filters else ""
    rows = db.execute(
        text(_SELECT + where + " ORDER BY a.appointment_date DESC, a.time_slot LIMIT :limit OFFSET :offset"),
        params,
    ).mappings()
    count = db.execute(
        text("SELECT count(*) FROM appointments a" + where),
        params,
    ).scalar_one()
    return {"count": count, "limit": limit, "offset": offset, "items": [camel_row(row) for row in rows]}


@router.get("/{appointment_id}", response_model=AppointmentResponse)
def get_appointment(
    appointment_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> dict:
    appointment = _appointment(db, appointment_id)
    _authorize_appointment(user, appointment)
    return appointment


@router.post("", status_code=status.HTTP_201_CREATED, response_model=AppointmentResponse)
def create_appointment(
    payload: AppointmentCreate,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("student")),
) -> dict:
    department = db.execute(
        text(
            """
            SELECT id, name, modes FROM departments
            WHERE active = true
              AND ((:department_id IS NOT NULL AND id = :department_id)
                   OR (:department_name IS NOT NULL AND name = :department_name))
            """
        ),
        {
            "department_id": payload.department_id,
            "department_name": payload.department,
        },
    ).mappings().first()
    if department is None:
        raise HTTPException(status_code=400, detail="Department is not active or does not exist.")
    if payload.type not in department["modes"]:
        raise HTTPException(status_code=400, detail="Appointment mode is not offered by this department.")
    _validate_staff(db, payload.assigned_staff_id, department["id"])

    student = user
    appointment_id = new_id("APT")
    try:
        db.execute(
            text(
                """
                INSERT INTO appointments
                    (id, student_id, student_name, student_ref, department_id, category,
                     appointment_type, appointment_date, time_slot, status, created_at,
                     recovery_case_id, assigned_staff_id)
                VALUES
                    (:id, :student_id, :student_name, :student_ref, :department_id, :category,
                     :appointment_type, :appointment_date, :time_slot, 'Confirmed', :created_at,
                     NULL, :assigned_staff_id)
                """
            ),
            {
                "id": appointment_id,
                "student_id": student["student_or_staff_id"],
                "student_name": student["name"],
                "student_ref": _student_reference(student),
                "department_id": department["id"],
                "category": payload.category,
                "appointment_type": payload.type,
                "appointment_date": payload.date,
                "time_slot": payload.time_slot,
                "assigned_staff_id": payload.assigned_staff_id,
                "created_at": now_utc(),
            },
        )
        notifications_enabled = db.execute(
            text("SELECT student_notifications_enabled FROM system_settings WHERE id = 1")
        ).scalar_one()
        if notifications_enabled:
            notify(
                db,
                target_role="student",
                target_user_id=student["student_or_staff_id"],
                title="Appointment Confirmed",
                message=(
                    f"Your {department['name']} appointment on {payload.date} "
                    f"({payload.time_slot}) is confirmed."
                ),
                notification_type="reschedule",
            )
        audit(db, user, "Appointment booked", appointment_id, department["id"])
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail="Appointment violates database constraints.") from exc
    return _appointment(db, appointment_id)


@router.patch("/{appointment_id}", response_model=AppointmentResponse)
def update_appointment(
    appointment_id: str,
    payload: AppointmentUpdate,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    current = _appointment(db, appointment_id)
    _authorize_appointment(user, current)
    values = payload.model_dump(exclude_unset=True)
    if not values:
        raise HTTPException(status_code=400, detail="At least one field is required.")
    database_values = dict(values)
    if "type" in database_values:
        database_values["appointment_type"] = database_values.pop("type")
    if "date" in database_values:
        database_values["appointment_date"] = database_values.pop("date")
    if "assigned_staff_id" in database_values:
        _validate_staff(db, database_values["assigned_staff_id"], current["departmentId"])
    assignments = ", ".join(f"{key} = :{key}" for key in database_values)
    try:
        db.execute(
            text(f"UPDATE appointments SET {assignments} WHERE id = :id"),
            {**database_values, "id": appointment_id},
        )
        audit(db, user, "Appointment updated", appointment_id, ", ".join(values))
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail="Appointment update violates database constraints.") from exc
    return _appointment(db, appointment_id)


@router.post("/{appointment_id}/reschedule", response_model=AppointmentResponse)
def reschedule_appointment(
    appointment_id: str,
    payload: RescheduleRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> dict:
    current = _appointment(db, appointment_id)
    _authorize_appointment(user, current)
    if current["status"] == "Completed":
        raise HTTPException(status_code=409, detail="Completed appointments cannot be rescheduled.")
    values = payload.model_dump(exclude_unset=True)
    assignments = ["appointment_date = :date", "time_slot = :time_slot", "status = 'Rescheduled'"]
    params = {**values, "id": appointment_id}
    if values.get("type"):
        assignments.append("appointment_type = :appointment_type")
        params["appointment_type"] = values["type"]
    db.execute(text(f"UPDATE appointments SET {', '.join(assignments)} WHERE id = :id"), params)
    if current["recoveryCaseId"]:
        db.execute(
            text(
                """
                UPDATE recovery_cases
                SET status = 'Rescheduled', rescheduled_appointment_id = :appointment_id,
                    last_updated = :last_updated
                WHERE id = :case_id
                """
            ),
            {"appointment_id": appointment_id, "last_updated": now_utc(), "case_id": current["recoveryCaseId"]},
        )
        timeline_stage(
            db, current["recoveryCaseId"], "Student Response", True, now_utc(), "Student requested a reschedule."
        )
    audit(db, user, "Appointment rescheduled", appointment_id, str(payload.appointment_date))
    db.commit()
    if current["recoveryCaseId"]:
        background_tasks.add_task(run_triggered_analysis, current["recoveryCaseId"])
    return _appointment(db, appointment_id)


@router.post("/{appointment_id}/missed")
def mark_appointment_missed(
    appointment_id: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    appointment = _appointment(db, appointment_id)
    _authorize_appointment(user, appointment)
    if appointment["status"] == "Completed":
        raise HTTPException(status_code=409, detail="Completed appointments cannot be marked missed.")
    if appointment["recoveryCaseId"]:
        return {"appointment": appointment, "recoveryCaseId": appointment["recoveryCaseId"]}

    settings = db.execute(
        text(
            """
            SELECT default_follow_up_sla_hours, auto_create_recovery_on_missed,
                   student_notifications_enabled
            FROM system_settings WHERE id = 1
            """
        )
    ).mappings().one()
    if not settings["auto_create_recovery_on_missed"]:
        db.execute(
            text("UPDATE appointments SET status = 'Missed' WHERE id = :id"),
            {"id": appointment_id},
        )
        audit(db, user, "Appointment marked missed", appointment_id, "Automatic recovery creation is disabled.")
        db.commit()
        return {"appointment": _appointment(db, appointment_id), "recoveryCaseId": None}
    case_id = new_id("CASE")
    try:
        db.execute(
            text("UPDATE appointments SET status = 'Missed' WHERE id = :id"),
            {"id": appointment_id},
        )
        db.execute(
            text(
                """
                INSERT INTO recovery_cases
                    (id, appointment_id, student_id, student_name, student_ref,
                     originating_department_id, current_department_id, assigned_staff_id,
                     assigned_staff_name, assigned_coordinator_name, status, reconnection_choice,
                     callback_preferred_time, callback_contact_method, callback_note,
                     alternative_support_choice, rescheduled_appointment_id, next_action,
                     due_date, is_overdue, escalated, assigned_date, last_updated,
                     outcome_summary, outcome_confirmed_at, outcome_recorded_by)
                VALUES
                    (:id, :appointment_id, :student_id, :student_name, :student_ref,
                     :department_id, :department_id, :assigned_staff_id, :staff_name, NULL,
                     'Case Created', NULL, NULL, NULL, NULL, NULL, NULL,
                     'Contact student and offer recovery options',
                     (CURRENT_DATE + (:sla_hours * interval '1 hour'))::date,
                     false, false, CURRENT_DATE, :last_updated, NULL, NULL, NULL)
                """
            ),
            {
                "id": case_id,
                "appointment_id": appointment_id,
                "student_id": appointment["studentId"],
                "student_name": appointment["studentName"],
                "student_ref": appointment["studentRef"],
                "department_id": appointment["departmentId"],
                "assigned_staff_id": appointment["assignedStaffId"],
                "staff_name": appointment["assignedStaffName"],
                "sla_hours": settings["default_follow_up_sla_hours"],
                "last_updated": now_utc(),
            },
        )
        db.execute(
            text("UPDATE appointments SET recovery_case_id = :case_id WHERE id = :id"),
            {"case_id": case_id, "id": appointment_id},
        )
        timestamp = now_utc()
        timeline_stage(db, case_id, "Appointment Booked", True, timestamp, "Appointment booked.")
        timeline_stage(db, case_id, "Appointment Missed", True, timestamp, "Appointment recorded as missed.")
        timeline_stage(db, case_id, "Recovery Case Created", True, timestamp, "Recovery case created.")
        for stage in (
            "Student Notified",
            "Student Response",
            "Follow-up Assigned",
            "Department Referral",
            "Referral Acknowledged",
            "Support Delivered",
            "Case Outcome Recorded",
        ):
            timeline_stage(db, case_id, stage, False, None, None)
        if settings["student_notifications_enabled"]:
            notify(
                db,
                target_role="student",
                target_user_id=appointment["studentId"],
                title="Appointment missed",
                message="Please choose how you would like to reconnect with student support.",
                notification_type="missed",
                related_case_id=case_id,
            )
            timeline_stage(db, case_id, "Student Notified", True, timestamp, "Recovery notification created.")
        audit(db, user, "Recovery case created", case_id, f"missed appointment {appointment_id}")
        db.commit()
        background_tasks.add_task(run_triggered_analysis, case_id)
    except IntegrityError as exc:
        db.rollback()
        existing = db.execute(
            text("SELECT id FROM recovery_cases WHERE appointment_id = :appointment_id"),
            {"appointment_id": appointment_id},
        ).scalar()
        if existing:
            return {"appointment": _appointment(db, appointment_id), "recoveryCaseId": existing}
        raise HTTPException(status_code=400, detail="Could not create recovery case.") from exc
    return {"appointment": _appointment(db, appointment_id), "recoveryCaseId": case_id}


@router.post("/{appointment_id}/complete")
def mark_appointment_completed(
    appointment_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    appointment = _appointment(db, appointment_id)
    _authorize_appointment(user, appointment)
    db.execute(text("UPDATE appointments SET status = 'Completed' WHERE id = :id"), {"id": appointment_id})
    audit(db, user, "Appointment completed", appointment_id, "Marked completed.")
    db.commit()
    return _appointment(db, appointment_id)
