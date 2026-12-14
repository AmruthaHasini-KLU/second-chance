from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies.auth import get_current_user, require_roles
from app.schemas.common import (
    AlternativeSupportRequest,
    AppointmentResponse,
    CallbackRequest,
    CaseOutcome,
    CaseRescheduleRequest,
    CaseUpdate,
    PaginatedResponse,
    RecoveryCaseCreate,
    RecoveryCaseResponse,
)
from app.services.cases import (
    CASE_SELECT,
    check_staff_assignment,
    enrich_cases,
    get_case,
    get_case_accessible,
)
from app.services.handoff_intelligence import run_triggered_analysis
from app.utils.database import audit, camel_row, new_id, now_utc, timeline_stage

router = APIRouter(prefix="/cases", tags=["Recovery Cases"])


@router.get("", response_model=PaginatedResponse)
def list_cases(
    student_id: str | None = None,
    staff_id: str | None = None,
    department_id: str | None = None,
    case_status: str | None = Query(default=None, alias="status"),
    overdue_only: bool = False,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> dict:
    filters = []
    params: dict = {"limit": limit, "offset": offset}
    if user["role"] == "student":
        filters.append("c.student_id = :current_user_id")
        params["current_user_id"] = user["student_or_staff_id"]
    elif user["role"] == "staff":
        filters.append("c.assigned_staff_id = :current_user_id")
        params["current_user_id"] = user["student_or_staff_id"]
    if student_id:
        filters.append("c.student_id = :student_id")
        params["student_id"] = student_id
    if staff_id:
        filters.append("c.assigned_staff_id = :staff_id")
        params["staff_id"] = staff_id
    if department_id:
        filters.append("c.current_department_id = :department_id")
        params["department_id"] = department_id
    if case_status:
        filters.append("c.status = :status")
        params["status"] = case_status
    if overdue_only:
        filters.append("(c.due_date < CURRENT_DATE AND c.status != 'Support Confirmed')")
    where = (" WHERE " + " AND ".join(filters)) if filters else ""
    rows = db.execute(
        text(CASE_SELECT + where + " ORDER BY c.last_updated DESC LIMIT :limit OFFSET :offset"),
        params,
    ).mappings()
    count = db.execute(text("SELECT count(*) FROM recovery_cases c" + where), params).scalar_one()
    include_internal = user["role"] != "student"
    items = enrich_cases(db, [camel_row(row) for row in rows], include_internal)
    return {"count": count, "limit": limit, "offset": offset, "items": items}


@router.get("/{case_id}", response_model=RecoveryCaseResponse)
def get_recovery_case(
    case_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> dict:
    return get_case_accessible(db, case_id, user)


def _insert_student_update(db: Session, case_id: str, message: str, author: str) -> None:
    db.execute(
        text(
            """
            INSERT INTO student_updates (id, case_id, update_date, message, author)
            VALUES (:id, :case_id, :date, :message, :author)
            """
        ),
        {
            "id": new_id("UPD"),
            "case_id": case_id,
            "date": now_utc(),
            "message": message,
            "author": author,
        },
    )


@router.post("/{case_id}/callback", response_model=RecoveryCaseResponse)
def request_case_callback(
    case_id: str,
    payload: CallbackRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("student")),
) -> dict:
    case = get_case_accessible(db, case_id, user)
    timestamp = now_utc()
    next_action = f"Complete {payload.contact_method} callback ({payload.preferred_time})"
    message = (
        f"We have received your callback request for {payload.preferred_time} "
        f"via {payload.contact_method}."
    )
    db.execute(
        text(
            """
            UPDATE recovery_cases
            SET reconnection_choice = 'Request Callback', status = 'Callback Requested',
                callback_preferred_time = :preferred_time,
                callback_contact_method = :contact_method, callback_note = :note,
                next_action = :next_action, last_updated = :timestamp
            WHERE id = :id
            """
        ),
        {
            "preferred_time": payload.preferred_time,
            "contact_method": payload.contact_method,
            "note": payload.note,
            "next_action": next_action,
            "timestamp": timestamp,
            "id": case_id,
        },
    )
    timeline_stage(
        db, case_id, "Student Response", True, timestamp,
        f"Callback requested ({payload.preferred_time} via {payload.contact_method}).",
    )
    timeline_stage(
        db, case_id, "Follow-up Assigned", True, timestamp,
        f"Callback queued for {case.get('assignedStaffName') or 'support staff'}.",
    )
    _insert_student_update(db, case_id, message, "SECOND CHANCE Recovery System")
    notifications_enabled = db.execute(
        text("SELECT student_notifications_enabled FROM system_settings WHERE id = 1")
    ).scalar_one()
    if notifications_enabled:
        notify(
            db,
            target_role="student",
            target_user_id=case["studentId"],
            title="Callback Request Received",
            message=f"An advisor will contact you via {payload.contact_method} during {payload.preferred_time}.",
            notification_type="callback",
            related_case_id=case_id,
        )
    if case.get("assignedStaffId"):
        notify(
            db,
            target_role="staff",
            target_user_id=case["assignedStaffId"],
            title="New Callback Request",
            message=f"Case {case_id} ({case['studentRef']}) requested a callback.",
            notification_type="callback",
            related_case_id=case_id,
        )
    audit(db, user, "Callback requested", case_id, f"{payload.contact_method} ({payload.preferred_time})")
    db.commit()
    background_tasks.add_task(run_triggered_analysis, case_id)
    return get_case(db, case_id, user)


@router.post("/{case_id}/alternative-support", response_model=RecoveryCaseResponse)
def choose_alternative_support(
    case_id: str,
    payload: AlternativeSupportRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("student")),
) -> dict:
    get_case_accessible(db, case_id, user)
    timestamp = now_utc()
    message = (
        f'Thank you for letting us know your preference: "{payload.option_label}". '
        "Our team is setting this up for you."
    )
    db.execute(
        text(
            """
            UPDATE recovery_cases
            SET reconnection_choice = 'Alternative Support',
                alternative_support_choice = :choice,
                status = 'Alternative Support Selected',
                next_action = :next_action, last_updated = :timestamp
            WHERE id = :id
            """
        ),
        {
            "choice": payload.option_label,
            "next_action": f"Coordinate {payload.option_label}",
            "timestamp": timestamp,
            "id": case_id,
        },
    )
    timeline_stage(
        db, case_id, "Student Response", True, timestamp,
        f"Selected alternative support: {payload.option_label}",
    )
    timeline_stage(
        db, case_id, "Follow-up Assigned", True, timestamp,
        f"Coordinator reviewing {payload.option_label}",
    )
    _insert_student_update(db, case_id, message, "SECOND CHANCE Recovery System")
    notifications_enabled = db.execute(
        text("SELECT student_notifications_enabled FROM system_settings WHERE id = 1")
    ).scalar_one()
    if notifications_enabled:
        notify(
            db,
            target_role="student",
            target_user_id=user["student_or_staff_id"],
            title="Alternative Support Option Saved",
            message=f'We are arranging "{payload.option_label}" for case {case_id}.',
            notification_type="recovery",
            related_case_id=case_id,
        )
    audit(db, user, "Alternative support selected", case_id, payload.option_label)
    db.commit()
    background_tasks.add_task(run_triggered_analysis, case_id)
    return get_case(db, case_id, user)


