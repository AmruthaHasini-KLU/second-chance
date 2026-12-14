import json
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies.auth import get_current_user, require_roles
from app.schemas.intelligence import HandoffDecisionCreate, StudentAssistantChatRequest
from app.services.cases import CASE_SELECT, enrich_cases, get_case_accessible
from app.services.handoff_intelligence import (
    analyze_existing_cases,
    analyze_case,
    get_case_intelligence,
    record_review_decision,
)
from app.utils.database import camel_row

router = APIRouter(tags=["Handoff Intelligence"])


DETECTION_LABELS = {
    "UNACKNOWLEDGED_HANDOFF": "Unacknowledged Handoff",
    "BLOCKED_DEPENDENCY": "Blocked Dependency",
    "REPEATED_HANDOFF": "Repeated Handoff",
    "NO_NEXT_ACTION": "Missing Next Action",
    "INCONSISTENT_COMPLETION": "Inconsistent Completion",
    "DOWNSTREAM_IMPACT": "Downstream Impact",
}


@router.get("/intelligence/organization")
def organization_intelligence(
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("admin")),
) -> dict:
    rows = db.execute(
        text(
            """
            WITH latest_runs AS (
                SELECT DISTINCT ON (case_id) id, case_id, status, requested_at
                FROM handoff_analysis_runs
                WHERE status = 'completed'
                ORDER BY case_id, requested_at DESC
            )
            SELECT f.id, f.case_id AS "caseId", f.code, f.severity,
                   f.title, f.explanation, f.evidence,
                   f.affected_department_ids AS "departmentIds",
                   c.status AS "caseStatus", c.next_action AS "nextAction",
                   cd.name AS "currentDepartment",
                   r.requested_at AS "analyzedAt"
            FROM handoff_findings f
            JOIN latest_runs r ON r.id = f.analysis_run_id
            JOIN recovery_cases c ON c.id = f.case_id
            LEFT JOIN departments cd ON cd.id = c.current_department_id
            ORDER BY r.requested_at DESC, f.created_at DESC
            """
        )
    ).mappings().all()

    recommendations = db.execute(
        text(
            """
            SELECT r.finding_id AS "findingId", r.id, r.code, r.suggested_action AS "suggestedAction",
                   r.suggested_team_id AS "suggestedTeamId", r.rationale,
                   r.human_approval_required AS "humanApprovalRequired"
            FROM handoff_recommendations r
            """
        )
    ).mappings().all()
    decisions = db.execute(
        text(
            """
            SELECT DISTINCT ON (finding_id) finding_id AS "findingId",
                   decision, recorded_at AS "recordedAt", rationale
            FROM handoff_review_decisions
            ORDER BY finding_id, recorded_at DESC
            """
        )
    ).mappings().all()

    recs_by_finding: dict[str, list[dict]] = {}
    for recommendation in recommendations:
        recs_by_finding.setdefault(str(recommendation["findingId"]), []).append(dict(recommendation))
    decision_by_finding = {
        str(decision["findingId"]): dict(decision)
        for decision in decisions
    }
    dept_rows = db.execute(
        text('SELECT id, name FROM departments')
    ).mappings().all()
    dept_names = {str(row["id"]): row["name"] for row in dept_rows}

    alerts = []
    category_counts: dict[str, dict] = {}
    analyzed_case_ids = set()
    critical_count = 0
    resolved_count = 0
    human_attention_count = 0

    for row in rows:
        finding_id = str(row["id"])
        analyzed_case_ids.add(str(row["caseId"]))
        decision = decision_by_finding.get(finding_id)
        resolution_status = (
            "resolved"
            if decision and decision["decision"] in ("accepted", "dismissed")
            else "open"
        )
        if resolution_status == "resolved":
            resolved_count += 1
        else:
            human_attention_count += 1
        if resolution_status == "open" and (
            row["severity"] == "high"
            or row["code"] in ("INCONSISTENT_COMPLETION", "DOWNSTREAM_IMPACT")
        ):
            critical_count += 1

        department_ids = row["departmentIds"] or []
        if isinstance(department_ids, str):
            department_ids = json.loads(department_ids)
        evidence = row["evidence"] or []
        if isinstance(evidence, str):
            evidence = json.loads(evidence)
        departments = [dept_names[str(dept_id)] for dept_id in department_ids if str(dept_id) in dept_names]

        category = DETECTION_LABELS.get(row["code"], row["code"])
        bucket = category_counts.setdefault(
            category,
            {
                "category": category,
                "code": row["code"],
                "count": 0,
                "severity": "low",
                "explanation": row["explanation"],
                "departments": set(),
                "resolutionStatus": "open",
            },
        )
        bucket["count"] += 1
        bucket["departments"].update(departments)
        severity_rank = {"low": 1, "medium": 2, "high": 3}
        if severity_rank[row["severity"]] > severity_rank[bucket["severity"]]:
            bucket["severity"] = row["severity"]

        alerts.append(
            {
                "id": finding_id,
                "caseId": str(row["caseId"]),
                "caseStatus": row["caseStatus"],
                "currentDepartment": row["currentDepartment"],
                "category": category,
                "code": row["code"],
                "title": row["title"],
                "severity": row["severity"],
                "explanation": row["explanation"],
                "evidence": evidence,
                "recommendations": recs_by_finding.get(finding_id, []),
                "departmentIds": department_ids,
                "departments": departments,
                "resolutionStatus": resolution_status,
                "resolution": decision,
                "analyzedAt": row["analyzedAt"],
            }
        )

    categories = []
    for bucket in category_counts.values():
        bucket["departments"] = sorted(bucket["departments"])
        bucket["recommendation"] = next(
            (
                alert["recommendations"][0]["suggestedAction"]
                for alert in alerts
                if alert["code"] == bucket["code"] and alert["recommendations"]
            ),
            "Review this finding and involve the appropriate human team.",
        )
        categories.append(bucket)

    for category in DETECTION_LABELS.values():
        if not any(item["category"] == category for item in categories):
            code = next((key for key, label in DETECTION_LABELS.items() if label == category), category)
            categories.append(
                {
                    "category": category,
                    "code": code,
                    "count": 0,
                    "severity": "low",
                    "explanation": "No persisted finding for this detector in the latest analyses.",
                    "departments": [],
                    "resolutionStatus": "open",
                    "recommendation": "Continue routine monitoring.",
                }
            )

    analyzed_count = db.execute(
        text("SELECT count(*) FROM recovery_cases WHERE id IN (SELECT DISTINCT case_id FROM handoff_analysis_runs WHERE status = 'completed')")
    ).scalar_one()

    return {
        "summary": {
            "totalCasesAnalyzed": analyzed_count,
            "activeAlerts": sum(1 for alert in alerts if alert["resolutionStatus"] == "open"),
            "criticalIssues": critical_count,
            "resolvedIssues": resolved_count,
            "casesRequiringHumanAttention": human_attention_count,
        },
        "categories": categories,
        "alerts": alerts,
    }


