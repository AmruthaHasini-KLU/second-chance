from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

import networkx as nx

from app.schemas import (
    AnalysisRequest,
    AnalysisResponse,
    Evidence,
    Finding,
    Recommendation,
)
from app.graph_builder import build_workflow_graph

ENGINE_VERSION = "handoff-rules-1.0.0"
COMPLETED_CASE_STATUSES = {"Support Confirmed"}


def _evidence(entity_type: str, entity_id: str, field: str, value) -> Evidence:
    return Evidence(entity_type=entity_type, entity_id=entity_id, field=field, value=value)


def _recommendation(code: str, action: str, rationale: str, team_id: str | None = None):
    return Recommendation(
        code=code,
        suggested_action=action,
        suggested_team_id=team_id,
        rationale=rationale,
    )


def _finding(
    code: str,
    title: str,
    severity: str,
    explanation: str,
    evidence: list[Evidence],
    recommendations: list[Recommendation],
    *,
    task_ids: list[str] | None = None,
    department_ids: list[str] | None = None,
) -> Finding:
    return Finding(
        code=code,
        title=title,
        severity=severity,
        explanation=explanation,
        evidence=evidence,
        recommendations=recommendations,
        affected_task_ids=task_ids or [],
        affected_department_ids=department_ids or [],
    )