@router.post("/{case_id}/reschedule", response_model=AppointmentResponse)
def reschedule_recovery_case(
    case_id: str,
    payload: CaseRescheduleRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("student", "staff", "coordinator", "admin")),
) -> dict:
    case = get_case_accessible(db, case_id, user)
    slot_taken = db.execute(
        text(
            """
            SELECT 1 FROM appointments
            WHERE department_id = :department_id AND appointment_date = :date
              AND time_slot = :time_slot AND status IN ('Confirmed', 'Rescheduled')
            LIMIT 1
            """
        ),
        {
            "department_id": case["currentDepartmentId"],
            "date": payload.new_date,
            "time_slot": payload.new_time_slot,
        },
    ).first()
    if slot_taken:
        raise HTTPException(status_code=409, detail="That appointment slot is already taken.")
    original = db.execute(
        text("SELECT category FROM appointments WHERE id = :id"),
        {"id": case["appointmentId"]},
    ).mappings().first()
    if original is None:
        raise HTTPException(status_code=409, detail="Original appointment is missing.")
    appointment_id = new_id("APT")
    timestamp = now_utc()
    message = (
        f"Your appointment has been rescheduled to {payload.new_date} at "
        f"{payload.new_time_slot} ({payload.new_type}). Confirmation ID: {appointment_id}."
    )
    try:
        db.execute(
            text(
                """
                INSERT INTO appointments
                    (id, student_id, student_name, student_ref, department_id,
                     category, appointment_type, appointment_date, time_slot,
                     status, created_at, recovery_case_id, assigned_staff_id)
                VALUES
                    (:id, :student_id, :student_name, :student_ref, :department_id,
                     :category, :type, :date, :time_slot, 'Confirmed',
                     :created_at, NULL, :staff_id)
                """
            ),
            {
                "id": appointment_id,
                "student_id": case["studentId"],
                "student_name": case["studentName"],
                "student_ref": case["studentRef"],
                "department_id": case["currentDepartmentId"],
                "category": original["category"],
                "type": payload.new_type,
                "date": payload.new_date,
                "time_slot": payload.new_time_slot,
                "created_at": timestamp,
                "staff_id": case["assignedStaffId"],
            },
        )
        db.execute(
            text("UPDATE appointments SET status = 'Rescheduled' WHERE id = :id"),
            {"id": case["appointmentId"]},
        )
        db.execute(
            text(
                """
                UPDATE recovery_cases
                SET status = 'Rescheduled', reconnection_choice = 'Reschedule Appointment',
                    rescheduled_appointment_id = :appointment_id,
                    next_action = :next_action, last_updated = :timestamp
                WHERE id = :id
                """
            ),
            {
                "appointment_id": appointment_id,
                "next_action": f"Confirm support readiness for rescheduled session {appointment_id}",
                "timestamp": timestamp,
                "id": case_id,
            },
        )
        timeline_stage(
            db, case_id, "Student Response", True, timestamp,
            f"Student rescheduled to {payload.new_date} ({payload.new_time_slot})",
        )
        timeline_stage(
            db, case_id, "Follow-up Assigned", True, timestamp,
            f"Advisor follow-up scheduled for {appointment_id}",
        )
        _insert_student_update(db, case_id, message, "SECOND CHANCE Recovery System")
        notifications_enabled = db.execute(
            text("SELECT student_notifications_enabled FROM system_settings WHERE id = 1")
        ).scalar_one()
        if notifications_enabled:
            notify(
                db,
                target_role="student",
                target_user_id=case["studentId"],
                title="Rescheduling Confirmed",
                message=message,
                notification_type="reschedule",
                related_case_id=case_id,
            )
        if case.get("assignedStaffId"):
            notify(
                db,
                target_role="staff",
                target_user_id=case["assignedStaffId"],
                title="Student Reconnected via Reschedule",
                message=f"Case {case_id} ({case['studentRef']}) rescheduled to {payload.new_date}.",
                notification_type="reschedule",
                related_case_id=case_id,
            )
        audit(db, user, "Recovery case rescheduled", case_id, f"appointment={appointment_id}")
        db.commit()
        background_tasks.add_task(run_triggered_analysis, case_id)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail="Could not reschedule this recovery case.") from exc

    row = db.execute(
        text(
            """
            SELECT a.id, a.student_id AS "studentId", a.student_name AS "studentName",
                   a.student_ref AS "studentRef", a.department_id AS "departmentId",
                   d.name AS department,
                   a.category, a.appointment_type AS "type", a.appointment_date AS "date",
                   a.time_slot AS "timeSlot", a.status, a.created_at AS "createdAt",
                   a.recovery_case_id AS "recoveryCaseId",
                   a.assigned_staff_id AS "assignedStaffId", u.name AS "assignedStaffName"
            FROM appointments a JOIN departments d ON d.id = a.department_id
            LEFT JOIN users u ON u.student_or_staff_id = a.assigned_staff_id
            WHERE a.id = :id
            """
        ),
        {"id": appointment_id},
    ).mappings().one()
    return camel_row(row)


