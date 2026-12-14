from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field, model_validator


def _camel(value: str) -> str:
    first, *rest = value.split("_")
    return first + "".join(part.capitalize() for part in rest)


class ContractModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=_camel,
        populate_by_name=True,
        extra="forbid",
        str_strip_whitespace=True,
    )


class DepartmentInput(ContractModel):
    id: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=200)
    sla_hours: int = Field(default=24, gt=0, le=8760)


class CaseInput(ContractModel):
    id: str = Field(min_length=1, max_length=100)
    status: str = Field(min_length=1, max_length=100)
    originating_department_id: str | None = None
    current_department_id: str | None = None
    assigned_staff_id: str | None = None
    next_action: str | None = Field(default=None, max_length=500)
    due_date: date | None = None
    last_updated: datetime | None = None


class TaskInput(ContractModel):
    id: str = Field(min_length=1, max_length=100)
    case_id: str = Field(min_length=1, max_length=100)
    department_id: str | None = None
    due_date: date | None = None
    completed: bool
    completed_at: datetime | None = None


class ReferralInput(ContractModel):
    id: str = Field(min_length=1, max_length=100)
    case_id: str = Field(min_length=1, max_length=100)
    sending_department_id: str
    receiving_department_id: str
    referral_date: date
    last_updated: datetime | None = None
    acknowledgment_status: Literal["Pending", "Acknowledged"]
    referral_status: str = Field(min_length=1, max_length=100)


class TaskDependencyInput(ContractModel):
    task_id: str = Field(min_length=1, max_length=100)
    depends_on_task_id: str = Field(min_length=1, max_length=100)


class ActivityInput(ContractModel):
    id: str = Field(min_length=1, max_length=100)
    case_id: str = Field(min_length=1, max_length=100)
    stage: str = Field(min_length=1, max_length=100)
    completed: bool
    timestamp: datetime | None = None


class AnalysisRequest(ContractModel):
    analysis_id: UUID = Field(default_factory=uuid4)
    request_id: UUID = Field(default_factory=uuid4)
    analyzed_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    case: CaseInput
    departments: list[DepartmentInput] = Field(default_factory=list, max_length=100)
    tasks: list[TaskInput] = Field(default_factory=list, max_length=500)
    referrals: list[ReferralInput] = Field(default_factory=list, max_length=500)
    dependencies: list[TaskDependencyInput] = Field(default_factory=list, max_length=1000)
    activities: list[ActivityInput] = Field(default_factory=list, max_length=1000)

    @model_validator(mode="after")
    def validate_relationships(self) -> "AnalysisRequest":
        task_ids = [task.id for task in self.tasks]
        if len(task_ids) != len(set(task_ids)):
            raise ValueError("Task IDs must be unique within an analysis.")
        department_ids = [department.id for department in self.departments]
        if len(department_ids) != len(set(department_ids)):
            raise ValueError("Department IDs must be unique within an analysis.")
        department_set = set(department_ids)
        for department_id in (
            self.case.originating_department_id,
            self.case.current_department_id,
        ):
            if department_id is not None and department_id not in department_set:
                raise ValueError("Case departments must be included in the analysis.")
        task_map = {task.id: task for task in self.tasks}
        for task in self.tasks:
            if task.case_id != self.case.id:
                raise ValueError("All tasks must belong to the analyzed case.")
            if task.department_id is not None and task.department_id not in department_set:
                raise ValueError("Task department must be included in the analysis.")
        for referral in self.referrals:
            if referral.case_id != self.case.id:
                raise ValueError("All referrals must belong to the analyzed case.")
            if (
                referral.sending_department_id not in department_set
                or referral.receiving_department_id not in department_set
            ):
                raise ValueError("Referral departments must be included in the analysis.")
        if any(activity.case_id != self.case.id for activity in self.activities):
            raise ValueError("All activities must belong to the analyzed case.")
        dependency_pairs = set()
        for dependency in self.dependencies:
            if dependency.task_id not in task_map or dependency.depends_on_task_id not in task_map:
                raise ValueError("Task dependencies must reference tasks in the analyzed case.")
            if task_map[dependency.task_id].case_id != task_map[dependency.depends_on_task_id].case_id:
                raise ValueError("Task dependencies must remain within one case.")
            pair = (dependency.depends_on_task_id, dependency.task_id)
            if pair in dependency_pairs:
                raise ValueError("Duplicate task dependencies are not allowed.")
            dependency_pairs.add(pair)

        graph = build_dependency_graph(task_map, self.dependencies)
        if not __import__("networkx").is_directed_acyclic_graph(graph):
            raise ValueError("Task dependencies must not contain cycles.")
        if self.analyzed_at.tzinfo is None:
            self.analyzed_at = self.analyzed_at.replace(tzinfo=timezone.utc)
        return self


class Evidence(ContractModel):
    entity_type: Literal["case", "task", "referral", "department"]
    entity_id: str = Field(min_length=1, max_length=200)
    field: str = Field(min_length=1, max_length=100)
    value: str | int | float | bool | None = None


class Recommendation(ContractModel):
    id: UUID = Field(default_factory=uuid4)
    code: str = Field(min_length=1, max_length=100)
    suggested_action: str = Field(min_length=1, max_length=500)
    suggested_team_id: str | None = None
    rationale: str = Field(min_length=1, max_length=1000)
    human_approval_required: Literal[True] = True


class Finding(ContractModel):
    id: UUID = Field(default_factory=uuid4)
    code: Literal[
        "UNACKNOWLEDGED_HANDOFF",
        "BLOCKED_DEPENDENCY",
        "REPEATED_HANDOFF",
        "NO_NEXT_ACTION",
        "INCONSISTENT_COMPLETION",
        "DOWNSTREAM_IMPACT",
    ]
    title: str = Field(min_length=1, max_length=200)
    severity: Literal["low", "medium", "high"]
    explanation: str = Field(min_length=1, max_length=1200)
    evidence: list[Evidence] = Field(min_length=1, max_length=100)
    affected_task_ids: list[str] = Field(default_factory=list, max_length=500)
    affected_department_ids: list[str] = Field(default_factory=list, max_length=100)
    recommendations: list[Recommendation] = Field(min_length=1, max_length=10)
    human_approval_required: Literal[True] = True


class AnalysisResponse(ContractModel):
    analysis_id: UUID
    request_id: UUID
    case_id: str
    analyzed_at: datetime
    engine_version: str
    findings: list[Finding]
    data_warnings: list[str] = Field(default_factory=list)


def build_dependency_graph(task_map: dict[str, TaskInput], dependencies: list[TaskDependencyInput]):
    import networkx as nx

    graph = nx.DiGraph()
    graph.add_nodes_from(task_map)
    for dependency in dependencies:
        graph.add_edge(dependency.depends_on_task_id, dependency.task_id)
    return graph
