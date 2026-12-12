from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def new_id(prefix: str) -> str:
    return f"{prefix}-{uuid4()}"


def audit(
    db: Session,
    actor: dict[str, Any],
    action: str,
    target: str,
    detail: str,
) -> None:
    db.execute(
        text(
            """
            INSERT INTO audit_logs
                (id, event_timestamp, actor_name, actor_role, action, target, detail)
            VALUES
                (:id, :timestamp, :actor_name, :actor_role, :action, :target, :detail)
            """
        ),
        {
            "id": new_id("AUD"),
            "timestamp": now_utc(),
            "actor_name": actor["name"],
            "actor_role": actor["role"],
            "action": action,
            "target": target,
            "detail": detail,
        },
    )


def notify(
    db: Session,
    *,
    target_role: str,
    title: str,
    message: str,
    notification_type: str,
    target_user_id: str | None = None,
    related_case_id: str | None = None,
) -> str:
    notification_id = new_id("notif")
    db.execute(
        text(
            """
            INSERT INTO notifications
                (id, target_role, target_user_id, title, message, type, read, created_at, related_case_id)
            VALUES
                (:id, :target_role, :target_user_id, :title, :message, :type, false, :created_at, :related_case_id)
            """
        ),
        {
            "id": notification_id,
            "target_role": target_role,
            "target_user_id": target_user_id,
            "title": title,
            "message": message,
            "type": notification_type,
            "created_at": now_utc(),
            "related_case_id": related_case_id,
        },
    )
    return notification_id


def timeline_stage(
    db: Session,
    case_id: str,
    stage: str,
    completed: bool,
    event_timestamp: datetime | None,
    detail: str | None,
) -> None:
    db.execute(
        text(
            """
            INSERT INTO case_timeline (case_id, stage, completed, event_timestamp, detail)
            VALUES (:case_id, :stage, :completed, :event_timestamp, :detail)
            ON CONFLICT (case_id, stage) DO UPDATE
            SET completed = EXCLUDED.completed,
                event_timestamp = EXCLUDED.event_timestamp,
                detail = EXCLUDED.detail
            """
        ),
        {
            "case_id": case_id,
            "stage": stage,
            "completed": completed,
            "event_timestamp": event_timestamp,
            "detail": detail,
        },
    )


def commit_or_rollback(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise


def camel_row(row: Any) -> dict[str, Any]:
    values = dict(row._mapping) if hasattr(row, "_mapping") else dict(row)
    return {camel_key(str(key)): value for key, value in values.items()}


def camel_key(value: str) -> str:
    first, *rest = value.split("_")
    return first + "".join(part.capitalize() for part in rest)
