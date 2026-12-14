from datetime import date as Date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, SecretStr, model_validator

Role = Literal["student", "staff", "coordinator", "admin"]
DepartmentName = Literal[
    "Student Counselling",
    "Academic Support",
    "Career Guidance",
    "Financial Support",
    "Student Wellbeing",
]
AppointmentType = Literal["In-Person", "Online", "Phone Consultation"]
SupportCategory = Literal[
    "Academic Stress",
    "Personal Support",
    "Career Guidance",
    "Financial Concerns",
    "General Student Support",
]
AppointmentStatus = Literal["Confirmed", "Missed", "Rescheduled", "Completed"]
CaseStatus = Literal[
    "Case Created",
    "Student Notified",
    "Reconnection Requested",
    "Rescheduled",
    "Callback Requested",
    "Alternative Support Selected",
    "In Progress",
    "Follow-up Completed",
    "Referred",
    "Support Confirmed",
]
ReconnectionChoice = Literal[
    "Reschedule Appointment",
    "Request Callback",
    "Alternative Support",
]
ReferralStatus = Literal[
    "Awaiting Acknowledgment",
    "Accepted",
    "In Progress",
    "Completed",
    "Returned for Clarification",
]
TimelineStage = Literal[
    "Appointment Booked",
    "Appointment Missed",
    "Recovery Case Created",
    "Student Notified",
    "Student Response",
    "Follow-up Assigned",
    "Department Referral",
    "Referral Acknowledged",
    "Support Delivered",
    "Case Outcome Recorded",
]


def to_camel(value: str) -> str:
    first, *rest = value.split("_")
    return first + "".join(part.capitalize() for part in rest)


class APIModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="forbid",
        str_strip_whitespace=True,
    )


class LoginRequest(APIModel):
    email: str = Field(min_length=3, max_length=320)
    password: SecretStr


class RefreshRequest(APIModel):
    refresh_token: SecretStr


class DepartmentCreate(APIModel):
    id: str = Field(min_length=1, max_length=100)
    name: DepartmentName
    lead_name: str = Field(min_length=1, max_length=200)
    sla_hours: int = Field(gt=0, le=8760)
    active: bool = True
    modes: list[AppointmentType]


class DepartmentUpdate(APIModel):
    lead_name: str | None = Field(default=None, min_length=1, max_length=200)
    sla_hours: int | None = Field(default=None, gt=0, le=8760)
    active: bool | None = None
    modes: list[AppointmentType] | None = None


class ActiveUpdate(APIModel):
    active: bool


class UserCreate(APIModel):
    id: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=200)
    initials: str = Field(min_length=1, max_length=10)
    email: str = Field(min_length=3, max_length=320)
    student_or_staff_id: str = Field(min_length=1, max_length=100)
    role: Role
    department_id: str | None = None
    title: str = Field(default="", max_length=300)
    phone: str | None = Field(default=None, max_length=50)
    preferred_contact: str | None = Field(default=None, max_length=200)
    active: bool = True


