from __future__ import annotations

import hashlib
import json
import logging
import os
from datetime import datetime, timezone
from uuid import UUID, uuid4

import httpx
from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.schemas.intelligence import (
    HandoffAnalysisRequest,
    HandoffAnalysisResponse,
    HandoffAnalysisView,
)
from app.utils.database import audit, camel_row

logger = logging.getLogger(__name__)
ENGINE_VERSION = "handoff-rules-1.0.0"


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _rows(db: Session, statement: str, params: dict | None = None) -> list[dict]:
    return [
        camel_row(row)
        for row in db.execute(text(statement), params or {}).mappings().all()
    ]


def build_analysis_request(db: Session, case_id: str) -> HandoffAnalysisRequest:
    case = db.execute(
        text(
            """
            SELECT id, status, originating_department_id AS "originatingDepartmentId",
                   current_department_id AS "currentDepartmentId",
                   next_action AS "nextAction", due_date AS "dueDate",
                   last_updated AS "lastUpdated"
            FROM recovery_cases WHERE id = :case_id
            """
        ),
        {"case_id": case_id},
    ).mappings().first()
    if case is None:
        raise HTTPException(status_code=404, detail="Recovery case not found.")

    tasks = _rows(
        db,
        """
        SELECT id, case_id AS "caseId", department_id AS "departmentId",
               due_date AS "dueDate", completed, completed_at AS "completedAt"
        FROM follow_up_tasks WHERE case_id = :case_id ORDER BY id
        """,
        {"case_id": case_id},
    )
    referrals = _rows(
        db,
        """
        SELECT id, case_id AS "caseId",
               sending_department_id AS "sendingDepartmentId",
               receiving_department_id AS "receivingDepartmentId",
               referral_date AS "referralDate", last_updated AS "lastUpdated",
               acknowledgment_status AS "acknowledgmentStatus",
               referral_status AS "referralStatus"
        FROM department_referrals WHERE case_id = :case_id
        ORDER BY referral_date, id
        """,
        {"case_id": case_id},
    )
    dependencies = _rows(
        db,
        """
        SELECT task_id AS "taskId", depends_on_task_id AS "dependsOnTaskId"
        FROM follow_up_task_dependencies
        WHERE case_id = :case_id
        ORDER BY task_id, depends_on_task_id
        """,
        {"case_id": case_id},
    )
    activities = _rows(
        db,
        """
        SELECT id::text AS id, case_id AS "caseId", stage, completed,
               event_timestamp AS timestamp
        FROM case_timeline WHERE case_id = :case_id
        ORDER BY event_timestamp NULLS FIRST, id
        """,
        {"case_id": case_id},
    )
    departments = _rows(
        db,
        """
        SELECT id, name, sla_hours AS "slaHours"
        FROM departments ORDER BY id
        """,
    )
    return HandoffAnalysisRequest(
        analysis_id=uuid4(),
        analyzed_at=_now_utc(),
        case=case,
        departments=departments,
        tasks=tasks,
        referrals=referrals,
        dependencies=dependencies,
        activities=activities,
    )


def _snapshot_hash(request: HandoffAnalysisRequest) -> str:
    snapshot = request.model_dump(
        mode="json",
        by_alias=True,
        exclude={"request_id", "analysis_id", "analyzed_at"},
    )
    snapshot["analysisDate"] = request.analyzed_at.date().isoformat()
    encoded = json.dumps(snapshot, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def _service_config() -> tuple[str, str]:
    base_url = os.getenv("HANDOFF_AI_BASE_URL", "").rstrip("/")
    token = os.getenv("HANDOFF_AI_SERVICE_TOKEN", "")
    if not base_url or not token:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Handoff Intelligence is unavailable because its service is not configured.",
        )
    return base_url, token


