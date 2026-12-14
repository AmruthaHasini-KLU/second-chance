export type UserRole = 'student' | 'staff' | 'coordinator' | 'admin';

export type Department =
  | 'Student Counselling'
  | 'Academic Support'
  | 'Career Guidance'
  | 'Financial Support'
  | 'Student Wellbeing';

export type SupportCategory =
  | 'Academic Stress'
  | 'Personal Support'
  | 'Career Guidance'
  | 'Financial Concerns'
  | 'General Student Support';

export type AppointmentType = 'In-Person' | 'Online' | 'Phone Consultation';

export type AppointmentStatus = 'Confirmed' | 'Missed' | 'Rescheduled' | 'Completed';

export type RecoveryCaseStatus =
  | 'Case Created'
  | 'Student Notified'
  | 'Reconnection Requested'
  | 'Rescheduled'
  | 'Callback Requested'
  | 'Alternative Support Selected'
  | 'In Progress'
  | 'Follow-up Completed'
  | 'Referred'
  | 'Support Confirmed';

export type ReferralStatus =
  | 'Awaiting Acknowledgment'
  | 'Accepted'
  | 'In Progress'
  | 'Completed'
  | 'Returned for Clarification';

export type TimelineStageName =
  | 'Appointment Booked'
  | 'Appointment Missed'
  | 'Recovery Case Created'
  | 'Student Notified'
  | 'Student Response'
  | 'Follow-up Assigned'
  | 'Department Referral'
  | 'Referral Acknowledged'
  | 'Support Delivered'
  | 'Case Outcome Recorded'
  | 'Handoff Review';

export interface UserAccount {
  id: string;
  name: string;
  initials: string;
  email: string;
  studentOrStaffId: string;
  role: UserRole;
  department?: Department;
  title: string;
  phone?: string;
  preferredContact?: string;
  active?: boolean;
}

export interface Appointment {
  id: string;
  studentId: string;
  studentName: string;
  studentRef: string;
  department: Department;
  category: SupportCategory;
  type: AppointmentType;
  date: string; // YYYY-MM-DD
  timeSlot: string;
  status: AppointmentStatus;
  createdAt: string;
  recoveryCaseId?: string;
  assignedStaffId?: string;
  assignedStaffName?: string;
}

export interface CaseTimelineStep {
  stage: TimelineStageName;
  completed: boolean;
  timestamp?: string;
  detail?: string;
}

export interface FollowUpTask {
  id: string;
  title: string;
  assignedTo: string;
  dueDate: string;
  completed: boolean;
  completedAt?: string | null;
  departmentId?: string | null;
}

export type HandoffFindingCode =
  | 'UNACKNOWLEDGED_HANDOFF'
  | 'BLOCKED_DEPENDENCY'
  | 'REPEATED_HANDOFF'
  | 'NO_NEXT_ACTION'
  | 'INCONSISTENT_COMPLETION'
  | 'DOWNSTREAM_IMPACT';

export type HandoffReviewDecision = 'accepted' | 'dismissed' | 'deferred';

export interface HandoffEvidence {
  entityType: 'case' | 'task' | 'referral' | 'department';
  entityId: string;
  field: string;
  value: string | number | boolean | null;
}

export interface HandoffRecommendation {
  id: string;
  code: string;
  suggestedAction: string;
  suggestedTeamId?: string | null;
  rationale: string;
  humanApprovalRequired: true;
}

export interface HandoffFinding {
  id: string;
  code: HandoffFindingCode;
  title: string;
  severity: 'low' | 'medium' | 'high';
  explanation: string;
  evidence: HandoffEvidence[];
  affectedTaskIds: string[];
  affectedDepartmentIds: string[];
  recommendations: HandoffRecommendation[];
  humanApprovalRequired: true;
}

export interface HandoffReviewRecord {
  id: string;
  findingId: string;
  recommendationId?: string | null;
  reviewerId: string;
  reviewerName: string;
  reviewerRole: UserRole;
  decision: HandoffReviewDecision;
  rationale?: string | null;
  recordedAt: string;
}

export interface HandoffAnalysis {
  analysisId: string;
  requestId: string;
  caseId: string;
  analyzedAt: string;
  engineVersion: string;
  status: 'completed';
  findings: HandoffFinding[];
  dataWarnings: string[];
  reviewDecisions: HandoffReviewRecord[];
}

export interface HandoffIntelligenceState {
  status: 'not_analyzed' | 'running' | 'completed' | 'failed';
  analysis?: HandoffAnalysis | null;
  requestedAt?: string;
  completedAt?: string | null;
  error?: string | null;
  reviewDecisions: HandoffReviewRecord[];
}

export interface OrganizationIntelligenceSummary {
  totalCasesAnalyzed: number;
  activeAlerts: number;
  criticalIssues: number;
  resolvedIssues: number;
  casesRequiringHumanAttention: number;
}