@router.post("/cases/{case_id}/intelligence/analyze")
async def analyze_recovery_case(
    case_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    get_case_accessible(db, case_id, user)
    return await analyze_case(db, case_id, user["id"])


@router.get("/cases/{case_id}/intelligence")
def read_case_intelligence(
    case_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    get_case_accessible(db, case_id, user)
    return get_case_intelligence(db, case_id)


@router.post(
    "/cases/{case_id}/intelligence/findings/{finding_id}/decisions",
    status_code=status.HTTP_201_CREATED,
)
def decide_handoff_finding(
    case_id: str,
    finding_id: UUID,
    payload: HandoffDecisionCreate,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("staff", "coordinator", "admin")),
) -> dict:
    get_case_accessible(db, case_id, user)
    return record_review_decision(db, case_id, finding_id, payload, user)


@router.get("/intelligence/summary")
def organization_intelligence_summary(
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("admin")),
) -> dict:
    return organization_intelligence(db, user)


@router.post("/intelligence/organization/analyze-existing")
async def analyze_existing_organization_cases(
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("admin")),
) -> dict:
    return await analyze_existing_cases(db, user["id"])


def _own_student_data(db: Session, user: dict) -> tuple[list[dict], list[dict], list[dict]]:
    cases = db.execute(
        text(CASE_SELECT + " WHERE c.student_id = :student_id ORDER BY c.last_updated DESC"),
        {"student_id": user["student_or_staff_id"]},
    ).mappings().all()
    case_items = enrich_cases(
        db,
        [dict(camel_row(row)) for row in cases],
        include_internal=False,
    )

    appointments = db.execute(
        text(
            """
            SELECT a.id, d.name AS department, a.appointment_type AS "type",
                   a.appointment_date AS date, a.time_slot AS "timeSlot", a.status,
                   a.recovery_case_id AS "recoveryCaseId"
            FROM appointments a
            JOIN departments d ON d.id = a.department_id
            WHERE a.student_id = :student_id
            ORDER BY a.appointment_date DESC, a.time_slot
            """
        ),
        {"student_id": user["student_or_staff_id"]},
    ).mappings().all()

    notifications = db.execute(
        text(
            """
            SELECT id, title, message, type, read, created_at AS "createdAt"
            FROM notifications
            WHERE target_user_id = :student_id
               OR (target_user_id IS NULL AND target_role IN ('student', 'all'))
            ORDER BY created_at DESC
            LIMIT 50
            """
        ),
        {"student_id": user["student_or_staff_id"]},
    ).mappings().all()

    return case_items, [camel_row(row) for row in appointments], [camel_row(row) for row in notifications]


