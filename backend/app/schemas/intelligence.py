from datetime import date, datetime, timezone
from typing import Literal
from uuid import UUID, uuid4

from pydantic import Field, model_validator

from app.schemas.common import APIModel


class AnalysisCaseInput(APIModel):
    id: str
    status: str
    originating_department_id: str | None = None
    current_department_id: str | None = None
    next_action: str | None = Field(default=None, max_length=500)
    due_date: date | None = None
    last_updated: datetime | None = None


class AnalysisDepartmentInput(APIModel):
    id: str
    name: str
    sla_hours: int = Field(default=24, gt=0, le=8760)


class AnalysisTaskInput(APIModel):
    id: str
    case_id: str
    department_id: str | None = None
    due_date: date | None = None
    completed: bool
    completed_at: datetime | None = None


class AnalysisReferralInput(APIModel):
    id: str
    case_id: str
    sending_department_id: str
    receiving_department_id: str
    referral_date: date
    last_updated: datetime | None = None
    acknowledgment_status: Literal["Pending", "Acknowledged"]
    referral_status: str


class AnalysisDependencyInput(APIModel):
    task_id: str
    depends_on_task_id: str


class AnalysisActivityInput(APIModel):
    id: str
    case_id: str
    stage: str
    completed: bool
    timestamp: datetime | None = None


class HandoffAnalysisRequest(APIModel):
    request_id: UUID = Field(default_factory=uuid4)
    analysis_id: UUID
    analyzed_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    case: AnalysisCaseInput
    departments: list[AnalysisDepartmentInput] = Field(default_factory=list)
    tasks: list[AnalysisTaskInput] = Field(default_factory=list)
    referrals: list[AnalysisReferralInput] = Field(default_factory=list)
    dependencies: list[AnalysisDependencyInput] = Field(default_factory=list)
    activities: list[AnalysisActivityInput] = Field(default_factory=list)


class HandoffEvidence(APIModel):
    entity_type: Literal["case", "task", "referral", "department"]
    entity_id: str
    field: str
    value: str | int | float | bool | None = None


class HandoffRecommendation(APIModel):
    id: UUID
    code: str
    suggested_action: str
    suggested_team_id: str | None = None
    rationale: str
    human_approval_required: Literal[True] = True


class HandoffFinding(APIModel):
    id: UUID
    code: Literal[
        "UNACKNOWLEDGED_HANDOFF",
        "BLOCKED_DEPENDENCY",
        "REPEATED_HANDOFF",
        "NO_NEXT_ACTION",
        "INCONSISTENT_COMPLETION",
        "DOWNSTREAM_IMPACT",
    ]
    title: str
    severity: Literal["low", "medium", "high"]
    explanation: str
    evidence: list[HandoffEvidence] = Field(min_length=1)
    affected_task_ids: list[str] = Field(default_factory=list)
    affected_department_ids: list[str] = Field(default_factory=list)
    recommendations: list[HandoffRecommendation] = Field(min_length=1)
    human_approval_required: Literal[True] = True


class HandoffAnalysisResponse(APIModel):
    analysis_id: UUID
    request_id: UUID
    case_id: str
    analyzed_at: datetime
    engine_version: str
    findings: list[HandoffFinding]
    data_warnings: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_response_ids(self) -> "HandoffAnalysisResponse":
        finding_ids = [finding.id for finding in self.findings]
        if len(finding_ids) != len(set(finding_ids)):
            raise ValueError("Finding IDs must be unique within an analysis.")
        recommendation_ids = [
            recommendation.id
            for finding in self.findings
            for recommendation in finding.recommendations
        ]
        if len(recommendation_ids) != len(set(recommendation_ids)):
            raise ValueError("Recommendation IDs must be unique within an analysis.")
        return self


class HandoffAnalysisView(HandoffAnalysisResponse):
    status: Literal["completed"]
    review_decisions: list[dict] = Field(default_factory=list)


class HandoffDecisionCreate(APIModel):
    decision: Literal["accepted", "dismissed", "deferred"]
    recommendation_id: UUID | None = None
    rationale: str | None = Field(default=None, max_length=2000)


class HandoffDecisionResponse(APIModel):
    id: UUID
    finding_id: UUID
    recommendation_id: UUID | None
    reviewer_id: str
    reviewer_name: str
    reviewer_role: str
    decision: Literal["accepted", "dismissed", "deferred"]
    rationale: str | None
    recorded_at: datetime


class StudentAssistantChatRequest(APIModel):
    message: str = Field(min_length=1, max_length=2000)
    case_id: str | None = Field(default=None, max_length=100)
