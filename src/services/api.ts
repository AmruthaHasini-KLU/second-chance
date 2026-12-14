import {
  Appointment,
  AppointmentStatus,
  AppointmentType,
  AuditLogEntry,
  CaseTimelineStep,
  Department,
  DepartmentConfig,
  DepartmentReferral,
  FollowUpTask,
  HandoffIntelligenceState,
  HandoffReviewDecision,
  HandoffReviewRecord,
  InternalNote,
  NotificationItem,
  OrganizationAnalysisBackfillResult,
  OrganizationIntelligence,
  RecoveryCase,
  ReferralStatus,
  SharedPlatformData,
  StudentUpdate,
  SupportCategory,
  SystemSettings,
  UserAccount,
  UserRole,
  StudentAssistantChatResponse,
  StudentCaseExplanation,
} from '../types';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const ACCESS_TOKEN_KEY = 'second_chance_access_token';
const REFRESH_TOKEN_KEY = 'second_chance_refresh_token';

export class AuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthorizationError';
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type Paginated<T> = {
  count: number;
  limit: number;
  offset: number;
  items: T[];
};

type ApiUser = Omit<UserAccount, 'department' | 'phone' | 'preferredContact'> & {
  department?: Department | null;
  phone?: string | null;
  preferredContact?: string | null;
  studentOrStaffId: string;
  departmentId?: string | null;
};

type ApiDepartment = DepartmentConfig;

type ApiAppointment = Omit<
  Appointment,
  'assignedStaffId' | 'assignedStaffName' | 'createdAt'
> & {
  departmentId: string;
  createdAt: string | null;
  assignedStaffId?: string | null;
  assignedStaffName?: string | null;
};

type ApiTask = FollowUpTask & {
  caseId: string;
};

type ApiRecoveryCase = Omit<
  RecoveryCase,
  'assignedStaffId' | 'assignedStaffName' | 'assignedCoordinatorName' | 'followUpTasks'
> & {
  originatingDepartmentId: string;
  currentDepartmentId: string;
  assignedStaffId?: string | null;
  assignedStaffName?: string | null;
  assignedCoordinatorName?: string | null;
  callbackPreference?: RecoveryCase['callbackPreference'] | null;
  outcomeRecorded?: RecoveryCase['outcomeRecorded'] | null;
  studentVisibleUpdates: StudentUpdate[];
  internalStaffNotes: InternalNote[];
  followUpTasks: FollowUpTask[];
  timeline: CaseTimelineStep[];
};

type ApiReferral = DepartmentReferral & {
  sendingDepartmentId: string;
  receivingDepartmentId: string;
};

type ApiAuthResponse = {
  accessToken?: string | null;
  refreshToken?: string | null;
};

let refreshInProgress: Promise<void> | null = null;

function clearTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

function saveTokens(tokens: ApiAuthResponse): void {
  if (!tokens.accessToken) {
    throw new Error('The authentication service did not return an access token.');
  }
  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
  if (tokens.refreshToken) {
    localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
  }
}

async function responseError(response: Response): Promise<ApiError> {
  let message = `Request failed (${response.status}).`;
  try {
    const body = (await response.json()) as { detail?: unknown; message?: unknown };
    if (typeof body.detail === 'string') {
      message = body.detail;
    } else if (Array.isArray(body.detail)) {
      message = body.detail
        .map((item) => {
          if (typeof item === 'object' && item !== null && 'msg' in item) {
            return String(item.msg);
          }
          return String(item);
        })
        .join('; ');
    } else if (typeof body.message === 'string') {
      message = body.message;
    }
  } catch {
    message = response.statusText || message;
  }
  return new ApiError(message, response.status);
}

async function fetchResponse(
  path: string,
  init: RequestInit,
  authenticated: boolean
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body !== undefined) headers.set('Content-Type', 'application/json');

  if (authenticated) {
    const accessToken = localStorage.getItem(ACCESS_TOKEN_KEY);
    if (!accessToken) throw new AuthorizationError('Your session has ended. Please sign in again.');
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  try {
    return await fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(`Unable to connect to the SECOND CHANCE API at ${API_BASE_URL}.`);
    }
    throw error;
  }
}

