from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies.auth import get_current_user, require_roles
from app.schemas.common import PaginatedResponse, ProfileUpdate, UserCreate, UserResponse, UserUpdate
from app.utils.database import audit, camel_row

router = APIRouter(prefix="/users", tags=["Users"])

_USER_SELECT = """
SELECT u.id, u.name, u.initials, u.email, u.student_or_staff_id,
       u.role, u.department_id, d.name AS department, u.title,
       u.phone, u.preferred_contact, u.active, u.created_at
FROM users u LEFT JOIN departments d ON d.id = u.department_id
"""


def _user_row(db: Session, user_id: str) -> dict:
    row = db.execute(
        text(_USER_SELECT + " WHERE u.id = :id"),
        {"id": user_id},
    ).mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="User not found.")
    return camel_row(row)


@router.get("", response_model=PaginatedResponse)
def list_users(
    role: str | None = None,
    department_id: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current: dict = Depends(get_current_user),
) -> dict:
    if current["role"] not in ("admin", "coordinator"):
        raise HTTPException(status_code=403, detail="Only administrators and coordinators can list users.")
    conditions = ["u.active = true"]
    params: dict = {"limit": limit, "offset": offset}
    if role:
        conditions.append("u.role = :role")
        params["role"] = role
    if department_id:
        conditions.append("u.department_id = :department_id")
        params["department_id"] = department_id
    where = " WHERE " + " AND ".join(conditions)
    rows = db.execute(
        text(_USER_SELECT + where + " ORDER BY u.name LIMIT :limit OFFSET :offset"),
        params,
    ).mappings()
    count = db.execute(text("SELECT count(*) FROM users u" + where), params).scalar_one()
    return {"count": count, "limit": limit, "offset": offset, "items": [camel_row(row) for row in rows]}


@router.get("/by-reference/{reference}", response_model=UserResponse)
def get_user_by_reference(
    reference: str,
    db: Session = Depends(get_db),
    current: dict = Depends(get_current_user),
) -> dict:
    row = db.execute(
        text(_USER_SELECT + " WHERE u.student_or_staff_id = :reference"),
        {"reference": reference},
    ).mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="User not found.")
    user = camel_row(row)
    if current["role"] == "student" and user["id"] != current["id"]:
        raise HTTPException(status_code=403, detail="Students may only view their own profile.")
    if current["role"] == "staff":
        _ensure_staff_user_access(db, current, user)
    return user


def _ensure_staff_user_access(db: Session, current: dict, target: dict) -> None:
    if target["role"] == "staff" and target.get("departmentId") == current.get("department_id"):
        return
    related = db.execute(
        text(
            """
            SELECT 1
            FROM recovery_cases
            WHERE student_id = :target_id AND assigned_staff_id = :staff_id
            UNION ALL
            SELECT 1
            FROM appointments
            WHERE student_id = :target_id AND assigned_staff_id = :staff_id
            LIMIT 1
            """
        ),
        {
            "target_id": target["studentOrStaffId"],
            "staff_id": current["student_or_staff_id"],
        },
    ).first()
    if related is None:
        raise HTTPException(status_code=403, detail="Staff may only view users in their assigned work.")


@router.get("/{user_id}", response_model=UserResponse)
def get_user(
    user_id: str,
    db: Session = Depends(get_db),
    current: dict = Depends(get_current_user),
) -> dict:
    user = _user_row(db, user_id)
    if current["role"] == "student" and user_id != current["id"]:
        raise HTTPException(status_code=403, detail="Students may only view their own profile.")
    if current["role"] == "staff":
        _ensure_staff_user_access(db, current, user)
    return user


@router.post("", status_code=status.HTTP_201_CREATED, response_model=UserResponse)
def create_user(
    payload: UserCreate,
    db: Session = Depends(get_db),
    current: dict = Depends(require_roles("admin")),
) -> dict:
    if payload.department_id and db.execute(
        text("SELECT 1 FROM departments WHERE id = :id"),
        {"id": payload.department_id},
    ).first() is None:
        raise HTTPException(status_code=400, detail="Department does not exist.")
    try:
        db.execute(
            text(
                """
                INSERT INTO users
                    (id, name, initials, email, student_or_staff_id, role, department_id,
                     title, phone, preferred_contact, active, created_at)
                VALUES
                    (:id, :name, :initials, :email, :student_or_staff_id, :role, :department_id,
                     :title, :phone, :preferred_contact, :active, now())
                """
            ),
            payload.model_dump(),
        )
        audit(db, current, "User created", payload.id, f"role={payload.role}")
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="User ID, email, or reference already exists.") from exc
    return _user_row(db, payload.id)


@router.patch("/{user_id}", response_model=UserResponse)
def update_user(
    user_id: str,
    payload: UserUpdate,
    db: Session = Depends(get_db),
    current: dict = Depends(require_roles("admin")),
) -> dict:
    values = payload.model_dump(exclude_unset=True)
    if not values:
        raise HTTPException(status_code=400, detail="At least one field is required.")
    _user_row(db, user_id)
    if values.get("department_id") and db.execute(
        text("SELECT 1 FROM departments WHERE id = :id"),
        {"id": values["department_id"]},
    ).first() is None:
        raise HTTPException(status_code=400, detail="Department does not exist.")
    assignments = ", ".join(f"{key} = :{key}" for key in values)
    try:
        db.execute(
            text(f"UPDATE users SET {assignments} WHERE id = :id"),
            {**values, "id": user_id},
        )
        audit(db, current, "User updated", user_id, ", ".join(values))
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail="User update violates database constraints.") from exc
    return _user_row(db, user_id)


@router.patch("/me/profile", response_model=UserResponse)
def update_my_profile(
    payload: ProfileUpdate,
    db: Session = Depends(get_db),
    current: dict = Depends(get_current_user),
) -> dict:
    values = payload.model_dump(exclude_unset=True)
    if not values:
        raise HTTPException(status_code=400, detail="At least one field is required.")
    assignments = ", ".join(f"{key} = :{key}" for key in values)
    db.execute(text(f"UPDATE users SET {assignments} WHERE id = :id"), {**values, "id": current["id"]})
    db.commit()
    return _user_row(db, current["id"])
