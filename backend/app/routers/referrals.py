from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies.auth import get_current_user, require_roles
from app.schemas.common import ReferralCreate, ReferralResponse, ReferralUpdate
from app.services.cases import get_case_accessible
from app.services.handoff_intelligence import run_triggered_analysis
from app.utils.database import audit, camel_row, new_id, now_utc, timeline_stage

router = APIRouter(prefix="/referrals", tags=["Department Referrals"])

_SELECT = """
SELECT r.id, r.case_id AS "caseId", r.student_ref AS "studentRef",
       r.sending_department_id AS "sendingDepartmentId",
       sd.name AS "sendingDepartment",
       r.receiving_department_id AS "receivingDepartmentId",
       rd.name AS "receivingDepartment",
       r.referral_date AS "referralDate", r.assigned_team AS "assignedTeam",
       r.reason, r.acknowledgment_status AS "acknowledgmentStatus",
       r.referral_status AS "referralStatus", r.last_updated AS "lastUpdated"
FROM department_referrals r
JOIN departments sd ON sd.id = r.sending_department_id
JOIN departments rd ON rd.id = r.receiving_department_id
"""


def _referral(db: Session, referral_id: str) -> dict:
    row = db.execute(text(_SELECT + " WHERE r.id = :id"), {"id": referral_id}).mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="Department referral not found.")
    return camel_row(row)


