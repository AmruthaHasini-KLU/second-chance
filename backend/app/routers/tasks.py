from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response, status
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from uuid import uuid4

from app.database import get_db
from app.dependencies.auth import get_current_user, require_roles
from app.schemas.common import (
    FollowUpTaskCreate,
    FollowUpTaskDependencyCreate,
    FollowUpTaskDependencyResponse,
    FollowUpTaskResponse,
    FollowUpTaskUpdate,
)
from app.services.cases import get_case_accessible
from app.services.handoff_intelligence import run_triggered_analysis
from app.utils.database import audit, camel_row, new_id, now_utc

router = APIRouter(tags=["Follow-up Tasks"])

_SELECT = """
SELECT t.id, t.case_id AS "caseId", t.title, t.assigned_to AS "assignedTo",
       t.due_date AS "dueDate", t.completed, t.completed_at AS "completedAt",
       t.department_id AS "departmentId"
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


def _validate_department(db: Session, department_id: str | None) -> None:
    if department_id is not None and db.execute(
        text("SELECT 1 FROM departments WHERE id = :id AND active = true"),
        {"id": department_id},
    ).first() is None:
        raise HTTPException(status_code=400, detail="Task department is inactive or does not exist.")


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
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    get_case_accessible(db, case_id, user)
    _validate_department(db, payload.department_id)
    task_id = new_id("TASK")
    prerequisite = (
        _task(db, payload.depends_on_task_id)
        if payload.depends_on_task_id is not None
        else None
    )
    if prerequisite is not None and prerequisite["caseId"] != case_id:
        raise HTTPException(status_code=400, detail="A task dependency must belong to the same case.")
    try:
        db.execute(
            text(
                """
                INSERT INTO follow_up_tasks
                    (id, case_id, title, assigned_to, due_date, completed, completed_at, department_id)
                VALUES (:id, :case_id, :title, :assigned_to, :due_date, false, NULL, :department_id)
                """
            ),
            {
                "id": task_id,
                "case_id": case_id,
                **payload.model_dump(exclude={"depends_on_task_id"}),
            },
        )
        if prerequisite is not None:
            dependency_id = str(uuid4())
            db.execute(
                text(
                    """
                    INSERT INTO follow_up_task_dependencies
                        (id, case_id, task_id, depends_on_task_id, created_by)
                    VALUES (:id, :case_id, :task_id, :depends_on_task_id, :created_by)
                    """
                ),
                {
                    "id": dependency_id,
                    "case_id": case_id,
                    "task_id": task_id,
                    "depends_on_task_id": prerequisite["id"],
                    "created_by": user["id"],
                },
            )
            audit(
                db,
                user,
                "Follow-up task dependency created",
                dependency_id,
                f"task={task_id}; depends_on={prerequisite['id']}",
            )
        db.execute(
            text("UPDATE recovery_cases SET next_action = :title, last_updated = :updated WHERE id = :id"),
            {"title": payload.title, "updated": now_utc(), "id": case_id},
        )
        audit(db, user, "Follow-up task created", task_id, f"case={case_id}")
        db.commit()
        background_tasks.add_task(run_triggered_analysis, case_id)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail="Could not create follow-up task.") from exc
    return _task(db, task_id)


@router.patch("/tasks/{task_id}", response_model=FollowUpTaskResponse)
def update_task(
    task_id: str,
    payload: FollowUpTaskUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    task = _task(db, task_id)
    get_case_accessible(db, task["caseId"], user)
    values = payload.model_dump(exclude_unset=True)
    if not values:
        raise HTTPException(status_code=400, detail="At least one field is required.")
    if "department_id" in values:
        _validate_department(db, values["department_id"])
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
    background_tasks.add_task(run_triggered_analysis, task["caseId"])
    return _task(db, task_id)


@router.post("/tasks/{task_id}/complete", response_model=FollowUpTaskResponse)
def complete_task(
    task_id: str,
    background_tasks: BackgroundTasks,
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
    background_tasks.add_task(run_triggered_analysis, task["caseId"])
    return _task(db, task_id)


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(
    task_id: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> Response:
    task = _task(db, task_id)
    get_case_accessible(db, task["caseId"], user)
    db.execute(text("DELETE FROM follow_up_tasks WHERE id = :id"), {"id": task_id})
    audit(db, user, "Follow-up task removed", task_id, f"case={task['caseId']}")
    db.commit()
    background_tasks.add_task(run_triggered_analysis, task["caseId"])
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/tasks/{task_id}/dependencies",
    response_model=list[FollowUpTaskDependencyResponse],
)
def list_task_dependencies(
    task_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user),
) -> list[dict]:
    task = _task(db, task_id)
    get_case_accessible(db, task["caseId"], user)
    rows = db.execute(
        text(
            """
            SELECT id, case_id AS "caseId", task_id AS "taskId",
                   depends_on_task_id AS "dependsOnTaskId",
                   created_by AS "createdBy", created_at AS "createdAt"
            FROM follow_up_task_dependencies
            WHERE task_id = :task_id
            ORDER BY created_at, id
            """
        ),
        {"task_id": task_id},
    ).mappings()
    return [camel_row(row) for row in rows]


@router.post(
    "/tasks/{task_id}/dependencies",
    status_code=status.HTTP_201_CREATED,
    response_model=FollowUpTaskDependencyResponse,
)
def create_task_dependency(
    task_id: str,
    payload: FollowUpTaskDependencyCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    task = _task(db, task_id)
    get_case_accessible(db, task["caseId"], user)
    prerequisite = _task(db, payload.depends_on_task_id)
    if prerequisite["caseId"] != task["caseId"]:
        raise HTTPException(status_code=400, detail="A task dependency must belong to the same case.")
    if task_id == payload.depends_on_task_id:
        raise HTTPException(status_code=400, detail="A task cannot depend on itself.")

    dependency_id = str(uuid4())
    try:
        db.execute(
            text(
                """
                INSERT INTO follow_up_task_dependencies
                    (id, case_id, task_id, depends_on_task_id, created_by)
                VALUES (:id, :case_id, :task_id, :depends_on_task_id, :created_by)
                """
            ),
            {
                "id": dependency_id,
                "case_id": task["caseId"],
                "task_id": task_id,
                "depends_on_task_id": payload.depends_on_task_id,
                "created_by": user["id"],
            },
        )
        audit(
            db,
            user,
            "Follow-up task dependency created",
            dependency_id,
            f"task={task_id}; depends_on={payload.depends_on_task_id}",
        )
        db.commit()
        background_tasks.add_task(run_triggered_analysis, task["caseId"])
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="The dependency is duplicate, cross-case, or would create a cycle.",
        ) from exc
    return {
        "id": dependency_id,
        "caseId": task["caseId"],
        "taskId": task_id,
        "dependsOnTaskId": payload.depends_on_task_id,
        "createdBy": user["id"],
        "createdAt": now_utc(),
    }


@router.delete(
    "/tasks/{task_id}/dependencies/{dependency_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_task_dependency(
    task_id: str,
    dependency_id: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> Response:
    task = _task(db, task_id)
    get_case_accessible(db, task["caseId"], user)
    result = db.execute(
        text(
            """
            DELETE FROM follow_up_task_dependencies
            WHERE id = :id AND task_id = :task_id AND case_id = :case_id
            """
        ),
        {"id": dependency_id, "task_id": task_id, "case_id": task["caseId"]},
    )
    if result.rowcount == 0:
        db.rollback()
        raise HTTPException(status_code=404, detail="Task dependency not found.")
    audit(db, user, "Follow-up task dependency removed", dependency_id, f"task={task_id}")
    db.commit()
    background_tasks.add_task(run_triggered_analysis, task["caseId"])
    return Response(status_code=status.HTTP_204_NO_CONTENT)
