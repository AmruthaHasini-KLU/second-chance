from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies.auth import get_current_user, require_roles
from app.schemas.common import FollowUpTaskCreate, FollowUpTaskResponse, FollowUpTaskUpdate
from app.services.cases import get_case_accessible
from app.utils.database import audit, camel_row, new_id, now_utc

router = APIRouter(tags=["Follow-up Tasks"])

_SELECT = """
SELECT t.id, t.case_id AS "caseId", t.title, t.assigned_to AS "assignedTo",
       t.due_date AS "dueDate", t.completed, t.completed_at AS "completedAt"
FROM follow_up_tasks t
"""


def _task(db: Session, task_id: str) -> dict:
    row = db.execute(
        text(_SELECT + " WHERE t.id = :id"),
        {"id": task_id},
    ).mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="Follow-up task not found.")
    return camel_row(row)


@router.get("/tasks")
def list_tasks(
    case_id: str | None = None,
    overdue_only: bool = False,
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
        filters.append("(c.assigned_staff_id = :staff_id OR t.assigned_to = :staff_name)")
        params["staff_id"] = user["student_or_staff_id"]
        params["staff_name"] = user["name"]
    if case_id:
        filters.append("t.case_id = :case_id")
        params["case_id"] = case_id
    if overdue_only:
        filters.append("t.completed = false AND t.due_date < CURRENT_DATE")
    where = (" WHERE " + " AND ".join(filters)) if filters else ""
    rows = db.execute(
        text(_SELECT + " JOIN recovery_cases c ON c.id = t.case_id" + where
             + " ORDER BY t.due_date LIMIT :limit OFFSET :offset"),
        params,
    ).mappings()
    count = db.execute(
        text("SELECT count(*) FROM follow_up_tasks t JOIN recovery_cases c ON c.id = t.case_id" + where),
        params,
    ).scalar_one()
    return {"count": count, "limit": limit, "offset": offset, "items": [camel_row(row) for row in rows]}


@router.get("/cases/{case_id}/tasks")
def list_case_tasks(
    case_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> list[dict]:
    get_case_accessible(db, case_id, user)
    rows = db.execute(
        text(_SELECT + " WHERE t.case_id = :case_id ORDER BY t.due_date"),
        {"case_id": case_id},
    ).mappings()
    return [camel_row(row) for row in rows]


@router.post(
    "/cases/{case_id}/tasks",
    status_code=status.HTTP_201_CREATED,
    response_model=FollowUpTaskResponse,
)
def create_task(
    case_id: str,
    payload: FollowUpTaskCreate,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    get_case_accessible(db, case_id, user)
    task_id = new_id("TASK")
    try:
        db.execute(
            text(
                """
                INSERT INTO follow_up_tasks
                    (id, case_id, title, assigned_to, due_date, completed, completed_at)
                VALUES (:id, :case_id, :title, :assigned_to, :due_date, false, NULL)
                """
            ),
            {"id": task_id, "case_id": case_id, **payload.model_dump()},
        )
        db.execute(
            text("UPDATE recovery_cases SET next_action = :title, last_updated = :updated WHERE id = :id"),
            {"title": payload.title, "updated": now_utc(), "id": case_id},
        )
        audit(db, user, "Follow-up task created", task_id, f"case={case_id}")
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail="Could not create follow-up task.") from exc
    return _task(db, task_id)


@router.patch("/tasks/{task_id}", response_model=FollowUpTaskResponse)
def update_task(
    task_id: str,
    payload: FollowUpTaskUpdate,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    task = _task(db, task_id)
    get_case_accessible(db, task["caseId"], user)
    values = payload.model_dump(exclude_unset=True)
    if not values:
        raise HTTPException(status_code=400, detail="At least one field is required.")
    if values.get("completed") is True:
        values["completed_at"] = now_utc()
    elif values.get("completed") is False:
        values["completed_at"] = None
    assignments = ", ".join(f"{key} = :{key}" for key in values)
    db.execute(
        text(f"UPDATE follow_up_tasks SET {assignments} WHERE id = :id"),
        {**values, "id": task_id},
    )
    audit(db, user, "Follow-up task updated", task_id, ", ".join(values))
    db.commit()
    return _task(db, task_id)


@router.post("/tasks/{task_id}/complete", response_model=FollowUpTaskResponse)
def complete_task(
    task_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    task = _task(db, task_id)
    get_case_accessible(db, task["caseId"], user)
    db.execute(
        text("UPDATE follow_up_tasks SET completed = true, completed_at = :now WHERE id = :id"),
        {"now": now_utc(), "id": task_id},
    )
    audit(db, user, "Follow-up task completed", task_id, f"case={task['caseId']}")
    db.commit()
    return _task(db, task_id)


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(
    task_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> Response:
    task = _task(db, task_id)
    get_case_accessible(db, task["caseId"], user)
    db.execute(text("DELETE FROM follow_up_tasks WHERE id = :id"), {"id": task_id})
    audit(db, user, "Follow-up task removed", task_id, f"case={task['caseId']}")
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