@router.get("/by-student/{student_id}")
def cases_by_student(
    student_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> dict:
    if user["role"] == "student" and user["student_or_staff_id"] != student_id:
        raise HTTPException(status_code=403, detail="Students may only view their own recovery cases.")
    rows = db.execute(
        text(CASE_SELECT + " WHERE c.student_id = :student_id ORDER BY c.last_updated DESC"),
        {"student_id": student_id},
    ).mappings()
    if user["role"] == "staff":
        items = [camel_row(row) for row in rows if row["assignedStaffId"] == user["student_or_staff_id"]]
    else:
        items = [camel_row(row) for row in rows]
    items = enrich_cases(db, items, user["role"] != "student")
    return {"count": len(items), "items": items}


@router.get("/by-staff/{staff_id}")
def cases_by_staff(
    staff_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> dict:
    if user["role"] == "student":
        raise HTTPException(status_code=403, detail="Students may not access staff case lists.")
    if user["role"] not in ("staff", "coordinator", "admin"):
        raise HTTPException(status_code=403, detail="Your role may not access staff case lists.")
    if user["role"] == "staff" and user["student_or_staff_id"] != staff_id:
        raise HTTPException(status_code=403, detail="Staff may only view their assigned cases.")
    rows = db.execute(
        text(CASE_SELECT + " WHERE c.assigned_staff_id = :staff_id ORDER BY c.last_updated DESC"),
        {"staff_id": staff_id},
    ).mappings()
    items = enrich_cases(db, [camel_row(row) for row in rows], True)
    return {"count": len(items), "items": items}


@router.post("", status_code=status.HTTP_201_CREATED, response_model=RecoveryCaseResponse)
def create_case_from_missed_appointment(
    payload: RecoveryCaseCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    appointment = db.execute(
        text(
            """
            SELECT id, student_id, student_name, student_ref, department_id,
                   assigned_staff_id, status, recovery_case_id
            FROM appointments WHERE id = :id FOR UPDATE
            """
        ),
        {"id": payload.appointment_id},
    ).mappings().first()
    if appointment is None:
        raise HTTPException(status_code=404, detail="Appointment not found.")
    if appointment["status"] != "Missed":
        raise HTTPException(status_code=409, detail="Recovery cases can only be created from missed appointments.")
    if appointment["recovery_case_id"]:
        return get_case(db, appointment["recovery_case_id"], user)
    existing = db.execute(
        text("SELECT id FROM recovery_cases WHERE appointment_id = :id"),
        {"id": payload.appointment_id},
    ).scalar()
    if existing:
        db.execute(
            text("UPDATE appointments SET recovery_case_id = :case_id WHERE id = :appointment_id"),
            {"case_id": existing, "appointment_id": payload.appointment_id},
        )
        db.commit()
        return get_case(db, existing, user)

    assigned_staff = None
    if appointment["assigned_staff_id"]:
        assigned_staff = db.execute(
            text("SELECT name FROM users WHERE student_or_staff_id = :id"),
            {"id": appointment["assigned_staff_id"]},
        ).scalar()
    sla = db.execute(
        text("SELECT default_follow_up_sla_hours FROM system_settings WHERE id = 1")
    ).scalar_one()
    case_id = new_id("CASE")
    timestamp = now_utc()
    try:
        db.execute(
            text(
                """
                INSERT INTO recovery_cases
                    (id, appointment_id, student_id, student_name, student_ref,
                     originating_department_id, current_department_id, assigned_staff_id,
                     assigned_staff_name, assigned_coordinator_name, status, next_action,
                     due_date, is_overdue, escalated, assigned_date, last_updated)
                VALUES
                    (:id, :appointment_id, :student_id, :student_name, :student_ref,
                     :department_id, :department_id, :assigned_staff_id, :staff_name, NULL,
                     'Case Created', 'Contact student and offer recovery options',
                     (CURRENT_DATE + (:sla * interval '1 hour'))::date,
                     false, false, CURRENT_DATE, :timestamp)
                """
            ),
            {
                "id": case_id,
                "appointment_id": payload.appointment_id,
                "student_id": appointment["student_id"],
                "student_name": appointment["student_name"],
                "student_ref": appointment["student_ref"],
                "department_id": appointment["department_id"],
                "assigned_staff_id": appointment["assigned_staff_id"],
                "staff_name": assigned_staff,
                "sla": sla,
                "timestamp": timestamp,
            },
        )
        db.execute(
            text("UPDATE appointments SET recovery_case_id = :case_id WHERE id = :id"),
            {"case_id": case_id, "id": payload.appointment_id},
        )
        timeline_stage(db, case_id, "Appointment Booked", True, timestamp, "Appointment booked.")
        timeline_stage(db, case_id, "Appointment Missed", True, timestamp, "Appointment marked missed.")
        timeline_stage(db, case_id, "Recovery Case Created", True, timestamp, "Recovery case created.")
        for stage in (
            "Student Notified", "Student Response", "Follow-up Assigned",
            "Department Referral", "Referral Acknowledged", "Support Delivered",
            "Case Outcome Recorded",
        ):
            timeline_stage(db, case_id, stage, False, None, None)
        audit(db, user, "Recovery case created", case_id, f"appointment={payload.appointment_id}")
        db.commit()
        background_tasks.add_task(run_triggered_analysis, case_id)
    except IntegrityError as exc:
        db.rollback()
        existing_id = db.execute(
            text("SELECT id FROM recovery_cases WHERE appointment_id = :id"),
            {"id": payload.appointment_id},
        ).scalar()
        if existing_id:
            return get_case(db, existing_id, user)
        raise HTTPException(status_code=409, detail="Could not create a duplicate recovery case.") from exc
    return get_case(db, case_id, user)


@router.patch("/{case_id}", response_model=RecoveryCaseResponse)
def update_case(
    case_id: str,
    payload: CaseUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> dict:
    case = get_case_accessible(db, case_id, user)
    values = payload.model_dump(exclude_unset=True)
    if not values:
        raise HTTPException(status_code=400, detail="At least one field is required.")
    if user["role"] == "student":
        allowed = {
            "reconnection_choice",
            "callback_preferred_time",
            "callback_contact_method",
            "callback_note",
            "alternative_support_choice",
        }
        if not values or set(values) - allowed:
            raise HTTPException(status_code=403, detail="Students may only submit reconnection preferences.")
        choice = values.get("reconnection_choice")
        if choice == "Reschedule Appointment":
            values["status"] = "Reconnection Requested"
        elif choice == "Request Callback":
            values["status"] = "Callback Requested"
        elif choice == "Alternative Support":
            values["status"] = "Alternative Support Selected"
        timeline_stage(db, case_id, "Student Response", True, now_utc(), "Student submitted recovery preferences.")
    elif "assigned_staff_id" in values:
        staff = check_staff_assignment(db, values["assigned_staff_id"], case["currentDepartmentId"])
        values["assigned_staff_name"] = staff["name"] if staff else None
        values["assigned_date"] = now_utc().date()

    values["last_updated"] = now_utc()
    assignments = ", ".join(f"{key} = :{key}" for key in values)
    try:
        db.execute(
            text(f"UPDATE recovery_cases SET {assignments} WHERE id = :id"),
            {**values, "id": case_id},
        )
        audit(db, user, "Recovery case updated", case_id, ", ".join(values))
        db.commit()
        background_tasks.add_task(run_triggered_analysis, case_id)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail="Recovery case update violates database constraints.") from exc
    return get_case(db, case_id, user)


@router.post("/{case_id}/escalate", response_model=RecoveryCaseResponse)
def escalate_case(
    case_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    case = get_case_accessible(db, case_id, user)
    db.execute(
        text("UPDATE recovery_cases SET escalated = true, last_updated = :now WHERE id = :id"),
        {"now": now_utc(), "id": case_id},
    )
    audit(db, user, "Recovery case escalated", case_id, f"department={case['currentDepartmentId']}")
    db.commit()
    return get_case(db, case_id, user)


@router.post("/{case_id}/outcome", response_model=RecoveryCaseResponse)
def record_case_outcome(
    case_id: str,
    payload: CaseOutcome,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    get_case_accessible(db, case_id, user)
    timestamp = now_utc()
    db.execute(
        text(
            """
            UPDATE recovery_cases
            SET outcome_summary = :summary, outcome_confirmed_at = :timestamp,
                outcome_recorded_by = :actor, status = 'Support Confirmed',
                last_updated = :timestamp, is_overdue = false
            WHERE id = :id
            """
        ),
        {
            "summary": payload.summary,
            "timestamp": timestamp,
            "actor": user["name"],
            "id": case_id,
        },
    )
    timeline_stage(db, case_id, "Support Delivered", True, timestamp, payload.summary)
    timeline_stage(db, case_id, "Case Outcome Recorded", True, timestamp, payload.summary)
    audit(db, user, "Recovery outcome recorded", case_id, payload.summary)
    db.commit()
    background_tasks.add_task(run_triggered_analysis, case_id)
    return get_case(db, case_id, user)


@router.get("/{case_id}/timeline")
def get_timeline(
    case_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> list[dict]:
    get_case_accessible(db, case_id, user)
    rows = db.execute(
        text(
            """
            SELECT id, case_id AS "caseId", stage, completed,
                   event_timestamp AS timestamp, detail
            FROM case_timeline WHERE case_id = :case_id ORDER BY id
            """
        ),
        {"case_id": case_id},
    ).mappings()
    return [camel_row(row) for row in rows]


@router.put("/{case_id}/timeline")
def update_timeline(
    case_id: str,
    payload: dict,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> list[dict]:
    get_case_accessible(db, case_id, user)
    from app.schemas.common import TimelineUpdate

    item = TimelineUpdate.model_validate(payload)
    timestamp = item.event_timestamp or (now_utc() if item.completed else None)
    timeline_stage(db, case_id, item.stage, item.completed, timestamp, item.detail)
    audit(db, user, "Case timeline updated", case_id, item.stage)
    db.commit()
    rows = db.execute(
        text(
            """
            SELECT id, case_id AS "caseId", stage, completed,
                   event_timestamp AS timestamp, detail
            FROM case_timeline WHERE case_id = :case_id ORDER BY id
            """
        ),
        {"case_id": case_id},
    ).mappings()
    return [camel_row(row) for row in rows]