def _validate_evidence(
    request: HandoffAnalysisRequest,
    response: HandoffAnalysisResponse,
) -> None:
    if response.case_id != request.case.id or response.analysis_id != request.analysis_id:
        raise ValueError("AI response does not match the requested case or analysis.")
    if response.request_id != request.request_id:
        raise ValueError("AI response request ID does not match.")

    case_fields = request.case.model_dump(mode="json", by_alias=True)
    tasks = {
        item.id: item.model_dump(mode="json", by_alias=True)
        for item in request.tasks
    }
    referrals = {
        item.id: item.model_dump(mode="json", by_alias=True)
        for item in request.referrals
    }
    departments = {
        item.id: item.model_dump(mode="json", by_alias=True)
        for item in request.departments
    }
    dependency_values: dict[str, set[str]] = {}
    for dependency in request.dependencies:
        dependency_values.setdefault(dependency.task_id, set()).add(
            dependency.depends_on_task_id
        )

    fields_by_entity = {
        "case": case_fields,
        "task": tasks,
        "referral": referrals,
        "department": departments,
    }
    for finding in response.findings:
        if not set(finding.affected_task_ids).issubset(tasks):
            raise ValueError("AI response references an unknown task.")
        if not set(finding.affected_department_ids).issubset(departments):
            raise ValueError("AI response references an unknown department.")
        for evidence in finding.evidence:
            if evidence.entity_type == "case":
                entity = case_fields if evidence.entity_id == request.case.id else None
            else:
                entity = fields_by_entity[evidence.entity_type].get(evidence.entity_id)
            if entity is None:
                raise ValueError("AI response evidence references an unknown source entity.")
            if evidence.field == "dependsOnTaskId" and evidence.entity_type == "task":
                if evidence.value not in dependency_values.get(evidence.entity_id, set()):
                    raise ValueError("AI response cites a dependency that was not supplied.")
                continue
            if evidence.field not in entity or entity[evidence.field] != evidence.value:
                raise ValueError("AI response evidence does not match the supplied source data.")
        for recommendation in finding.recommendations:
            if (
                recommendation.suggested_team_id is not None
                and recommendation.suggested_team_id not in departments
            ):
                raise ValueError("AI response recommends an unknown department.")


def _latest_snapshot_run(
    db: Session, case_id: str, input_hash: str
) -> dict | None:
    row = db.execute(
        text(
            """
            SELECT id, status, response_json
            FROM handoff_analysis_runs
            WHERE case_id = :case_id AND input_hash = :input_hash
              AND engine_version = :engine_version
            """
        ),
        {
            "case_id": case_id,
            "input_hash": input_hash,
            "engine_version": ENGINE_VERSION,
        },
    ).mappings().first()
    return dict(row) if row else None


def _review_decisions(db: Session, case_id: str) -> list[dict]:
    return _rows(
        db,
        """
        SELECT decision.id, decision.finding_id AS "findingId",
               decision.recommendation_id AS "recommendationId",
               reviewer.id AS "reviewerId", reviewer.name AS "reviewerName",
               reviewer.role AS "reviewerRole", decision.decision,
               decision.rationale, decision.recorded_at AS "recordedAt"
        FROM handoff_review_decisions decision
        JOIN handoff_findings finding ON finding.id = decision.finding_id
        JOIN users reviewer ON reviewer.id = decision.reviewer_id
        WHERE finding.case_id = :case_id
        ORDER BY decision.recorded_at, decision.id
        """,
        {"case_id": case_id},
    )


def _public_view(
    response_json: dict | str, decisions: list[dict]
) -> dict:
    if isinstance(response_json, str):
        response_json = json.loads(response_json)
    response = HandoffAnalysisResponse.model_validate(response_json)
    return HandoffAnalysisView(
        **response.model_dump(),
        status="completed",
        review_decisions=decisions,
    ).model_dump(mode="json", by_alias=True)


async def analyze_case(db: Session, case_id: str, requested_by: str | None) -> dict:
    request = build_analysis_request(db, case_id)
    input_hash = _snapshot_hash(request)
    existing = _latest_snapshot_run(db, case_id, input_hash)

    if existing and existing["status"] == "completed" and existing["response_json"]:
        return _public_view(
            existing["response_json"], _review_decisions(db, case_id)
        )
    if existing and existing["status"] == "running":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An identical case analysis is already running.",
        )
    base_url, token = _service_config()
    if existing:
        db.execute(
            text(
                """
                UPDATE handoff_analysis_runs
                SET status = 'running', requested_by = :requested_by,
                    requested_at = :requested_at, completed_at = NULL,
                    error_detail = NULL, response_json = NULL
                WHERE id = :id
                """
            ),
            {
                "id": existing["id"],
                "requested_by": requested_by,
                "requested_at": _now_utc(),
            },
        )
        run_id = existing["id"]
    else:
        run_id = request.analysis_id
        inserted = db.execute(
            text(
                """
                INSERT INTO handoff_analysis_runs
                    (id, case_id, requested_by, status, input_hash,
                     engine_version, requested_at)
                VALUES
                    (:id, :case_id, :requested_by, 'running', :input_hash,
                     :engine_version, :requested_at)
                ON CONFLICT (case_id, input_hash, engine_version) DO NOTHING
                RETURNING id
                """
            ),
            {
                "id": run_id,
                "case_id": case_id,
                "requested_by": requested_by,
                "input_hash": input_hash,
                "engine_version": ENGINE_VERSION,
                "requested_at": _now_utc(),
            },
        ).mappings().first()
        if inserted is None:
            db.rollback()
            existing = _latest_snapshot_run(db, case_id, input_hash)
            if existing and existing["status"] == "completed" and existing["response_json"]:
                return _public_view(
                    existing["response_json"], _review_decisions(db, case_id)
                )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An identical case analysis is already running.",
            )
    db.commit()
    request.analysis_id = UUID(str(run_id))

    try:
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(connect=3.0, read=15.0, write=5.0, pool=3.0)
        ) as client:
            result = await client.post(
                f"{base_url}/ai/analyze-case",
                headers={"Authorization": f"Bearer {token}"},
                json=request.model_dump(mode="json", by_alias=True),
            )
    except httpx.TimeoutException as exc:
        _mark_failed(db, run_id, "AI service timed out.")
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Handoff Intelligence timed out. Existing case workflows remain available.",
        ) from exc
    except httpx.RequestError as exc:
        _mark_failed(db, run_id, "AI service is unavailable.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Handoff Intelligence is unavailable. Existing case workflows remain available.",
        ) from exc

    if result.is_error:
        _mark_failed(db, run_id, f"AI service returned HTTP {result.status_code}.")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Handoff Intelligence returned an error.",
        )

    try:
        response = HandoffAnalysisResponse.model_validate(result.json())
        _validate_evidence(request, response)
        if response.engine_version != ENGINE_VERSION:
            raise ValueError("AI engine version does not match the configured version.")
        _persist_response(db, run_id, case_id, response)
    except (ValueError, TypeError, json.JSONDecodeError) as exc:
        _mark_failed(db, run_id, "AI response failed contract validation.")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Handoff Intelligence returned an invalid response.",
        ) from exc

    return _public_view(
        response.model_dump(mode="json", by_alias=True),
        _review_decisions(db, case_id),
    )