def _case_explanation(case: dict) -> dict:
    completed_steps = [
        step for step in (case.get("timeline") or [])
        if step.get("completed")
    ]
    pending_steps = [
        step for step in (case.get("timeline") or [])
        if not step.get("completed")
    ]
    follow_up_tasks = case.get("followUpTasks") or []
    pending_tasks = [task for task in follow_up_tasks if not task.get("completed")]
    department = case.get("currentDepartment") or "your assigned support department"
    next_action = case.get("nextAction")
    if not next_action:
        next_action = (
            f"A human advisor in {department} needs to confirm the next step."
        )

    return {
        "caseId": case["id"],
        "status": case["status"],
        "simpleExplanation": (
            f"Your recovery case is currently marked '{case['status']}'. "
            f"It is being coordinated through {department}. "
            "This status describes the recorded support process, not a medical or psychological diagnosis."
        ),
        "latestUpdates": [
            update for update in (case.get("studentVisibleUpdates") or [])[-3:]
        ],
        "completedSteps": completed_steps,
        "pendingSteps": pending_tasks + pending_steps,
        "nextRecommendedAction": next_action,
        "relevantServices": [
            {
                "department": department,
                "whyItMayHelp": f"You have an active case in {department}.",
                "recommendedNextStep": next_action,
                "access": "Use the Recovery Center or book an appointment from the student dashboard.",
            }
        ],
        "humanAdvisorNeeded": (
            case["status"] not in ("Support Confirmed",)
            and not case.get("nextAction")
        ),
    }