async function refreshAccessToken(): Promise<void> {
  if (refreshInProgress) return refreshInProgress;

  refreshInProgress = (async () => {
    const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
    if (!refreshToken) {
      clearTokens();
      throw new AuthorizationError('Your session has expired. Please sign in again.');
    }
    const response = await fetchResponse(
      '/auth/refresh',
      { method: 'POST', body: JSON.stringify({ refreshToken }) },
      false
    );
    if (!response.ok) {
      clearTokens();
      const error = await responseError(response);
      throw new AuthorizationError(`Your session has expired. ${error.message}`);
    }
    const tokens = (await response.json()) as ApiAuthResponse;
    try {
      saveTokens(tokens);
    } catch (error) {
      clearTokens();
      throw error;
    }
  })();

  try {
    await refreshInProgress;
  } finally {
    refreshInProgress = null;
  }
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  options: { authenticated?: boolean; retryUnauthorized?: boolean } = {}
): Promise<T> {
  const authenticated = options.authenticated ?? true;
  let response = await fetchResponse(path, init, authenticated);
  if (
    response.status === 401 &&
    authenticated &&
    options.retryUnauthorized !== false
  ) {
    await refreshAccessToken();
    response = await fetchResponse(path, init, true);
  }
  if (response.status === 401 && authenticated) {
    clearTokens();
    throw new AuthorizationError('Your session has expired. Please sign in again.');
  }
  if (!response.ok) throw await responseError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function asUser(user: ApiUser): UserAccount {
  return {
    id: user.id,
    name: user.name,
    initials: user.initials,
    email: user.email,
    studentOrStaffId: user.studentOrStaffId,
    role: user.role,
    department: user.department ?? undefined,
    title: user.title,
    phone: user.phone ?? undefined,
    preferredContact: user.preferredContact ?? undefined,
    active: user.active,
  };
}

function asAppointment(appointment: ApiAppointment): Appointment {
  return {
    ...appointment,
    createdAt: appointment.createdAt ?? '',
    assignedStaffId: appointment.assignedStaffId ?? undefined,
    assignedStaffName: appointment.assignedStaffName ?? undefined,
  };
}

function asCase(recoveryCase: ApiRecoveryCase): RecoveryCase {
  return {
    ...recoveryCase,
    assignedStaffId: recoveryCase.assignedStaffId ?? undefined,
    assignedStaffName: recoveryCase.assignedStaffName ?? undefined,
    assignedCoordinatorName: recoveryCase.assignedCoordinatorName ?? undefined,
    callbackPreference: recoveryCase.callbackPreference ?? undefined,
    outcomeRecorded: recoveryCase.outcomeRecorded ?? undefined,
    followUpTasks: recoveryCase.followUpTasks,
  };
}

function asReferral(referral: ApiReferral): DepartmentReferral {
  const { sendingDepartmentId: _sendingDepartmentId, receivingDepartmentId: _receivingDepartmentId, ...item } =
    referral;
  return item;
}

async function getAll<T>(path: string): Promise<T[]> {
  const pageSize = 200;
  const allItems: T[] = [];
  let offset = 0;
  let total = 0;
  do {
    const separator = path.includes('?') ? '&' : '?';
    const page = await request<Paginated<T>>(
      `${path}${separator}limit=${pageSize}&offset=${offset}`
    );
    allItems.push(...page.items);
    total = page.count;
    offset += page.items.length;
    if (page.items.length === 0) break;
  } while (offset < total);
  return allItems;
}

async function notifyUser(payload: {
  targetRole: UserRole;
  targetUserId: string;
  title: string;
  message: string;
  type: NotificationItem['type'];
  relatedCaseId: string;
}): Promise<void> {
  await request<NotificationItem>('/notifications', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export const authApi = {
  async login(email: string, password: string): Promise<UserAccount> {
    clearTokens();
    const tokens = await request<ApiAuthResponse>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify({ email, password }) },
      { authenticated: false }
    );
    saveTokens(tokens);
    try {
      return asUser(await request<ApiUser>('/auth/me'));
    } catch (error) {
      clearTokens();
      throw error;
    }
  },

  async getCurrentUser(): Promise<UserAccount | null> {
    if (!localStorage.getItem(ACCESS_TOKEN_KEY)) return null;
    try {
      return asUser(await request<ApiUser>('/auth/me'));
    } catch (error) {
      if (
        error instanceof AuthorizationError ||
        (error instanceof ApiError && (error.status === 401 || error.status === 403))
      ) {
        clearTokens();
        return null;
      }
      throw error;
    }
  },

  async logout(): Promise<void> {
    try {
      await request<void>('/auth/logout', { method: 'POST' });
    } finally {
      clearTokens();
    }
  },

  async updateCurrentUserProfile(
    updates: Partial<Pick<UserAccount, 'phone' | 'preferredContact' | 'title'>>
  ): Promise<UserAccount> {
    return asUser(
      await request<ApiUser>('/users/me/profile', {
        method: 'PATCH',
        body: JSON.stringify(updates),
      })
    );
  },
};

export async function loadPlatformData(currentUser: UserAccount): Promise<SharedPlatformData> {
  const [appointments, recoveryCases, referrals, notifications, departments, permissions, settings] =
    await Promise.all([
      getAll<ApiAppointment>('/appointments'),
      getAll<ApiRecoveryCase>('/cases'),
      getAll<ApiReferral>('/referrals'),
      getAll<NotificationItem>('/notifications'),
      request<ApiDepartment[]>('/departments'),
      request<SharedPlatformData['permissions']>('/role-permissions'),
      request<SystemSettings>('/system-settings'),
    ]);

  const [users, auditLogs] = await Promise.all([
    currentUser.role === 'admin' || currentUser.role === 'coordinator'
      ? getAll<ApiUser>('/users').then((items) => items.map(asUser))
      : Promise.resolve([currentUser]),
    currentUser.role === 'admin'
      ? getAll<AuditLogEntry>('/audit-logs')
      : Promise.resolve([] as AuditLogEntry[]),
  ]);
  if (!users.some((user) => user.id === currentUser.id)) users.unshift(currentUser);

  return {
    appointments: appointments.map(asAppointment),
    recoveryCases: recoveryCases.map(asCase),
    referrals: referrals.map(asReferral),
    notifications,
    users,
    departments,
    permissions,
    settings,
    auditLogs,
  };
}

export const appointmentsApi = {
  isSlotAvailable(
    appointments: Appointment[],
    department: Department,
    date: string,
    timeSlot: string
  ): boolean {
    return !appointments.some(
      (appointment) =>
        appointment.department === department &&
        appointment.date === date &&
        appointment.timeSlot === timeSlot &&
        (appointment.status === 'Confirmed' || appointment.status === 'Rescheduled')
    );
  },

  async createAppointment(payload: {
    department: Department;
    category: SupportCategory;
    type: AppointmentType;
    date: string;
    timeSlot: string;
  }): Promise<Appointment> {
    return asAppointment(
      await request<ApiAppointment>('/appointments', {
        method: 'POST',
        body: JSON.stringify({
          department: payload.department,
          category: payload.category,
          type: payload.type,
          date: payload.date,
          timeSlot: payload.timeSlot,
        }),
      })
    );
  },

  async updateStatus(appointmentId: string, status: AppointmentStatus): Promise<void> {
    if (status === 'Completed') {
      await request<void>(`/appointments/${encodeURIComponent(appointmentId)}/complete`, {
        method: 'POST',
      });
      return;
    }
    if (status === 'Missed') {
      await this.markMissed(appointmentId);
      return;
    }
    throw new Error(`The backend does not provide an action to set appointment status to "${status}".`);
  },

  async markMissed(appointmentId: string): Promise<RecoveryCase> {
    const result = await request<{ appointment: ApiAppointment; recoveryCaseId: string | null }>(
      `/appointments/${encodeURIComponent(appointmentId)}/missed`,
      { method: 'POST' }
    );
    return result.recoveryCaseId
      ? asCase(
          await request<ApiRecoveryCase>(
            `/cases/${encodeURIComponent(result.recoveryCaseId)}`
          )
        )
      : await createRecoveryCase(appointmentId);
  },
};

export const recoveryCasesApi = {
  async reschedule(payload: {
    caseId: string;
    newDate: string;
    newTimeSlot: string;
    newType: AppointmentType;
  }): Promise<Appointment> {
    return asAppointment(
      await request<ApiAppointment>(`/cases/${encodeURIComponent(payload.caseId)}/reschedule`, {
        method: 'POST',
        body: JSON.stringify({
          newDate: payload.newDate,
          newTimeSlot: payload.newTimeSlot,
          newType: payload.newType,
        }),
      })
    );
  },

  async requestCallback(payload: {
    caseId: string;
    preferredTime: string;
    contactMethod: string;
    note?: string;
  }): Promise<void> {
    await request<ApiRecoveryCase>(`/cases/${encodeURIComponent(payload.caseId)}/callback`, {
      method: 'POST',
      body: JSON.stringify({
        preferredTime: payload.preferredTime,
        contactMethod: payload.contactMethod,
        note: payload.note,
      }),
    });
  },

  async chooseAlternativeSupport(payload: {
    caseId: string;
    optionLabel: string;
    targetDepartment?: Department;
  }): Promise<void> {
    await request<ApiRecoveryCase>(
      `/cases/${encodeURIComponent(payload.caseId)}/alternative-support`,
      {
        method: 'POST',
        body: JSON.stringify({
          optionLabel: payload.optionLabel,
          targetDepartment: payload.targetDepartment,
        }),
      }
    );
  },

  async addInternalNote(caseId: string, note: string): Promise<void> {
    await request<InternalNote>(`/cases/${encodeURIComponent(caseId)}/notes`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    });
  },

  async addStudentUpdate(
    caseId: string,
    message: string,
    studentId: string
  ): Promise<void> {
    await request<StudentUpdate>(`/cases/${encodeURIComponent(caseId)}/updates`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
    await notifyUser({
      targetRole: 'student',
      targetUserId: studentId,
      title: 'Update on Your Recovery Case',
      message: `Your support team posted an update on case ${caseId}.`,
      type: 'followup',
      relatedCaseId: caseId,
    });
  },

  async completeFollowUpTask(
    caseId: string,
    taskId: string,
    studentId: string,
    markDelivered = false
  ): Promise<void> {
    await request<ApiTask>(`/tasks/${encodeURIComponent(taskId)}/complete`, { method: 'POST' });
    await request<ApiRecoveryCase>(`/cases/${encodeURIComponent(caseId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: markDelivered ? 'Follow-up Completed' : 'In Progress',
        nextAction: markDelivered
          ? 'Ready for coordinator review or case outcome recording'
          : 'Continue scheduled follow-up',
      }),
    });
    await request<CaseTimelineStep[]>(`/cases/${encodeURIComponent(caseId)}/timeline`, {
      method: 'PUT',
      body: JSON.stringify({
        stage: 'Follow-up Assigned',
        completed: true,
        detail: 'Follow-up task completed.',
      }),
    });
    if (markDelivered) {
      await request<CaseTimelineStep[]>(`/cases/${encodeURIComponent(caseId)}/timeline`, {
        method: 'PUT',
        body: JSON.stringify({
          stage: 'Support Delivered',
          completed: true,
          detail: 'Support follow-up delivered.',
        }),
      });
    }
    await this.addStudentUpdate(
      caseId,
      markDelivered
        ? 'Your support follow-up has been completed.'
        : 'Your advisor completed a follow-up step for your case.',
      studentId
    );
  },

  async updateStatus(
    caseId: string,
    status: RecoveryCase['status'],
    nextAction?: string
  ): Promise<void> {
    await request<ApiRecoveryCase>(`/cases/${encodeURIComponent(caseId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, nextAction }),
    });
  },

  async assignStaff(
    caseId: string,
    staffId: string,
    staffName: string,
    assignedBy: string
  ): Promise<void> {
    await request<ApiRecoveryCase>(`/cases/${encodeURIComponent(caseId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ assignedStaffId: staffId }),
    });
    await notifyUser({
      targetRole: 'staff',
      targetUserId: staffId,
      title: 'Case Assigned to You',
      message: `${assignedBy} assigned case ${caseId} to you (${staffName}).`,
      type: 'recovery',
      relatedCaseId: caseId,
    });
  },

  async assignTask(
    caseId: string,
    title: string,
    assignedTo: string,
    dueDate: string,
    departmentId?: string,
    dependsOnTaskId?: string
  ): Promise<void> {
    await request<ApiTask>(`/cases/${encodeURIComponent(caseId)}/tasks`, {
      method: 'POST',
      body: JSON.stringify({ title, assignedTo, dueDate, departmentId, dependsOnTaskId }),
    });
    await request<CaseTimelineStep[]>(`/cases/${encodeURIComponent(caseId)}/timeline`, {
      method: 'PUT',
      body: JSON.stringify({
        stage: 'Follow-up Assigned',
        completed: true,
        detail: `Task assigned to ${assignedTo}.`,
      }),
    });
  },

  async removeTask(taskId: string): Promise<void> {
    await request<void>(`/tasks/${encodeURIComponent(taskId)}`, { method: 'DELETE' });
  },

  async escalate(caseId: string): Promise<void> {
    await request<ApiRecoveryCase>(`/cases/${encodeURIComponent(caseId)}/escalate`, {
      method: 'POST',
    });
  },

  async recordOutcome(caseId: string, summary: string, studentId: string): Promise<void> {
    await request<ApiRecoveryCase>(`/cases/${encodeURIComponent(caseId)}/outcome`, {
      method: 'POST',
      body: JSON.stringify({ summary }),
    });
    await this.addStudentUpdate(
      caseId,
      `Your support outcome was recorded: ${summary}`,
      studentId
    );
  },
};

export const referralsApi = {
  async create(payload: {
    caseId: string;
    receivingDepartment: Department;
    assignedTeam: string;
    reason: string;
  }): Promise<DepartmentReferral> {
    return asReferral(
      await request<ApiReferral>('/referrals', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    );
  },

  async updateStatus(referralId: string, status: ReferralStatus): Promise<void> {
    const update: {
      referralStatus: ReferralStatus;
      acknowledgmentStatus?: 'Pending' | 'Acknowledged';
    } = { referralStatus: status };
    if (status === 'Awaiting Acknowledgment') update.acknowledgmentStatus = 'Pending';
    if (status === 'Accepted') update.acknowledgmentStatus = 'Acknowledged';
    await request<ApiReferral>(`/referrals/${encodeURIComponent(referralId)}`, {
      method: 'PATCH',
      body: JSON.stringify(update),
    });
  },
};

export const handoffIntelligenceApi = {
  async get(caseId: string): Promise<HandoffIntelligenceState> {
    return request<HandoffIntelligenceState>(
      `/cases/${encodeURIComponent(caseId)}/intelligence`
    );
  },

  async analyze(caseId: string): Promise<HandoffIntelligenceState['analysis']> {
    return request<HandoffIntelligenceState['analysis']>(
      `/cases/${encodeURIComponent(caseId)}/intelligence/analyze`,
      { method: 'POST' }
    );
  },

  async decide(
    caseId: string,
    findingId: string,
    decision: HandoffReviewDecision,
    recommendationId?: string,
    rationale?: string
  ): Promise<HandoffReviewRecord> {
    return request<HandoffReviewRecord>(
      `/cases/${encodeURIComponent(caseId)}/intelligence/findings/${encodeURIComponent(findingId)}/decisions`,
      {
        method: 'POST',
        body: JSON.stringify({
          decision,
          recommendationId,
          rationale: rationale?.trim() || undefined,
        }),
      }
    );
  },
};

export const organizationIntelligenceApi = {
  async get(): Promise<OrganizationIntelligence> {
    return request<OrganizationIntelligence>('/intelligence/organization');
  },

  async analyzeExistingCases(): Promise<OrganizationAnalysisBackfillResult> {
    return request<OrganizationAnalysisBackfillResult>(
      '/intelligence/organization/analyze-existing',
      { method: 'POST' }
    );
  },
};

export const studentAssistantApi = {
  async getContext(): Promise<unknown> {
    return request<unknown>('/student-assistant/context');
  },

  async explainCase(caseId: string): Promise<StudentCaseExplanation> {
    return request<StudentCaseExplanation>(
      `/student-assistant/cases/${encodeURIComponent(caseId)}/explanation`
    );
  },

  async chat(message: string, caseId?: string): Promise<StudentAssistantChatResponse> {
    return request<StudentAssistantChatResponse>('/student-assistant/chat', {
      method: 'POST',
      body: JSON.stringify({ message, caseId }),
    });
  },
};

export const adminApi = {
  async createUser(payload: {
    name: string;
    email: string;
    role: UserRole;
    departmentId?: string;
    title: string;
  }): Promise<UserAccount> {
    const nameParts = payload.name.trim().split(/\s+/);
    const initials = nameParts.map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'U';
    const rolePrefix: Record<UserRole, string> = {
      student: 'STU',
      staff: 'STF',
      coordinator: 'CRD',
      admin: 'ADM',
    };
    const userId = crypto.randomUUID();
    const identifier = `${rolePrefix[payload.role]}-${new Date().getFullYear()}-${userId
      .slice(0, 8)
      .toUpperCase()}`;
    return asUser(
      await request<ApiUser>('/users', {
        method: 'POST',
        body: JSON.stringify({
          id: userId,
          name: payload.name,
          initials,
          email: payload.email,
          studentOrStaffId: identifier,
          role: payload.role,
          departmentId: payload.departmentId,
          title: payload.title,
          active: true,
        }),
      })
    );
  },

  async setUserActive(userId: string, active: boolean): Promise<void> {
    await request<ApiUser>(`/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    });
  },

  async updateDepartment(
    departmentId: string,
    updates: Partial<Pick<DepartmentConfig, 'leadName' | 'slaHours' | 'active' | 'modes'>>
  ): Promise<void> {
    await request<ApiDepartment>(`/departments/${encodeURIComponent(departmentId)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  async updatePermission(
    permissionId: string,
    role: UserRole,
    allowed: boolean
  ): Promise<void> {
    await request<SharedPlatformData['permissions'][number]>(
      `/role-permissions/${encodeURIComponent(permissionId)}`,
      { method: 'PATCH', body: JSON.stringify({ [role]: allowed }) }
    );
  },

  async updateSettings(updates: Partial<SystemSettings>): Promise<void> {
    await request<SystemSettings>('/system-settings', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },
};

export const notificationsApi = {
  async markRead(notificationId: string): Promise<void> {
    await request<{ id: string; read: boolean }>(
      `/notifications/${encodeURIComponent(notificationId)}/read`,
      { method: 'PATCH' }
    );
  },

  async markAllRead(): Promise<void> {
    await request<{ updated: number }>('/notifications/read-all', { method: 'POST' });
  },
};

export async function createRecoveryCase(appointmentId: string): Promise<RecoveryCase> {
  return asCase(
    await request<ApiRecoveryCase>('/cases', {
      method: 'POST',
      body: JSON.stringify({ appointmentId }),
    })
  );
}

export async function updateAppointment(
  appointmentId: string,
  updates: Partial<Pick<Appointment, 'category' | 'type' | 'date' | 'timeSlot' | 'assignedStaffId'>>
): Promise<Appointment> {
  return asAppointment(
    await request<ApiAppointment>(`/appointments/${encodeURIComponent(appointmentId)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    })
  );
}

export async function getDashboardStats(): Promise<Record<string, unknown>> {
  return request<Record<string, unknown>>('/dashboard/stats');
}