def analyze_case(request: AnalysisRequest) -> AnalysisResponse:
    findings: list[Finding] = []
    task_by_id = {task.id: task for task in request.tasks}
    department_by_id = {department.id: department for department in request.departments}
    workflow_graph = build_workflow_graph(request)
    dependency_graph = nx.DiGraph()
    dependency_graph.add_nodes_from(task_by_id)
    for source, target, attributes in workflow_graph.edges(data=True):
        if attributes.get("relation") == "prerequisite_for":
            dependency_graph.add_edge(source[1], target[1])
    department_graph = nx.DiGraph()
    department_graph.add_nodes_from(department_by_id)
    data_warnings: list[str] = []
    repeated_route_referrals = []
    seen_handoff_edges: set[tuple[str, str]] = set()
    for referral in sorted(request.referrals, key=lambda item: (item.referral_date, item.id)):
        edge = (referral.sending_department_id, referral.receiving_department_id)
        if edge in seen_handoff_edges or nx.has_path(department_graph, edge[1], edge[0]):
            repeated_route_referrals.append(referral)
        department_graph.add_edge(*edge)
        seen_handoff_edges.add(edge)

        referral_status_conflicts_with_acknowledgment = (
            referral.acknowledgment_status == "Pending"
            and referral.referral_status != "Awaiting Acknowledgment"
        ) or (
            referral.acknowledgment_status == "Acknowledged"
            and referral.referral_status == "Awaiting Acknowledgment"
        )
        if referral_status_conflicts_with_acknowledgment:
            data_warnings.append(
                f"Referral {referral.id} has conflicting acknowledgment and referral statuses; "
                "handoff acknowledgment findings were withheld."
            )
        elif referral.acknowledgment_status == "Pending":
            recipient = department_by_id[referral.receiving_department_id]
            updated = referral.last_updated
            if updated is not None and updated.tzinfo is None:
                updated = updated.replace(tzinfo=timezone.utc)
            age_hours = (
                max((request.analyzed_at - updated).total_seconds() / 3600, 0)
                if updated is not None
                else max((request.analyzed_at.date() - referral.referral_date).days * 24, 0)
            )
            severity = "high" if age_hours > recipient.sla_hours else "medium"
            findings.append(
                _finding(
                    "UNACKNOWLEDGED_HANDOFF",
                    "Referral awaiting acknowledgment",
                    severity,
                    f"The referral to {recipient.name} is still pending acknowledgment.",
                    [
                        _evidence(
                            "referral",
                            referral.id,
                            "acknowledgmentStatus",
                            referral.acknowledgment_status,
                        ),
                        _evidence(
                            "referral",
                            referral.id,
                            "receivingDepartmentId",
                            referral.receiving_department_id,
                        ),
                    ],
                    [
                        _recommendation(
                            "request_acknowledgment",
                            "Ask the receiving team to acknowledge or return the referral.",
                            "The referral record is still awaiting acknowledgment.",
                            referral.receiving_department_id,
                        )
                    ],
                    department_ids=[
                        referral.sending_department_id,
                        referral.receiving_department_id,
                    ],
                )
            )

    blocked_tasks: list[str] = []
    for dependency in request.dependencies:
        prerequisite = task_by_id[dependency.depends_on_task_id]
        dependent = task_by_id[dependency.task_id]
        if not prerequisite.completed and not dependent.completed:
            blocked_tasks.append(prerequisite.id)
            evidence = [
                _evidence("task", prerequisite.id, "completed", prerequisite.completed),
                _evidence("task", dependent.id, "dependsOnTaskId", prerequisite.id),
            ]
            departments = [
                task.department_id
                for task in (prerequisite, dependent)
                if task.department_id is not None
            ]
            findings.append(
                _finding(
                    "BLOCKED_DEPENDENCY",
                    "Task is blocked by an incomplete prerequisite",
                    "high" if prerequisite.due_date and prerequisite.due_date < request.analyzed_at.date() else "medium",
                    f"Task {dependent.id} depends on incomplete prerequisite task {prerequisite.id}.",
                    evidence,
                    [
                        _recommendation(
                            "complete_prerequisite",
                            f"Review and complete prerequisite task {prerequisite.id}.",
                            "The dependency relationship identifies an incomplete prerequisite.",
                            prerequisite.department_id,
                        )
                    ],
                    task_ids=[prerequisite.id, dependent.id],
                    department_ids=departments,
                )
            )

    if repeated_route_referrals:
        repeated_route_referrals = list(
            {referral.id: referral for referral in repeated_route_referrals}.values()
        )
        affected_departments = list(
            dict.fromkeys(
                department_id
                for referral in repeated_route_referrals
                for department_id in (
                    referral.sending_department_id,
                    referral.receiving_department_id,
                )
            )
        )
        findings.append(
            _finding(
                "REPEATED_HANDOFF",
                "A department appears more than once in the handoff route",
                "medium",
                "The recorded referral sequence returns to a department already seen in this case.",
                [
                    _evidence(
                        "referral",
                        referral.id,
                        "receivingDepartmentId",
                        referral.receiving_department_id,
                    )
                    for referral in repeated_route_referrals
                ],
                [
                    _recommendation(
                        "clarify_handoff_ownership",
                        "Review the referral sequence and clarify the accountable next team.",
                        "The referral history records a repeated department in the route.",
                    )
                ],
                department_ids=affected_departments,
            )
        )

    action = (request.case.next_action or "").strip()
    if not action:
        findings.append(
            _finding(
                "NO_NEXT_ACTION",
                "Case has no recorded next action",
                "medium",
                "The case next-action field is empty.",
                [_evidence("case", request.case.id, "nextAction", request.case.next_action)],
                [
                    _recommendation(
                        "record_next_action",
                        "Agree and record a concrete next action.",
                        "The case record contains no next action.",
                        request.case.current_department_id,
                    )
                ],
                department_ids=[request.case.current_department_id]
                if request.case.current_department_id
                else [],
            )
        )

    unfinished_tasks = [task for task in request.tasks if not task.completed]
    if request.case.status in COMPLETED_CASE_STATUSES and unfinished_tasks:
        findings.append(
            _finding(
                "INCONSISTENT_COMPLETION",
                "Case is confirmed while follow-up tasks remain open",
                "high",
                "The case is marked Support Confirmed but one or more linked tasks are incomplete.",
                [
                    _evidence("case", request.case.id, "status", request.case.status),
                    *[
                        _evidence("task", task.id, "completed", task.completed)
                        for task in unfinished_tasks
                    ],
                ],
                [
                    _recommendation(
                        "review_open_tasks",
                        "Review the open tasks and confirm whether they are still required.",
                        "The case outcome and task completion states do not agree.",
                    )
                ],
                task_ids=[task.id for task in unfinished_tasks],
                department_ids=list(
                    dict.fromkeys(
                        task.department_id
                        for task in unfinished_tasks
                        if task.department_id is not None
                    )
                ),
            )
        )

    for blocked_task_id in dict.fromkeys(blocked_tasks):
        downstream_ids = sorted(nx.descendants(dependency_graph, blocked_task_id))
        downstream_tasks = [task_by_id[task_id] for task_id in downstream_ids]
        affected_departments = list(
            dict.fromkeys(
                task.department_id
                for task in downstream_tasks
                if task.department_id is not None
            )
        )
        if not downstream_tasks:
            continue
        blocker = task_by_id[blocked_task_id]
        findings.append(
            _finding(
                "DOWNSTREAM_IMPACT",
                "Incomplete prerequisite affects downstream work",
                "high" if len(affected_departments) > 1 else "medium",
                f"Completing task {blocker.id} may unblock {len(downstream_tasks)} downstream task(s).",
                [
                    _evidence("task", blocker.id, "completed", blocker.completed),
                    *[
                        _evidence(
                            "task",
                            task_id,
                            "dependsOnTaskId",
                            blocked_task_id,
                        )
                        for task_id in downstream_ids
                    ],
                ],
                [
                    _recommendation(
                        "review_downstream_sequence",
                        "Review the impacted tasks and coordinate their sequence with the affected teams.",
                        "The dependency graph contains downstream tasks reachable from the incomplete prerequisite.",
                        affected_departments[0] if len(affected_departments) == 1 else None,
                    )
                ],
                task_ids=[blocker.id, *downstream_ids],
                department_ids=affected_departments,
            )
        )

    if not request.tasks:
        data_warnings.append("No task records were supplied; task dependency findings are unavailable.")
    if not request.referrals:
        data_warnings.append("No referral records were supplied; handoff findings are unavailable.")

    return AnalysisResponse(
        analysis_id=request.analysis_id,
        request_id=request.request_id,
        case_id=request.case.id,
        analyzed_at=request.analyzed_at,
        engine_version=ENGINE_VERSION,
        findings=findings,
        data_warnings=data_warnings,
    )