@router.get("/student-assistant/context")
def student_assistant_context(
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("student")),
) -> dict:
    cases, appointments, notifications = _own_student_data(db, user)
    departments = db.execute(
        text(
            """
            SELECT id, name, modes, active, sla_hours AS "slaHours"
            FROM departments
            WHERE active = true
            ORDER BY name
            """
        )
    ).mappings().all()
    now = datetime.now().date().isoformat()
    upcoming = [
        item for item in appointments
        if str(item.get("date")) >= now
        and item.get("status") in ("Confirmed", "Rescheduled")
    ]
    missed = [item for item in appointments if item.get("status") == "Missed"]
    follow_ups = [
        task
        for case in cases
        for task in (case.get("followUpTasks") or [])
        if not task.get("completed")
    ]
    return {
        "providerStatus": "record_based_assistant",
        "providerMessage": "This assistant uses only your authorised records. A generative AI provider is not required and no internal coordination data is included.",
        "cases": [_case_explanation(case) for case in cases],
        "appointments": {
            "upcoming": upcoming,
            "missed": missed,
            "recentNotifications": notifications[:10],
            "pendingActions": [
                task.get("title")
                for task in follow_ups
            ],
        },
        "services": [dict(row) for row in departments],
    }


@router.get("/student-assistant/cases/{case_id}/explanation")
def student_case_explanation(
    case_id: str,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("student")),
) -> dict:
    case = get_case_accessible(db, case_id, user)
    return _case_explanation(case)


@router.post("/student-assistant/chat")
def student_assistant_chat(
    payload: StudentAssistantChatRequest,
    db: Session = Depends(get_db),
    user: dict = Depends(require_roles("student")),
) -> dict:
    cases, appointments, notifications = _own_student_data(db, user)
    message = payload.message.lower()
    selected_case = None
    if payload.case_id:
        selected_case = get_case_accessible(db, payload.case_id, user)
    elif len(cases) == 1:
        selected_case = cases[0]

    if "appointment" in message or "booking" in message or "book" in message:
        upcoming = [
            item for item in appointments
            if item.get("status") in ("Confirmed", "Rescheduled")
        ]
        if upcoming:
            answer = "Your upcoming appointments are: " + "; ".join(
                f"{item['date']} at {item['timeSlot']} with {item['department']}"
                for item in upcoming
            ) + "."
        else:
            answer = "I could not find a currently upcoming appointment in your authorised records."
        action = "Open Appointments to book or review a support appointment."
    elif "follow-up" in message or "pending" in message or "next" in message:
        pending = [
            task
            for case in cases
            for task in (case.get("followUpTasks") or [])
            if not task.get("completed")
        ]
        if pending:
            answer = "Your recorded pending follow-up items are: " + "; ".join(
                str(task.get("title", "Follow-up item")) for task in pending
            ) + "."
        elif selected_case:
            answer = f"For the selected case, the recorded next action is: {selected_case.get('nextAction') or 'No next action is currently recorded.'}"
        else:
            answer = "I could not find a pending follow-up in the records available to you."
        action = "Review the Recovery Center or contact the listed department for confirmation."
    elif "department" in message or "service" in message or "help" in message:
        departments = sorted(
            {
                case.get("currentDepartment")
                for case in cases
                if case.get("currentDepartment")
            }
        )
        if departments:
            answer = "Your case information currently points to: " + ", ".join(departments) + "."
        else:
            answer = "No active department is recorded for your cases."
        action = "Open Support Services to compare available university departments."
    elif selected_case or "case" in message or "why" in message or "status" in message:
        if not selected_case and cases:
            selected_case = cases[0]
        if not selected_case:
            answer = "There is no recovery case linked to your account in the available records."
            action = "Book an appointment if you would like to request support."
        else:
            explanation = _case_explanation(selected_case)
            answer = explanation["simpleExplanation"] + " "
            answer += f"The latest recorded next action is: {explanation['nextRecommendedAction']}"
            action = "Review the Recovery Center or ask a human advisor for help."
    else:
        unread = [item for item in notifications if not item.get("read")]
        answer = (
            f"I can explain your own case status, appointments, follow-ups and support options. "
            f"You currently have {len(unread)} unread reminder(s)."
        )
        action = "Choose a specific question, such as 'What is happening with my case?'"

    return {
        "answer": answer,
        "recommendedAction": action,
        "providerStatus": "record_based_assistant",
        "providerMessage": "Generated from your authorised case, appointment and notification records only.",
        "caseId": selected_case["id"] if selected_case else payload.case_id,
    }