class UserUpdate(APIModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    initials: str | None = Field(default=None, min_length=1, max_length=10)
    title: str | None = Field(default=None, max_length=300)
    phone: str | None = Field(default=None, max_length=50)
    preferred_contact: str | None = Field(default=None, max_length=200)
    active: bool | None = None
    department_id: str | None = None


class AppointmentCreate(APIModel):
    department_id: str | None = None
    department: DepartmentName | None = None
    category: SupportCategory
    type: AppointmentType
    date: Date
    time_slot: str = Field(min_length=1, max_length=80)
    assigned_staff_id: str | None = None

    @model_validator(mode="after")
    def require_department(self) -> "AppointmentCreate":
        if self.department_id is None and self.department is None:
            raise ValueError("Provide departmentId or department.")
        return self


class AppointmentUpdate(APIModel):
    category: SupportCategory | None = None
    type: AppointmentType | None = None
    date: Date | None = None
    time_slot: str | None = Field(default=None, min_length=1, max_length=80)
    assigned_staff_id: str | None = None


class RescheduleRequest(APIModel):
    date: Date
    time_slot: str = Field(min_length=1, max_length=80)
    type: AppointmentType | None = None


class CaseRescheduleRequest(APIModel):
    new_date: Date
    new_time_slot: str = Field(min_length=1, max_length=80)
    new_type: AppointmentType


class CallbackRequest(APIModel):
    preferred_time: str = Field(min_length=1, max_length=100)
    contact_method: str = Field(min_length=1, max_length=100)
    note: str | None = Field(default=None, max_length=2000)


class AlternativeSupportRequest(APIModel):
    option_label: str = Field(min_length=1, max_length=300)
    target_department: DepartmentName | None = None


class RecoveryCaseCreate(APIModel):
    appointment_id: str


class CaseUpdate(APIModel):
    status: CaseStatus | None = None
    next_action: str | None = Field(default=None, max_length=500)
    due_date: Date | None = None
    assigned_staff_id: str | None = None
    assigned_coordinator_name: str | None = Field(default=None, max_length=200)
    reconnection_choice: ReconnectionChoice | None = None
    callback_preferred_time: str | None = Field(default=None, max_length=100)
    callback_contact_method: str | None = Field(default=None, max_length=100)
    callback_note: str | None = Field(default=None, max_length=2000)
    alternative_support_choice: str | None = Field(default=None, max_length=300)


class CaseOutcome(APIModel):
    summary: str = Field(min_length=1, max_length=4000)


class FollowUpTaskCreate(APIModel):
    title: str = Field(min_length=1, max_length=300)
    assigned_to: str = Field(min_length=1, max_length=200)
    due_date: Date
    department_id: str | None = None
    depends_on_task_id: str | None = Field(default=None, max_length=100)


class FollowUpTaskUpdate(APIModel):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    assigned_to: str | None = Field(default=None, min_length=1, max_length=200)
    due_date: Date | None = None
    completed: bool | None = None
    department_id: str | None = None


class FollowUpTaskDependencyCreate(APIModel):
    depends_on_task_id: str = Field(min_length=1, max_length=100)


class FollowUpTaskDependencyResponse(APIModel):
    id: str
    case_id: str
    task_id: str
    depends_on_task_id: str
    created_by: str | None = None
    created_at: datetime


class InternalNoteCreate(APIModel):
    note: str = Field(min_length=1, max_length=4000)


class StudentUpdateCreate(APIModel):
    message: str = Field(min_length=1, max_length=4000)


class ReferralCreate(APIModel):
    case_id: str | None = None
    receiving_department_id: str | None = None
    receiving_department: DepartmentName | None = None
    assigned_team: str = Field(min_length=1, max_length=200)
    reason: str = Field(min_length=1, max_length=2000)

    @model_validator(mode="after")
    def require_department(self) -> "ReferralCreate":
        if self.receiving_department_id is None and self.receiving_department is None:
            raise ValueError("Provide receivingDepartmentId or receivingDepartment.")
        return self


class ReferralUpdate(APIModel):
    acknowledgment_status: Literal["Pending", "Acknowledged"] | None = None
    referral_status: ReferralStatus | None = None


class TimelineUpdate(APIModel):
    stage: TimelineStage
    completed: bool
    event_timestamp: datetime | None = None
    detail: str | None = Field(default=None, max_length=2000)


class NotificationCreate(APIModel):
    target_role: Literal["student", "staff", "coordinator", "admin", "all"]
    target_user_id: str | None = None
    title: str = Field(min_length=1, max_length=200)
    message: str = Field(min_length=1, max_length=2000)
    type: Literal["missed", "recovery", "reschedule", "callback", "followup", "referral"]
    related_case_id: str | None = None


class ProfileUpdate(APIModel):
    phone: str | None = Field(default=None, max_length=50)
    preferred_contact: str | None = Field(default=None, max_length=200)
    title: str | None = Field(default=None, max_length=300)


class SystemSettingsUpdate(APIModel):
    auto_create_recovery_on_missed: bool | None = None
    no_silent_closure_policy: bool | None = None
    no_forced_reason_policy: bool | None = None
    default_follow_up_sla_hours: int | None = Field(default=None, gt=0, le=8760)
    escalation_threshold_hours: int | None = Field(default=None, gt=0, le=8760)
    student_notifications_enabled: bool | None = None


class SystemSettingsResponse(APIModel):
    auto_create_recovery_on_missed: bool
    no_silent_closure_policy: bool
    no_forced_reason_policy: bool
    default_follow_up_sla_hours: int
    escalation_threshold_hours: int
    student_notifications_enabled: bool


class RolePermissionUpdate(APIModel):
    student: bool | None = None
    staff: bool | None = None
    coordinator: bool | None = None
    admin: bool | None = None


class RolePermissionResponse(APIModel):
    id: str
    capability: str
    description: str
    student: bool
    staff: bool
    coordinator: bool
    admin: bool


class PaginatedResponse(APIModel):
    count: int
    limit: int
    offset: int
    items: list[dict]


class AuthenticatedUser(APIModel):
    id: str
    name: str
    initials: str
    email: str
    student_or_staff_id: str
    role: Role
    department: str | None = None
    department_id: str | None = None
    title: str = ""
    phone: str | None = None
    preferred_contact: str | None = None
    active: bool = True


class AuthTokenResponse(APIModel):
    access_token: str | None = None
    refresh_token: str | None = None
    token_type: str = "bearer"
    expires_in: int | None = None
    user: AuthenticatedUser | None = None


class DepartmentResponse(APIModel):
    id: str
    name: DepartmentName
    lead_name: str
    sla_hours: int
    active: bool
    modes: list[AppointmentType]


class UserResponse(AuthenticatedUser):
    created_at: datetime | None = None


class AppointmentResponse(APIModel):
    id: str
    student_id: str
    student_name: str
    student_ref: str
    department_id: str
    department: str
    category: SupportCategory
    type: AppointmentType
    date: Date
    time_slot: str
    status: AppointmentStatus
    created_at: datetime | None = None
    recovery_case_id: str | None = None
    assigned_staff_id: str | None = None
    assigned_staff_name: str | None = None


class RecoveryCaseResponse(APIModel):
    id: str
    appointment_id: str
    student_id: str
    student_name: str
    student_ref: str
    originating_department_id: str
    originating_department: str
    current_department_id: str
    current_department: str
    assigned_staff_id: str | None = None
    assigned_staff_name: str | None = None
    assigned_coordinator_name: str | None = None
    status: CaseStatus
    reconnection_choice: ReconnectionChoice | None = None
    callback_preference: dict | None = None
    alternative_support_choice: str | None = None
    rescheduled_appointment_id: str | None = None
    next_action: str
    due_date: Date
    is_overdue: bool
    escalated: bool
    assigned_date: Date
    last_updated: datetime
    outcome_summary: str | None = None
    outcome_confirmed_at: datetime | None = None
    outcome_recorded_by: str | None = None
    student_visible_updates: list[dict] = Field(default_factory=list)
    internal_staff_notes: list[dict] = Field(default_factory=list)
    follow_up_tasks: list[dict] = Field(default_factory=list)
    timeline: list[dict] = Field(default_factory=list)
    outcome_recorded: dict | None = None


class FollowUpTaskResponse(APIModel):
    id: str
    case_id: str
    title: str
    assigned_to: str
    due_date: Date
    completed: bool
    completed_at: datetime | None = None
    department_id: str | None = None


class ReferralResponse(APIModel):
    id: str
    case_id: str
    student_ref: str
    sending_department_id: str
    sending_department: str
    receiving_department_id: str
    receiving_department: str
    referral_date: Date
    assigned_team: str
    reason: str
    acknowledgment_status: Literal["Pending", "Acknowledged"]
    referral_status: ReferralStatus
    last_updated: datetime


class NotificationResponse(APIModel):
    id: str
    target_role: str
    target_user_id: str | None = None
    title: str
    message: str
    type: str
    read: bool
    created_at: datetime
    related_case_id: str | None = None


class InternalNoteResponse(APIModel):
    id: str
    case_id: str
    date: datetime
    note: str
    author: str
    role: str


class StudentUpdateResponse(APIModel):
    id: str
    case_id: str
    date: datetime
    message: str
    author: str


class CaseTimelineResponse(APIModel):
    stage: TimelineStage
    completed: bool
    timestamp: datetime | None = None
    detail: str | None = None
