from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies.auth import get_current_user, require_roles
from app.schemas.common import (
    InternalNoteCreate,
    NotificationCreate,
    PaginatedResponse,
    RolePermissionResponse,
    RolePermissionUpdate,
    StudentUpdateCreate,
    SystemSettingsResponse,
    SystemSettingsUpdate,
)
from app.services.cases import get_case_accessible
from app.utils.database import audit, camel_row, new_id, now_utc, notify, timeline_stage

router = APIRouter(tags=["Case Support and Administration"])


@router.get("/cases/{case_id}/notes")
def list_internal_notes(
    case_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> list[dict]:
    get_case_accessible(db, case_id, user)
    rows = db.execute(
        text(
            """
            SELECT id, case_id AS "caseId", note_date AS date,
                   note, author, role
            FROM internal_notes WHERE case_id = :case_id ORDER BY note_date
            """
        ),
        {"case_id": case_id},
    ).mappings()
    return [camel_row(row) for row in rows]


@router.post("/cases/{case_id}/notes", status_code=status.HTTP_201_CREATED)
def create_internal_note(
    case_id: str,
    payload: InternalNoteCreate,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    get_case_accessible(db, case_id, user)
    note_id = new_id("NOTE")
    db.execute(
        text(
            """
            INSERT INTO internal_notes (id, case_id, note_date, note, author, role)
            VALUES (:id, :case_id, :date, :note, :author, :role)
            """
        ),
        {
            "id": note_id,
            "case_id": case_id,
            "date": now_utc(),
            "note": payload.note,
            "author": user["name"],
            "role": user["role"],
        },
    )
    audit(db, user, "Internal note added", note_id, f"case={case_id}")
    db.commit()
    return {
        "id": note_id,
        "caseId": case_id,
        "date": now_utc(),
        "note": payload.note,
        "author": user["name"],
        "role": user["role"],
    }


@router.get("/cases/{case_id}/updates")
def list_student_updates(
    case_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> list[dict]:
    get_case_accessible(db, case_id, user)
    rows = db.execute(
        text(
            """
            SELECT id, case_id AS "caseId", update_date AS date, message, author
            FROM student_updates WHERE case_id = :case_id ORDER BY update_date
            """
        ),
        {"case_id": case_id},
    ).mappings()
    return [camel_row(row) for row in rows]


@router.post("/cases/{case_id}/updates", status_code=status.HTTP_201_CREATED)
def add_student_update(
    case_id: str,
    payload: StudentUpdateCreate,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    get_case_accessible(db, case_id, user)
    update_id = new_id("UPD")
    timestamp = now_utc()
    db.execute(
        text(
            """
            INSERT INTO student_updates (id, case_id, update_date, message, author)
            VALUES (:id, :case_id, :date, :message, :author)
            """
        ),
        {
            "id": update_id,
            "case_id": case_id,
            "date": timestamp,
            "message": payload.message,
            "author": user["name"],
        },
    )
    timeline_stage(db, case_id, "Student Notified", True, timestamp, "A student-facing update was sent.")
    audit(db, user, "Student-facing update added", update_id, f"case={case_id}")
    db.commit()
    return {
        "id": update_id,
        "caseId": case_id,
        "date": timestamp,
        "message": payload.message,
        "author": user["name"],
    }


@router.get("/notifications", response_model=PaginatedResponse)
def list_notifications(
    unread_only: bool = False,
    role: str | None = None,
    case_id: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> dict:
    if role and user["role"] not in ("admin", "coordinator"):
        raise HTTPException(status_code=403, detail="Only administrators and coordinators may filter by role.")
    filters = ["(target_user_id = :user_ref OR (target_user_id IS NULL AND target_role IN (:role, 'all')))"]
    params: dict = {
        "user_ref": user["student_or_staff_id"],
        "role": user["role"],
        "limit": limit,
        "offset": offset,
    }
    if role:
        filters.append("target_role = :filter_role")
        params["filter_role"] = role
    if unread_only:
        filters.append("read = false")
    if case_id:
        filters.append("related_case_id = :case_id")
        params["case_id"] = case_id
    where = " WHERE " + " AND ".join(filters)
    rows = db.execute(
        text(
            """
            SELECT id, target_role AS "targetRole", target_user_id AS "targetUserId",
                   title, message, type, read, created_at AS "createdAt",
                   related_case_id AS "relatedCaseId"
            FROM notifications
            """
            + where + " ORDER BY created_at DESC LIMIT :limit OFFSET :offset"
        ),
        params,
    ).mappings()
    count = db.execute(text("SELECT count(*) FROM notifications" + where), params).scalar_one()
    return {"count": count, "limit": limit, "offset": offset, "items": [camel_row(row) for row in rows]}


@router.post("/notifications", status_code=status.HTTP_201_CREATED)
def create_notification(
    payload: NotificationCreate,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    if payload.target_user_id and db.execute(
        text("SELECT 1 FROM users WHERE student_or_staff_id = :id AND active = true"),
        {"id": payload.target_user_id},
    ).first() is None:
        raise HTTPException(status_code=400, detail="Target user does not exist or is inactive.")
    if payload.related_case_id:
        get_case_accessible(db, payload.related_case_id, user)
    try:
        notification_id = notify(
            db,
            target_role=payload.target_role,
            target_user_id=payload.target_user_id,
            title=payload.title,
            message=payload.message,
            notification_type=payload.type,
            related_case_id=payload.related_case_id,
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail="Could not create notification.") from exc
    return {
        "id": notification_id,
        **payload.model_dump(by_alias=True),
        "read": False,
        "createdAt": now_utc(),
    }


@router.patch("/notifications/{notification_id}/read")
def mark_notification_read(
    notification_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> dict:
    result = db.execute(
        text(
            """
            UPDATE notifications SET read = true
            WHERE id = :id AND (target_user_id = :user_ref OR
                (target_user_id IS NULL AND target_role IN (:role, 'all')))
            """
        ),
        {"id": notification_id, "user_ref": user["student_or_staff_id"], "role": user["role"]},
    )
    if result.rowcount == 0:
        db.rollback()
        exists = db.execute(text("SELECT 1 FROM notifications WHERE id = :id"), {"id": notification_id}).first()
        if exists is None:
            raise HTTPException(status_code=404, detail="Notification not found.")
        raise HTTPException(status_code=403, detail="Notification does not belong to this user.")
    db.commit()
    return {"id": notification_id, "read": True}


@router.post("/notifications/read-all")
def mark_all_notifications_read(
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> dict:
    result = db.execute(
        text(
            """
            UPDATE notifications SET read = true
            WHERE read = false AND (target_user_id = :user_ref OR
                (target_user_id IS NULL AND target_role IN (:role, 'all')))
            """
        ),
        {"user_ref": user["student_or_staff_id"], "role": user["role"]},
    )
    db.commit()
    return {"updated": result.rowcount}


@router.get("/role-permissions", response_model=list[RolePermissionResponse])
def list_role_permissions(
    db: Session = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> list[dict]:
    rows = db.execute(
        text(
            """
            SELECT id, capability, description, student, staff, coordinator, admin
            FROM role_permissions ORDER BY capability
            """
        )
    ).mappings()
    return [camel_row(row) for row in rows]


@router.patch("/role-permissions/{permission_id}", response_model=RolePermissionResponse)
def update_role_permission(
    permission_id: str,
    payload: RolePermissionUpdate,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("admin")),
) -> dict:
    values = payload.model_dump(exclude_unset=True)
    if not values:
        raise HTTPException(status_code=400, detail="At least one permission field is required.")
    assignments = ", ".join(f"{key} = :{key}" for key in values)
    result = db.execute(
        text(f"UPDATE role_permissions SET {assignments} WHERE id = :id"),
        {**values, "id": permission_id},
    )
    if result.rowcount == 0:
        db.rollback()
        raise HTTPException(status_code=404, detail="Role permission not found.")
    audit(db, user, "Role permission updated", permission_id, ", ".join(values))
    db.commit()
    row = db.execute(
        text(
            """
            SELECT id, capability, description, student, staff, coordinator, admin
            FROM role_permissions WHERE id = :id
            """
        ),
        {"id": permission_id},
    ).mappings().one()
    return camel_row(row)


@router.get("/system-settings", response_model=SystemSettingsResponse)
def get_system_settings(
    db: Session = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> dict:
    row = db.execute(
        text(
            """
            SELECT auto_create_recovery_on_missed AS "autoCreateRecoveryOnMissed",
                   no_silent_closure_policy AS "noSilentClosurePolicy",
                   no_forced_reason_policy AS "noForcedReasonPolicy",
                   default_follow_up_sla_hours AS "defaultFollowUpSlaHours",
                   escalation_threshold_hours AS "escalationThresholdHours",
                   student_notifications_enabled AS "studentNotificationsEnabled"
            FROM system_settings WHERE id = 1
            """
        )
    ).mappings().first()
    if row is None:
        raise HTTPException(status_code=500, detail="System settings row is missing.")
    return camel_row(row)


@router.patch("/system-settings", response_model=SystemSettingsResponse)
def update_system_settings(
    payload: SystemSettingsUpdate,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("admin")),
) -> dict:
    values = payload.model_dump(exclude_unset=True)
    if not values:
        raise HTTPException(status_code=400, detail="At least one setting is required.")
    assignments = ", ".join(f"{key} = :{key}" for key in values)
    try:
        db.execute(text(f"UPDATE system_settings SET {assignments} WHERE id = 1"), values)
        audit(db, user, "System settings updated", "1", ", ".join(values))
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail="System setting values violate database constraints.") from exc
    return get_system_settings(db, user)


@router.get("/audit-logs", response_model=PaginatedResponse)
def list_audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _user: dict = Depends(require_roles("admin")),
) -> dict:
    rows = db.execute(
        text(
            """
            SELECT id, event_timestamp AS timestamp, actor_name AS "actorName",
                   actor_role AS "actorRole", action, target, detail
            FROM audit_logs ORDER BY event_timestamp DESC LIMIT :limit OFFSET :offset
            """
        ),
        {"limit": limit, "offset": offset},
    ).mappings()
    count = db.execute(text("SELECT count(*) FROM audit_logs")).scalar_one()
    return {"count": count, "limit": limit, "offset": offset, "items": [camel_row(row) for row in rows]}
