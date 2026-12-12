from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies.auth import get_current_user, require_roles
from app.schemas.common import ActiveUpdate, DepartmentCreate, DepartmentResponse, DepartmentUpdate
from app.utils.database import audit, camel_row

router = APIRouter(prefix="/departments", tags=["Departments"])

_DEPARTMENT_SELECT = """
SELECT id, name, lead_name, sla_hours, active, modes
FROM departments
"""


@router.get("", response_model=list[DepartmentResponse])
def list_departments(
    active_only: bool = False,
    db: Session = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> list[dict]:
    statement = _DEPARTMENT_SELECT + (" WHERE active = true" if active_only else "") + " ORDER BY name"
    return [camel_row(row) for row in db.execute(text(statement)).mappings()]


@router.get("/{department_id}", response_model=DepartmentResponse)
def get_department(
    department_id: str,
    db: Session = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> dict:
    row = db.execute(
        text(_DEPARTMENT_SELECT + " WHERE id = :id"),
        {"id": department_id},
    ).mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="Department not found.")
    return camel_row(row)


@router.post("", status_code=status.HTTP_201_CREATED, response_model=DepartmentResponse)
def create_department(
    payload: DepartmentCreate,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("admin")),
) -> dict:
    try:
        db.execute(
            text(
                """
                INSERT INTO departments (id, name, lead_name, sla_hours, active, modes)
                VALUES (:id, :name, :lead_name, :sla_hours, :active, :modes)
                """
            ),
            payload.model_dump(),
        )
        audit(db, user, "Department created", payload.id, payload.name)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Department ID or name already exists.") from exc
    return get_department(payload.id, db, user)


@router.patch("/{department_id}", response_model=DepartmentResponse)
def update_department(
    department_id: str,
    payload: DepartmentUpdate,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("admin")),
) -> dict:
    values = payload.model_dump(exclude_unset=True)
    if not values:
        raise HTTPException(status_code=400, detail="At least one field is required.")
    if db.execute(text("SELECT 1 FROM departments WHERE id = :id"), {"id": department_id}).first() is None:
        raise HTTPException(status_code=404, detail="Department not found.")
    assignments = ", ".join(f"{key} = :{key}" for key in values)
    try:
        db.execute(
            text(f"UPDATE departments SET {assignments} WHERE id = :department_id"),
            {**values, "department_id": department_id},
        )
        audit(db, user, "Department updated", department_id, ", ".join(values))
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail="Department update violates database constraints.") from exc
    return get_department(department_id, db, user)


@router.patch("/{department_id}/active", response_model=DepartmentResponse)
def set_department_active(
    department_id: str,
    payload: ActiveUpdate,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("admin")),
) -> dict:
    result = db.execute(
        text("UPDATE departments SET active = :active WHERE id = :id"),
        {"active": payload.active, "id": department_id},
    )
    if result.rowcount == 0:
        db.rollback()
        raise HTTPException(status_code=404, detail="Department not found.")
    audit(db, user, "Department activation changed", department_id, f"active={payload.active}")
    db.commit()
    return get_department(department_id, db, user)