@router.get("")
def list_referrals(
    case_id: str | None = None,
    department_id: str | None = None,
    pending_acknowledgment: bool = False,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> dict:
    filters = []
    params: dict = {"limit": limit, "offset": offset}
    if user["role"] == "student":
        filters.append("c.student_id = :student_id")
        params["student_id"] = user["student_or_staff_id"]
    elif user["role"] == "staff":
        filters.append("r.receiving_department_id = :department_id")
        params["department_id"] = user.get("department_id")
    if case_id:
        filters.append("r.case_id = :case_id")
        params["case_id"] = case_id
    if department_id:
        filters.append(
            "(r.receiving_department_id = :filter_department OR r.sending_department_id = :filter_department)"
        )
        params["filter_department"] = department_id
    if pending_acknowledgment:
        filters.append("r.acknowledgment_status = 'Pending'")
    where = (" WHERE " + " AND ".join(filters)) if filters else ""
    rows = db.execute(
        text(_SELECT + " JOIN recovery_cases c ON c.id = r.case_id" + where
             + " ORDER BY r.last_updated DESC LIMIT :limit OFFSET :offset"),
        params,
    ).mappings()
    count = db.execute(
        text("SELECT count(*) FROM department_referrals r JOIN recovery_cases c ON c.id = r.case_id" + where),
        params,
    ).scalar_one()
    return {"count": count, "limit": limit, "offset": offset, "items": [camel_row(row) for row in rows]}


@router.get("/{referral_id}", response_model=ReferralResponse)
def get_referral(
    referral_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> dict:
    referral = _referral(db, referral_id)
    if user["role"] == "student":
        get_case_accessible(db, referral["caseId"], user)
    elif user["role"] == "staff":
        if referral["receivingDepartmentId"] != user.get("department_id"):
            get_case_accessible(db, referral["caseId"], user)
    return referral


@router.post("", status_code=status.HTTP_201_CREATED, response_model=ReferralResponse)
def create_referral(
    payload: ReferralCreate,
    background_tasks: BackgroundTasks,
    case_id: str | None = None,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    case_id = case_id or payload.case_id
    if case_id is None:
        raise HTTPException(status_code=422, detail="Provide caseId.")
    case = get_case_accessible(db, case_id, user)
    receiving_department = db.execute(
        text(
            """
            SELECT id FROM departments
            WHERE active = true
              AND ((:department_id IS NOT NULL AND id = :department_id)
                   OR (:department_name IS NOT NULL AND name = :department_name))
            """
        ),
        {
            "department_id": payload.receiving_department_id,
            "department_name": payload.receiving_department,
        },
    ).mappings().first()
    if receiving_department is None:
        raise HTTPException(status_code=400, detail="Receiving department is inactive or does not exist.")
    receiving_department_id = receiving_department["id"]
    if receiving_department_id == case["currentDepartmentId"]:
        raise HTTPException(status_code=400, detail="A case cannot be referred to its current department.")
    referral_id = new_id("REF")
    try:
        db.execute(
            text(
                """
                INSERT INTO department_referrals
                    (id, case_id, student_ref, sending_department_id, receiving_department_id,
                     referral_date, assigned_team, reason, acknowledgment_status,
                     referral_status, last_updated)
                VALUES
                    (:id, :case_id, :student_ref, :sending, :receiving,
                     CURRENT_DATE, :assigned_team, :reason, 'Pending',
                     'Awaiting Acknowledgment', :updated)
                """
            ),
            {
                "id": referral_id,
                "case_id": case_id,
                "student_ref": case["studentRef"],
                "sending": case["currentDepartmentId"],
                "receiving": receiving_department_id,
                **payload.model_dump(),
                "updated": now_utc(),
            },
        )
        timeline_stage(db, case_id, "Department Referral", True, now_utc(), payload.reason)
        audit(db, user, "Department referral created", referral_id, f"case={case_id}")
        db.commit()
        background_tasks.add_task(run_triggered_analysis, case_id)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail="Could not create department referral.") from exc
    return _referral(db, referral_id)


@router.patch("/{referral_id}", response_model=ReferralResponse)
def update_referral(
    referral_id: str,
    payload: ReferralUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    referral = _referral(db, referral_id)
    if user["role"] == "staff" and referral["receivingDepartmentId"] != user.get("department_id"):
        raise HTTPException(status_code=403, detail="Only the receiving department may update this referral.")
    values = payload.model_dump(exclude_unset=True)
    if not values:
        raise HTTPException(status_code=400, detail="At least one field is required.")
    values["last_updated"] = now_utc()
    if values.get("acknowledgment_status") == "Acknowledged" and "referral_status" not in values:
        values["referral_status"] = "Accepted"
    assignments = ", ".join(f"{key} = :{key}" for key in values)
    db.execute(
        text(f"UPDATE department_referrals SET {assignments} WHERE id = :id"),
        {**values, "id": referral_id},
    )
    if values.get("acknowledgment_status") == "Acknowledged":
        timeline_stage(
            db, referral["caseId"], "Referral Acknowledged", True, now_utc(), "Receiving department acknowledged."
        )
    if values.get("referral_status") in ("Accepted", "In Progress", "Completed"):
        db.execute(
            text(
                """
                UPDATE recovery_cases SET current_department_id = :department_id,
                    status = CASE WHEN :case_status = 'Completed' THEN 'Support Confirmed'
                                  WHEN :case_status = 'In Progress' THEN 'In Progress'
                                  ELSE 'Referred' END,
                    last_updated = :updated
                WHERE id = :case_id
                """
            ),
            {
                "department_id": referral["receivingDepartmentId"],
                "case_status": values["referral_status"],
                "updated": now_utc(),
                "case_id": referral["caseId"],
            },
        )
    audit(db, user, "Department referral updated", referral_id, ", ".join(values))
    db.commit()
    background_tasks.add_task(run_triggered_analysis, referral["caseId"])
    return _referral(db, referral_id)


@router.post("/{referral_id}/reject")
def reject_referral(
    referral_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    referral = _referral(db, referral_id)
    if user["role"] == "staff" and referral["receivingDepartmentId"] != user.get("department_id"):
        raise HTTPException(status_code=403, detail="Only the receiving department may decide this referral.")
    raise HTTPException(
        status_code=409,
        detail=(
            "The database constraint has no Rejected referral status. "
            "Use 'Returned for Clarification' or update the schema before adding rejection."
        ),
    )