def _mark_failed(db: Session, run_id: UUID, error_detail: str) -> None:
    db.execute(
        text(
            """
            UPDATE handoff_analysis_runs
            SET status = 'failed', completed_at = :completed_at,
                error_detail = :error_detail
            WHERE id = :id
            """
        ),
        {
            "id": run_id,
            "completed_at": _now_utc(),
            "error_detail": error_detail[:300],
        },
    )
    db.commit()


def _persist_response(
    db: Session,
    run_id: UUID,
    case_id: str,
    response: HandoffAnalysisResponse,
) -> None:
    response_json = response.model_dump(mode="json", by_alias=True)
    for finding in response.findings:
        db.execute(
            text(
                """
                INSERT INTO handoff_findings
                    (id, analysis_run_id, case_id, code, severity, title,
                     explanation, evidence, affected_task_ids,
                     affected_department_ids)
                VALUES
                    (:id, :run_id, :case_id, :code, :severity, :title,
                     :explanation, CAST(:evidence AS jsonb),
                     CAST(:task_ids AS jsonb), CAST(:department_ids AS jsonb))
                """
            ),
            {
                "id": finding.id,
                "run_id": run_id,
                "case_id": case_id,
                "code": finding.code,
                "severity": finding.severity,
                "title": finding.title,
                "explanation": finding.explanation,
                "evidence": json.dumps(
                    [item.model_dump(mode="json", by_alias=True) for item in finding.evidence]
                ),
                "task_ids": json.dumps(finding.affected_task_ids),
                "department_ids": json.dumps(finding.affected_department_ids),
            },
        )
        for recommendation in finding.recommendations:
            db.execute(
                text(
                    """
                    INSERT INTO handoff_recommendations
                        (id, finding_id, code, suggested_action,
                         suggested_team_id, rationale, human_approval_required)
                    VALUES
                        (:id, :finding_id, :code, :action,
                         :team_id, :rationale, true)
                    """
                ),
                {
                    "id": recommendation.id,
                    "finding_id": finding.id,
                    "code": recommendation.code,
                    "action": recommendation.suggested_action,
                    "team_id": recommendation.suggested_team_id,
                    "rationale": recommendation.rationale,
                },
            )

    db.execute(
        text(
            """
            UPDATE handoff_analysis_runs
            SET status = 'completed', completed_at = :completed_at,
                error_detail = NULL, response_json = CAST(:response_json AS jsonb)
            WHERE id = :id
            """
        ),
        {
            "id": run_id,
            "completed_at": _now_utc(),
            "response_json": json.dumps(response_json),
        },
    )
    db.commit()


def get_case_intelligence(db: Session, case_id: str) -> dict:
    row = db.execute(
        text(
            """
            SELECT status, response_json, requested_at, completed_at, error_detail
            FROM handoff_analysis_runs
            WHERE case_id = :case_id
            ORDER BY requested_at DESC
            LIMIT 1
            """
        ),
        {"case_id": case_id},
    ).mappings().first()
    decisions = _review_decisions(db, case_id)
    if row is None:
        return {
            "status": "not_analyzed",
            "analysis": None,
            "reviewDecisions": decisions,
        }
    if row["status"] != "completed" or not row["response_json"]:
        return {
            "status": row["status"],
            "analysis": None,
            "requestedAt": row["requested_at"],
            "completedAt": row["completed_at"],
            "error": row["error_detail"],
            "reviewDecisions": decisions,
        }
    return {
        "status": "completed",
        "analysis": _public_view(row["response_json"], decisions),
        "reviewDecisions": decisions,
    }


