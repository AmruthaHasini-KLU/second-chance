from datetime import date

import pytest
from pydantic import ValidationError

from app.engine import analyze_case
from app.schemas import AnalysisRequest, build_dependency_graph


def codes(response):
    return {finding.code for finding in response.findings}


def test_detects_unacknowledged_handoff_and_supports_finance_evidence(base_request):
    finding = next(
        item
        for item in analyze_case(base_request).findings
        if item.code == "UNACKNOWLEDGED_HANDOFF"
    )

    assert finding.affected_department_ids == ["dept-student-affairs", "dept-finance"]
    assert any(
        evidence.entity_id == "REF-1"
        and evidence.field == "acknowledgmentStatus"
        and evidence.value == "Pending"
        for evidence in finding.evidence
    )
    assert finding.human_approval_required is True


def test_detects_blocked_dependency_and_downstream_department_impact(base_request):
    result = analyze_case(base_request)
    blocked = next(item for item in result.findings if item.code == "BLOCKED_DEPENDENCY")
    impact = next(item for item in result.findings if item.code == "DOWNSTREAM_IMPACT")

    assert blocked.affected_task_ids == ["TASK-FINANCE", "TASK-ADMIN"]
    assert impact.affected_task_ids == ["TASK-FINANCE", "TASK-ADMIN"]
    assert impact.affected_department_ids == ["dept-administration"]
    assert any(evidence.entity_id == "TASK-FINANCE" for evidence in impact.evidence)


def test_detects_repeated_handoff_from_recorded_referral_sequence(base_request):
    payload = base_request.model_dump(mode="json", by_alias=True)
    payload["referrals"].append(
        {
            "id": "REF-2",
            "caseId": "CASE-DEMO-1",
            "sendingDepartmentId": "dept-finance",
            "receivingDepartmentId": "dept-student-affairs",
            "referralDate": "2026-12-12",
            "acknowledgmentStatus": "Acknowledged",
            "referralStatus": "Returned for Clarification",
        }
    )

    result = analyze_case(AnalysisRequest.model_validate(payload))

    assert "REPEATED_HANDOFF" in codes(result)
    finding = next(item for item in result.findings if item.code == "REPEATED_HANDOFF")
    assert finding.evidence[0].entity_id == "REF-2"


def test_detects_missing_next_action(base_request):
    payload = base_request.model_dump(mode="json", by_alias=True)
    payload["case"]["nextAction"] = "  "

    result = analyze_case(AnalysisRequest.model_validate(payload))

    assert "NO_NEXT_ACTION" in codes(result)
    finding = next(item for item in result.findings if item.code == "NO_NEXT_ACTION")
    assert finding.evidence[0].value == ""


def test_detects_inconsistent_completed_case_with_open_task(base_request):
    payload = base_request.model_dump(mode="json", by_alias=True)
    payload["case"]["status"] = "Support Confirmed"

    result = analyze_case(AnalysisRequest.model_validate(payload))

    assert "INCONSISTENT_COMPLETION" in codes(result)


def test_empty_records_return_no_fabricated_findings(base_request):
    payload = base_request.model_dump(mode="json", by_alias=True)
    payload["tasks"] = []
    payload["referrals"] = []
    payload["dependencies"] = []

    result = analyze_case(AnalysisRequest.model_validate(payload))

    assert result.findings == []
    assert len(result.data_warnings) == 2


@pytest.mark.parametrize(
    ("acknowledgment_status", "referral_status"),
    [
        ("Pending", "Completed"),
        ("Acknowledged", "Awaiting Acknowledgment"),
    ],
)
def test_conflicting_referral_statuses_warn_and_withhold_handoff_finding(
    base_request, acknowledgment_status, referral_status
):
    payload = base_request.model_dump(mode="json", by_alias=True)
    payload["referrals"][0]["acknowledgmentStatus"] = acknowledgment_status
    payload["referrals"][0]["referralStatus"] = referral_status

    result = analyze_case(AnalysisRequest.model_validate(payload))

    assert "UNACKNOWLEDGED_HANDOFF" not in codes(result)
    assert any(
        "conflicting acknowledgment and referral statuses" in warning
        for warning in result.data_warnings
    )


def test_invalid_cross_case_dependency_is_rejected(base_request):
    payload = base_request.model_dump(mode="json", by_alias=True)
    payload["tasks"][0]["caseId"] = "OTHER-CASE"

    with pytest.raises(ValidationError):
        AnalysisRequest.model_validate(payload)


def test_dependency_cycles_are_rejected(base_request):
    payload = base_request.model_dump(mode="json", by_alias=True)
    payload["dependencies"].append(
        {"taskId": "TASK-FINANCE", "dependsOnTaskId": "TASK-ADMIN"}
    )

    with pytest.raises(ValidationError, match="cycles"):
        AnalysisRequest.model_validate(payload)


def test_graph_contains_explicit_dependency_edges(base_request):
    task_map = {task.id: task for task in base_request.tasks}

    graph = build_dependency_graph(task_map, base_request.dependencies)

    assert graph.has_edge("TASK-FINANCE", "TASK-ADMIN")


def test_invalid_finding_evidence_shape_is_rejected():
    from app.schemas import Finding

    with pytest.raises(ValidationError):
        Finding.model_validate(
            {
                "code": "NO_NEXT_ACTION",
                "title": "No action",
                "severity": "medium",
                "explanation": "No action is recorded.",
                "evidence": [],
                "recommendations": [
                    {
                        "code": "record",
                        "suggestedAction": "Record an action",
                        "rationale": "No action exists",
                    }
                ],
            }
        )