export interface OrganizationIntelligenceCategory {
  category: string;
  code: string;
  count: number;
  severity: 'low' | 'medium' | 'high';
  explanation: string;
  departments: string[];
  resolutionStatus: 'open' | 'resolved';
  recommendation: string;
}

export interface OrganizationIntelligenceAlert {
  id: string;
  caseId: string;
  caseStatus: string;
  currentDepartment?: string | null;
  category: string;
  code: HandoffFindingCode;
  title: string;
  severity: 'low' | 'medium' | 'high';
  explanation: string;
  evidence: HandoffEvidence[];
  recommendations: HandoffRecommendation[];
  departmentIds: string[];
  departments: string[];
  resolutionStatus: 'open' | 'resolved';
  resolution?: {
    decision: HandoffReviewDecision;
    recordedAt: string;
    rationale?: string | null;
  } | null;
  analyzedAt: string;
}

export interface OrganizationIntelligence {
  summary: OrganizationIntelligenceSummary;
  categories: OrganizationIntelligenceCategory[];
  alerts: OrganizationIntelligenceAlert[];
}

export interface OrganizationAnalysisBackfillResult {
  totalCases: number;
  analyzed: number;
  alreadyAnalyzed: number;
  alreadyRunning: number;
  failed: number;
  errors: string[];
}

export interface StudentCaseExplanation {
  caseId: string;
  status: string;
  simpleExplanation: string;
  latestUpdates: StudentUpdate[];
  completedSteps: CaseTimelineStep[];
  pendingSteps: Array<CaseTimelineStep | FollowUpTask>;
  nextRecommendedAction: string;
  relevantServices: Array<{
    department: string;
    whyItMayHelp: string;
    recommendedNextStep: string;
    access: string;
  }>;
  humanAdvisorNeeded: boolean;
}

export interface StudentAssistantChatResponse {
  answer: string;
  recommendedAction: string;
  providerStatus: 'record_based_assistant';
  providerMessage: string;
  caseId?: string | null;
}

export interface InternalNote {
  id: string;
  date: string;
  note: string;
  author: string;
  role: string;
}

export interface StudentUpdate {
  id: string;
  date: string;
  message: string;
  author: string;
}

export interface RecoveryCase {
  id: string;
  appointmentId: string;
  studentId: string;
  studentName: string;
  studentRef: string;
  originatingDepartment: Department;
  currentDepartment: Department;
  assignedStaffId?: string;
  assignedStaffName?: string;
  assignedCoordinatorName?: string;
  status: RecoveryCaseStatus;
  reconnectionChoice?: 'Reschedule Appointment' | 'Request Callback' | 'Alternative Support';
  callbackPreference?: {
    preferredTime: string;
    contactMethod: string;
    note?: string;
  };
  alternativeSupportChoice?: string;
  rescheduledAppointmentId?: string;
  nextAction: string;
  dueDate: string;
  isOverdue: boolean;
  escalated: boolean;
  assignedDate: string;
  lastUpdated: string;
  studentVisibleUpdates: StudentUpdate[];
  internalStaffNotes: InternalNote[];
  followUpTasks: FollowUpTask[];
  outcomeRecorded?: {
    summary: string;
    confirmedAt: string;
    recordedBy: string;
  };
  timeline: CaseTimelineStep[];
}

export interface DepartmentReferral {
  id: string;
  caseId: string;
  studentRef: string;
  sendingDepartment: Department;
  receivingDepartment: Department;
  referralDate: string;
  assignedTeam: string;
  reason: string;
  acknowledgmentStatus: 'Pending' | 'Acknowledged';
  referralStatus: ReferralStatus;
  lastUpdated: string;
}

export interface NotificationItem {
  id: string;
  targetRole: UserRole | 'all';
  targetUserId?: string;
  title: string;
  message: string;
  type: 'missed' | 'recovery' | 'reschedule' | 'callback' | 'followup' | 'referral';
  read: boolean;
  createdAt: string;
  relatedCaseId?: string;
}

export interface DepartmentConfig {
  id: string;
  name: Department;
  leadName: string;
  slaHours: number;
  active: boolean;
  modes: AppointmentType[];
}

export interface RolePermissionEntry {
  id: string;
  capability: string;
  description: string;
  student: boolean;
  staff: boolean;
  coordinator: boolean;
  admin: boolean;
}

export interface SystemSettings {
  autoCreateRecoveryOnMissed: boolean;
  noSilentClosurePolicy: boolean;
  noForcedReasonPolicy: boolean;
  defaultFollowUpSlaHours: number;
  escalationThresholdHours: number;
  studentNotificationsEnabled: boolean;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  target: string;
  detail: string;
}

export interface SharedPlatformData {
  appointments: Appointment[];
  recoveryCases: RecoveryCase[];
  referrals: DepartmentReferral[];
  notifications: NotificationItem[];
  users: UserAccount[];
  departments: DepartmentConfig[];
  permissions: RolePermissionEntry[];
  settings: SystemSettings;
  auditLogs: AuditLogEntry[];
}