def record_review_decision(
    db: Session,
    case_id: str,
    finding_id: UUID,
    payload,
    user: dict,
) -> dict:
    finding = db.execute(
        text(
            """
            SELECT id FROM handoff_findings
            WHERE id = :finding_id AND case_id = :case_id
            """
        ),
        {"finding_id": finding_id, "case_id": case_id},
    ).first()
    if finding is None:
        raise HTTPException(status_code=404, detail="Handoff finding not found.")

    if payload.recommendation_id is not None:
        recommendation = db.execute(
            text(
                """
                SELECT id FROM handoff_recommendations
                WHERE id = :recommendation_id AND finding_id = :finding_id
                """
            ),
            {
                "recommendation_id": payload.recommendation_id,
                "finding_id": finding_id,
            },
        ).first()
        if recommendation is None:
            raise HTTPException(
                status_code=400,
                detail="The recommendation does not belong to this finding.",
            )

    decision_id = uuid4()
    timestamp = _now_utc()
    db.execute(
        text(
            """
            INSERT INTO handoff_review_decisions
                (id, finding_id, recommendation_id, reviewer_id,
                 decision, rationale, recorded_at)
            VALUES
                (:id, :finding_id, :recommendation_id, :reviewer_id,
                 :decision, :rationale, :recorded_at)
            """
        ),
        {
            "id": decision_id,
            "finding_id": finding_id,
            "recommendation_id": payload.recommendation_id,
            "reviewer_id": user["id"],
            "decision": payload.decision,
            "rationale": payload.rationale,
            "recorded_at": timestamp,
        },
    )
    audit(
        db,
        user,
        "Handoff intelligence reviewed",
        str(finding_id),
        f"case={case_id}; decision={payload.decision}",
    )
    db.commit()
    return {
        "id": decision_id,
        "findingId": finding_id,
        "recommendationId": payload.recommendation_id,
        "reviewerId": user["id"],
        "reviewerName": user["name"],
        "reviewerRole": user["role"],
        "decision": payload.decision,
        "rationale": payload.rationale,
        "recordedAt": timestamp,
    }


async def run_triggered_analysis(case_id: str) -> None:
    if not os.getenv("HANDOFF_AI_BASE_URL") or not os.getenv("HANDOFF_AI_SERVICE_TOKEN"):
        logger.warning("Triggered Handoff analysis skipped: service configuration is incomplete.")
        return
    db = SessionLocal()
    try:
        await analyze_case(db, case_id, None)
    except HTTPException as exc:
        logger.warning(
            "Triggered Handoff analysis failed for case %s with HTTP %s.",
            case_id,
            exc.status_code,
        )
    except Exception:
        logger.exception("Triggered Handoff analysis failed for case %s.", case_id)
    finally:
        db.close()


async def analyze_existing_cases(db: Session, requested_by: str) -> dict:
    _service_config()
    case_ids = [
        str(row["id"])
        for row in db.execute(
            text("SELECT id FROM recovery_cases ORDER BY id")
        ).mappings().all()
    ]
    analyzed = 0
    already_analyzed = 0
    already_running = 0
    failed = 0
    errors: list[str] = []

    for case_id in case_ids:
        try:
            request = build_analysis_request(db, case_id)
            existing = _latest_snapshot_run(
                db, case_id, _snapshot_hash(request)
            )
            if existing and existing["status"] == "completed" and existing["response_json"]:
                already_analyzed += 1
                continue
            if existing and existing["status"] == "running":
                already_running += 1
                continue

            result = await analyze_case(db, case_id, requested_by)
            if result.get("status") == "completed":
                analyzed += 1
            else:
                failed += 1
                errors.append("Analysis did not complete successfully.")
        except HTTPException as exc:
            failed += 1
            detail = exc.detail if isinstance(exc.detail, str) else "Analysis request failed."
            if detail not in errors:
                errors.append(detail)
        except Exception:
            db.rollback()
            failed += 1
            logger.exception("Admin-triggered Handoff analysis failed for case %s.", case_id)
            detail = "An internal error prevented one or more analyses from completing."
            if detail not in errors:
                errors.append(detail)

    return {
        "totalCases": len(case_ids),
        "analyzed": analyzed,
        "alreadyAnalyzed": already_analyzed,
        "alreadyRunning": already_running,
        "failed": failed,
        "errors": errors,
    }
