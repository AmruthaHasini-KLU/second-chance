import {
  Appointment,
  AppointmentStatus,
  AppointmentType,
  AuditLogEntry,
  Department,
  DepartmentConfig,
  DepartmentReferral,
  NotificationItem,
  RecoveryCase,
  ReferralStatus,
  SharedPlatformData,
  SupportCategory,
  SystemSettings,
  TimelineStageName,
  UserAccount,
  UserRole,
} from '../types';
import { DEMO_ACCOUNTS, INITIAL_PLATFORM_DATA, buildBaseTimeline } from '../data/mockData';

/**
 * REST API-Ready Service Layer with Role-Based Authorization (RBAC)
 * -----------------------------------------------------------------
 * Enforces role permissions and scoped data views at the service boundary
 * (prepared for Spring Boot REST Controllers, PostgreSQL, and ServiceNow adapters).
 */

const STORAGE_KEY = 'second_chance_platform_data_v2';
const USER_STORAGE_KEY = 'second_chance_current_user_v2';

export class AuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthorizationError';
  }
}

export function assertRole(actor: UserAccount | null, allowedRoles: UserRole[]): UserAccount {
  if (!actor) {
    throw new AuthorizationError('Authentication required to perform this action.');
  }
  if (!allowedRoles.includes(actor.role)) {
    throw new AuthorizationError(
      `Access denied: role "${actor.role}" is not authorized for this operation.`
    );
  }
  return actor;
}

function formatNow(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

function formatDateOnly(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function appendAudit(
  logs: AuditLogEntry[],
  actor: UserAccount,
  action: string,
  target: string,
  detail: string
): AuditLogEntry[] {
  const entry: AuditLogEntry = {
    id: `AUD-${104 + logs.length}`,
    timestamp: formatNow(),
    actorName: actor.name,
    actorRole: actor.role,
    action,
    target,
    detail,
  };
  return [entry, ...logs];
}

export function loadPlatformData(): SharedPlatformData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(INITIAL_PLATFORM_DATA);
    const parsed = JSON.parse(raw) as Partial<SharedPlatformData>;
    return {
      ...structuredClone(INITIAL_PLATFORM_DATA),
      ...parsed,
    };
  } catch {
    return structuredClone(INITIAL_PLATFORM_DATA);
  }
}

export function savePlatformData(data: SharedPlatformData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore quota issues
  }
}

/**
 * Service-layer authorization filter:
 * Returns ONLY the slice of data each role is authorized to inspect.
 */
export function getAuthorizedDataForUser(
  data: SharedPlatformData,
  user: UserAccount | null
): SharedPlatformData {
  if (!user) {
    return {
      ...data,
      appointments: [],
      recoveryCases: [],
      referrals: [],
      notifications: [],
      users: [],
      auditLogs: [],
    };
  }

  if (user.role === 'student') {
    return {
      ...data,
      appointments: data.appointments.filter((a) => a.studentId === user.studentOrStaffId),
      recoveryCases: data.recoveryCases
        .filter((c) => c.studentId === user.studentOrStaffId)
        .map((c) => ({
          ...c,
          internalStaffNotes: [], // Never expose internal staff notes to students
        })),
      referrals: [],
      notifications: data.notifications.filter(
        (n) =>
          (n.targetRole === 'student' && (!n.targetUserId || n.targetUserId === user.studentOrStaffId)) ||
          n.targetRole === 'all'
      ),
      users: [user],
      auditLogs: [],
    };
  }

  if (user.role === 'staff') {
    const authorizedCases = data.recoveryCases.filter(
      (c) =>
        c.assignedStaffId === user.studentOrStaffId ||
        c.currentDepartment === user.department ||
        c.originatingDepartment === user.department
    );
    const authorizedCaseIds = new Set(authorizedCases.map((c) => c.id));
    const authorizedAppointments = data.appointments.filter(
      (a) =>
        a.assignedStaffId === user.studentOrStaffId ||
        a.department === user.department ||
        (a.recoveryCaseId && authorizedCaseIds.has(a.recoveryCaseId))
    );
    return {
      ...data,
      appointments: authorizedAppointments,
      recoveryCases: authorizedCases,
      referrals: data.referrals.filter(
        (r) =>
          r.sendingDepartment === user.department ||
          r.receivingDepartment === user.department ||
          authorizedCaseIds.has(r.caseId)
      ),
      notifications: data.notifications.filter(
        (n) => n.targetRole === 'staff' || n.targetRole === 'all'
      ),
      users: data.users.filter((u) => u.role === 'staff' || u.role === 'student'),
      auditLogs: [],
    };
  }

  if (user.role === 'coordinator') {
    // Coordinator gets unified cross-department view with masked personal names (uses Student Ref ID)
    return {
      ...data,
      recoveryCases: data.recoveryCases.map((c) => ({
        ...c,
        studentName: `Student ${c.studentRef}`,
      })),
      appointments: data.appointments.map((a) => ({
        ...a,
        studentName: `Student ${a.studentRef}`,
      })),
      notifications: data.notifications.filter(
        (n) => n.targetRole === 'coordinator' || n.targetRole === 'all'
      ),
      users: data.users.filter((u) => u.role === 'staff' || u.role === 'coordinator'),
      auditLogs: [],
    };
  }

  // Administrator: full organization governance view
  return {
    ...data,
    notifications: data.notifications.filter(
      (n) => n.targetRole === 'admin' || n.targetRole === 'all'
    ),
  };
}

function deriveNameFromIdentifier(identifier: string): { name: string; initials: string } {
  const localPart = identifier.includes('@') ? identifier.split('@')[0] : identifier;
  const cleaned = localPart
    .replace(/[._-]+/g, ' ')
    .replace(/\d+/g, ' ')
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return { name: 'University User', initials: 'UU' };
  }
  const formatted = words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
  const initials = words
    .map((w) => w.charAt(0).toUpperCase())
    .join('')
    .slice(0, 2);
  return { name: formatted, initials: initials || formatted.slice(0, 2).toUpperCase() };
}

export const authApi = {
  getCurrentUser(): UserAccount | null {
    try {
      const raw = localStorage.getItem(USER_STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as UserAccount;
    } catch {
      return null;
    }
  },
  loginWithCredentials(
    data: SharedPlatformData,
    identifier: string,
    selectedRole: UserRole
  ): { user: UserAccount; nextData: SharedPlatformData } {
    const trimmed = identifier.trim();
    const normalized = trimmed.toLowerCase();
    const pool = data.users.length > 0 ? data.users : DEMO_ACCOUNTS;

    // 1. Check if credential matches any registered user (same role first, or any role by exact email/ID)
    const exactSameRole = pool.find(
      (u) =>
        (u.email.toLowerCase() === normalized || u.studentOrStaffId.toLowerCase() === normalized) &&
        u.role === selectedRole
    );
    const exactAnyRole = pool.find(
      (u) => u.email.toLowerCase() === normalized || u.studentOrStaffId.toLowerCase() === normalized
    );

    let user: UserAccount;
    let updatedUsers = data.users;

    if (exactSameRole) {
      user = exactSameRole;
    } else if (exactAnyRole) {
      user = exactAnyRole;
    } else if (trimmed.length > 0) {
      // 2. Custom email or ID entered: create/authenticate an account using the entered name/email & selected role
      const { name, initials } = deriveNameFromIdentifier(trimmed);
      const prefix =
        selectedRole === 'student'
          ? 'STU'
          : selectedRole === 'staff'
            ? 'STF'
            : selectedRole === 'coordinator'
              ? 'CRD'
              : 'ADM';
      user = {
        id: `usr-custom-${Date.now()}`,
        name,
        initials,
        email: trimmed.includes('@') ? trimmed : `${normalized}@university.edu`,
        studentOrStaffId: `${prefix}-2026-${700 + pool.length}`,
        role: selectedRole,
        department: selectedRole === 'staff' ? 'Student Counselling' : selectedRole === 'coordinator' ? 'Student Wellbeing' : undefined,
        title:
          selectedRole === 'student'
            ? 'University Student'
            : selectedRole === 'staff'
              ? 'Student Support Advisor'
              : selectedRole === 'coordinator'
                ? 'Joined-Up Case Coordinator'
                : 'Platform Administrator',
        active: true,
      };
      updatedUsers = [user, ...data.users];
    } else {
      user = pool.find((u) => u.role === selectedRole) ?? DEMO_ACCOUNTS[0];
    }

    if (user.active === false) {
      throw new AuthorizationError('This account is currently deactivated. Contact an administrator.');
    }

    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    const nextData: SharedPlatformData = {
      ...data,
      users: updatedUsers,
      auditLogs: appendAudit(
        data.auditLogs,
        user,
        'USER_SIGN_IN',
        user.studentOrStaffId,
        `Authenticated as ${user.role.toUpperCase()} (${user.name}).`
      ),
    };
    savePlatformData(nextData);
    return { user, nextData };
  },
  updateCurrentUserProfile(
    data: SharedPlatformData,
    actor: UserAccount,
    updates: Partial<Pick<UserAccount, 'phone' | 'preferredContact' | 'title'>>
  ): { user: UserAccount; nextData: SharedPlatformData } {
    const updatedUser: UserAccount = { ...actor, ...updates };
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(updatedUser));
    const nextData: SharedPlatformData = {
      ...data,
      users: data.users.map((u) => (u.id === actor.id ? updatedUser : u)),
      auditLogs: appendAudit(
        data.auditLogs,
        actor,
        'PROFILE_UPDATED',
        actor.studentOrStaffId,
        'Updated personal profile preferences.'
      ),
    };
    savePlatformData(nextData);
    return { user: updatedUser, nextData };
  },
  logout(): void {
    localStorage.removeItem(USER_STORAGE_KEY);
  },
};

export const appointmentsApi = {
  isSlotAvailable(
    appointments: Appointment[],
    department: Department,
    date: string,
    timeSlot: string
  ): boolean {
    return !appointments.some(
      (a) =>
        a.department === department &&
        a.date === date &&
        a.timeSlot === timeSlot &&
        (a.status === 'Confirmed' || a.status === 'Rescheduled')
    );
  },

  createAppointment(
    data: SharedPlatformData,
    actor: UserAccount | null,
    payload: {
      department: Department;
      category: SupportCategory;
      type: AppointmentType;
      date: string;
      timeSlot: string;
    }
  ): { nextData: SharedPlatformData; appointment: Appointment } {
    const student =
      actor && actor.role === 'student'
        ? actor
        : DEMO_ACCOUNTS.find((u) => u.role === 'student')!;

    if (!appointmentsApi.isSlotAvailable(data.appointments, payload.department, payload.date, payload.timeSlot)) {
      throw new Error('Selected time slot is already booked for this department and date.');
    }

    const nextNum = 1042 + data.appointments.length;
    const refSuffix = student.studentOrStaffId.split('-').pop() ?? student.studentOrStaffId.slice(-4);
    const appointment: Appointment = {
      id: `APT-2026-${nextNum}`,
      studentId: student.studentOrStaffId,
      studentName: student.name,
      studentRef: `STU-${refSuffix}`,
      department: payload.department,
      category: payload.category,
      type: payload.type,
      date: payload.date,
      timeSlot: payload.timeSlot,
      status: 'Confirmed',
      createdAt: new Date().toISOString(),
      assignedStaffId: 'STF-2026-104',
    };

    const notif: NotificationItem = {
      id: `notif-${Date.now()}`,
      targetRole: 'student',
      targetUserId: student.studentOrStaffId,
      title: 'Appointment Confirmed',
      message: `Your ${payload.department} (${payload.type}) appointment ${appointment.id} on ${payload.date} (${payload.timeSlot}) is confirmed.`,
      type: 'reschedule',
      read: false,
      createdAt: formatNow(),
    };

    const staffNotif: NotificationItem = {
      id: `notif-stf-apt-${Date.now()}`,
      targetRole: 'staff',
      title: 'New Appointment Scheduled',
      message: `${appointment.studentRef} booked ${payload.department} (${payload.type}) on ${payload.date} (${payload.timeSlot}).`,
      type: 'reschedule',
      read: false,
      createdAt: formatNow(),
    };

    const nextData: SharedPlatformData = {
      ...data,
      appointments: [appointment, ...data.appointments],
      notifications: [notif, staffNotif, ...data.notifications],
      auditLogs: appendAudit(
        data.auditLogs,
        student,
        'APPOINTMENT_BOOKED',
        appointment.id,
        `${payload.department} (${payload.type}) on ${payload.date} ${payload.timeSlot}`
      ),
    };
    savePlatformData(nextData);
    return { nextData, appointment };
  },

  updateAppointmentStatus(
    data: SharedPlatformData,
    actor: UserAccount | null,
    appointmentId: string,
    status: AppointmentStatus
  ): SharedPlatformData {
    const staff = assertRole(actor, ['staff', 'coordinator', 'admin']);
    if (status === 'Missed') {
      return appointmentsApi.markAppointmentMissed(data, staff, appointmentId).nextData;
    }
    const nextData: SharedPlatformData = {
      ...data,
      appointments: data.appointments.map((a) => (a.id === appointmentId ? { ...a, status } : a)),
      auditLogs: appendAudit(
        data.auditLogs,
        staff,
        'APPOINTMENT_STATUS_UPDATED',
        appointmentId,
        `Appointment status updated to ${status}.`
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },

  markAppointmentMissed(
    data: SharedPlatformData,
    actor: UserAccount | null,
    appointmentId: string
  ): { nextData: SharedPlatformData; recoveryCase: RecoveryCase } {
    const authUser = assertRole(actor, ['student', 'staff', 'coordinator', 'admin']);
    const target = data.appointments.find((a) => a.id === appointmentId);
    if (!target) throw new Error('Appointment not found.');
    if (authUser.role === 'student' && target.studentId !== authUser.studentOrStaffId) {
      throw new AuthorizationError('Students can only manage their own appointments.');
    }

    const existingCase = data.recoveryCases.find((c) => c.appointmentId === appointmentId);
    if (existingCase) {
      return { nextData: data, recoveryCase: existingCase };
    }

    const nowStr = formatNow();
    const caseNum = 305 + data.recoveryCases.length;
    const caseId = `REC-2026-${caseNum}`;

    const recoveryCase: RecoveryCase = {
      id: caseId,
      appointmentId: target.id,
      studentId: target.studentId,
      studentName: target.studentName,
      studentRef: target.studentRef,
      originatingDepartment: target.department,
      currentDepartment: target.department,
      assignedStaffId: target.assignedStaffId ?? 'STF-2026-104',
      assignedStaffName: 'Dr. Priya Nair',
      assignedCoordinatorName: 'Marcus Vance',
      status: 'Student Notified',
      nextAction: 'Awaiting student reconnection choice (Reschedule, Callback, or Alternative Support)',
      dueDate: formatDateOnly(new Date(Date.now() + 2 * 86400000)),
      isOverdue: false,
      escalated: false,
      assignedDate: formatDateOnly(),
      lastUpdated: nowStr,
      studentVisibleUpdates: [
        {
          id: `upd-${Date.now()}`,
          date: nowStr,
          message: `Hi ${target.studentName.split(' ')[0]}, we noticed you couldn't attend your scheduled ${target.department} appointment. That's okay! You can reschedule, request a callback, or explore alternative support anytime.`,
          author: 'SECOND CHANCE Recovery System',
        },
      ],
      internalStaffNotes: [
        {
          id: `note-${Date.now()}`,
          date: nowStr,
          note: `Automatic recovery case ${caseId} triggered following missed appointment ${target.id}.`,
          author: 'SECOND CHANCE Automation',
          role: 'System',
        },
      ],
      followUpTasks: [
        {
          id: `tsk-${Date.now()}`,
          title: 'Monitor student reconnection & prepare follow-up outreach',
          assignedTo: 'Dr. Priya Nair',
          dueDate: formatDateOnly(new Date(Date.now() + 2 * 86400000)),
          completed: false,
        },
      ],
      timeline: buildBaseTimeline({
        'Appointment Booked': {
          timestamp: target.createdAt.slice(0, 16).replace('T', ' '),
          detail: `${target.type} ${target.department} booked`,
        },
        'Appointment Missed': {
          timestamp: nowStr,
          detail: `Appointment ${target.id} marked as Missed`,
        },
        'Recovery Case Created': {
          timestamp: nowStr,
          detail: `Recovery case ${caseId} automatically opened`,
        },
        'Student Notified': {
          timestamp: nowStr,
          detail: `Supportive recovery options sent to ${target.studentRef}`,
        },
      }),
    };

    const studentNotif: NotificationItem = {
      id: `notif-stu-${Date.now()}`,
      targetRole: 'student',
      targetUserId: target.studentId,
      title: 'We Are Here When You Are Ready',
      message: `Hi ${target.studentName.split(' ')[0]}, we noticed you missed your ${target.department} appointment (${target.id}). Recovery Case ${caseId} is ready — reschedule or request a callback anytime.`,
      type: 'missed',
      read: false,
      createdAt: nowStr,
      relatedCaseId: caseId,
    };

    const staffNotif: NotificationItem = {
      id: `notif-stf-${Date.now() + 1}`,
      targetRole: 'staff',
      title: 'New Recovery Case Assigned',
      message: `Case ${caseId} created for ${target.studentRef} (${target.department}).`,
      type: 'recovery',
      read: false,
      createdAt: nowStr,
      relatedCaseId: caseId,
    };

    const coordNotif: NotificationItem = {
      id: `notif-crd-${Date.now() + 2}`,
      targetRole: 'coordinator',
      title: 'New Recovery Case Logged',
      message: `${caseId} (${target.studentRef}) opened in ${target.department}.`,
      type: 'recovery',
      read: false,
      createdAt: nowStr,
      relatedCaseId: caseId,
    };

    const nextData: SharedPlatformData = {
      ...data,
      appointments: data.appointments.map((a) =>
        a.id === appointmentId ? { ...a, status: 'Missed', recoveryCaseId: caseId } : a
      ),
      recoveryCases: [recoveryCase, ...data.recoveryCases],
      notifications: [studentNotif, staffNotif, coordNotif, ...data.notifications],
      auditLogs: appendAudit(
        data.auditLogs,
        authUser,
        'RECOVERY_CASE_CREATED',
        caseId,
        `Missed appointment ${appointmentId} triggered recovery case ${caseId}.`
      ),
    };
    savePlatformData(nextData);
    return { nextData, recoveryCase };
  },
};

function updateTimelineStage(
  timeline: RecoveryCase['timeline'],
  stage: TimelineStageName,
  detail: string,
  timestamp = formatNow()
): RecoveryCase['timeline'] {
  return timeline.map((step) =>
    step.stage === stage ? { ...step, completed: true, timestamp, detail } : step
  );
}

export const recoveryCasesApi = {
  rescheduleFromRecovery(
    data: SharedPlatformData,
    actor: UserAccount | null,
    payload: {
      caseId: string;
      newDate: string;
      newTimeSlot: string;
      newType: AppointmentType;
    }
  ): { nextData: SharedPlatformData; newAppointment: Appointment } {
    const authUser = assertRole(actor, ['student', 'staff', 'coordinator']);
    const recCase = data.recoveryCases.find((c) => c.id === payload.caseId);
    if (!recCase) throw new Error('Recovery case not found.');
    if (authUser.role === 'student' && recCase.studentId !== authUser.studentOrStaffId) {
      throw new AuthorizationError('Students can only reschedule their own recovery cases.');
    }

    if (
      !appointmentsApi.isSlotAvailable(
        data.appointments,
        recCase.currentDepartment,
        payload.newDate,
        payload.newTimeSlot
      )
    ) {
      throw new Error('That slot is already taken. Please select another available time slot.');
    }

    const nowStr = formatNow();
    const nextNum = 1042 + data.appointments.length;
    const newApt: Appointment = {
      id: `APT-2026-${nextNum}`,
      studentId: recCase.studentId,
      studentName: recCase.studentName,
      studentRef: recCase.studentRef,
      department: recCase.currentDepartment,
      category: 'Academic Stress',
      type: payload.newType,
      date: payload.newDate,
      timeSlot: payload.newTimeSlot,
      status: 'Confirmed',
      createdAt: new Date().toISOString(),
      recoveryCaseId: recCase.id,
      assignedStaffId: recCase.assignedStaffId,
    };

    const updatedCases = data.recoveryCases.map((c) => {
      if (c.id !== recCase.id) return c;
      let tl = updateTimelineStage(
        c.timeline,
        'Student Response',
        `Student rescheduled to ${payload.newDate} (${payload.newTimeSlot})`,
        nowStr
      );
      tl = updateTimelineStage(
        tl,
        'Follow-up Assigned',
        `Advisor follow-up scheduled for ${newApt.id}`,
        nowStr
      );
      return {
        ...c,
        status: 'Rescheduled' as const,
        reconnectionChoice: 'Reschedule Appointment' as const,
        rescheduledAppointmentId: newApt.id,
        nextAction: `Confirm support readiness for rescheduled session ${newApt.id}`,
        lastUpdated: nowStr,
        studentVisibleUpdates: [
          ...c.studentVisibleUpdates,
          {
            id: `upd-${Date.now()}`,
            date: nowStr,
            message: `Your appointment has been rescheduled to ${payload.newDate} at ${payload.newTimeSlot} (${payload.newType}). Confirmation ID: ${newApt.id}.`,
            author: 'SECOND CHANCE Recovery System',
          },
        ],
        timeline: tl,
      };
    });

    const notif: NotificationItem = {
      id: `notif-resch-${Date.now()}`,
      targetRole: 'student',
      targetUserId: recCase.studentId,
      title: 'Rescheduling Confirmed',
      message: `Your ${recCase.currentDepartment} session is confirmed for ${payload.newDate} at ${payload.newTimeSlot} (${newApt.id}).`,
      type: 'reschedule',
      read: false,
      createdAt: nowStr,
      relatedCaseId: recCase.id,
    };

    const staffNotif: NotificationItem = {
      id: `notif-resch-stf-${Date.now() + 1}`,
      targetRole: 'staff',
      title: 'Student Reconnected via Reschedule',
      message: `Case ${recCase.id} (${recCase.studentRef}) rescheduled to ${payload.newDate} (${payload.newTimeSlot}).`,
      type: 'reschedule',
      read: false,
      createdAt: nowStr,
      relatedCaseId: recCase.id,
    };

    const nextData: SharedPlatformData = {
      ...data,
      appointments: [
        newApt,
        ...data.appointments.map((a) =>
          a.id === recCase.appointmentId ? { ...a, status: 'Rescheduled' as const } : a
        ),
      ],
      recoveryCases: updatedCases,
      notifications: [notif, staffNotif, ...data.notifications],
      auditLogs: appendAudit(
        data.auditLogs,
        authUser,
        'CASE_RESCHEDULED',
        recCase.id,
        `Rescheduled to ${newApt.id} (${payload.newDate} ${payload.newTimeSlot}).`
      ),
    };
    savePlatformData(nextData);
    return { nextData, newAppointment: newApt };
  },

  requestCallback(
    data: SharedPlatformData,
    actor: UserAccount | null,
    payload: {
      caseId: string;
      preferredTime: string;
      contactMethod: string;
      note?: string;
    }
  ): SharedPlatformData {
    const authUser = assertRole(actor, ['student']);
    const recCase = data.recoveryCases.find((c) => c.id === payload.caseId);
    if (!recCase) throw new Error('Recovery case not found.');
    if (recCase.studentId !== authUser.studentOrStaffId) {
      throw new AuthorizationError('Students can only request callbacks for their own cases.');
    }

    const nowStr = formatNow();
    const updatedCases = data.recoveryCases.map((c) => {
      if (c.id !== payload.caseId) return c;
      let tl = updateTimelineStage(
        c.timeline,
        'Student Response',
        `Callback requested (${payload.preferredTime} via ${payload.contactMethod})`,
        nowStr
      );
      tl = updateTimelineStage(tl, 'Follow-up Assigned', `Callback queued for ${c.assignedStaffName}`, nowStr);
      return {
        ...c,
        status: 'Callback Requested' as const,
        reconnectionChoice: 'Request Callback' as const,
        callbackPreference: {
          preferredTime: payload.preferredTime,
          contactMethod: payload.contactMethod,
          note: payload.note,
        },
        nextAction: `Complete ${payload.contactMethod} callback (${payload.preferredTime})`,
        lastUpdated: nowStr,
        studentVisibleUpdates: [
          ...c.studentVisibleUpdates,
          {
            id: `upd-${Date.now()}`,
            date: nowStr,
            message: `We have received your callback request for ${payload.preferredTime} via ${payload.contactMethod}.`,
            author: 'SECOND CHANCE Recovery System',
          },
        ],
        timeline: tl,
      };
    });

    const notif: NotificationItem = {
      id: `notif-cb-${Date.now()}`,
      targetRole: 'student',
      targetUserId: recCase.studentId,
      title: 'Callback Request Received',
      message: `An advisor will reach out via ${payload.contactMethod} during ${payload.preferredTime}.`,
      type: 'callback',
      read: false,
      createdAt: nowStr,
      relatedCaseId: payload.caseId,
    };

    const staffNotif: NotificationItem = {
      id: `notif-cb-stf-${Date.now() + 1}`,
      targetRole: 'staff',
      title: 'New Callback Request',
      message: `Case ${payload.caseId} (${recCase.studentRef}) requested a callback (${payload.preferredTime}).`,
      type: 'callback',
      read: false,
      createdAt: nowStr,
      relatedCaseId: payload.caseId,
    };

    const nextData: SharedPlatformData = {
      ...data,
      recoveryCases: updatedCases,
      notifications: [notif, staffNotif, ...data.notifications],
      auditLogs: appendAudit(
        data.auditLogs,
        authUser,
        'CALLBACK_REQUESTED',
        payload.caseId,
        `Requested ${payload.contactMethod} (${payload.preferredTime}).`
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },

  chooseAlternativeSupport(
    data: SharedPlatformData,
    actor: UserAccount | null,
    payload: {
      caseId: string;
      optionLabel: string;
      targetDepartment?: Department;
    }
  ): SharedPlatformData {
    const authUser = assertRole(actor, ['student']);
    const recCase = data.recoveryCases.find((c) => c.id === payload.caseId);
    if (!recCase) throw new Error('Recovery case not found.');
    if (recCase.studentId !== authUser.studentOrStaffId) {
      throw new AuthorizationError('Students can only update their own recovery cases.');
    }

    const nowStr = formatNow();
    const updatedCases = data.recoveryCases.map((c) => {
      if (c.id !== payload.caseId) return c;
      let tl = updateTimelineStage(
        c.timeline,
        'Student Response',
        `Selected alternative support: ${payload.optionLabel}`,
        nowStr
      );
      tl = updateTimelineStage(tl, 'Follow-up Assigned', `Coordinator reviewing ${payload.optionLabel}`, nowStr);
      return {
        ...c,
        status: 'Alternative Support Selected' as const,
        reconnectionChoice: 'Alternative Support' as const,
        alternativeSupportChoice: payload.optionLabel,
        nextAction: `Coordinate ${payload.optionLabel}`,
        lastUpdated: nowStr,
        studentVisibleUpdates: [
          ...c.studentVisibleUpdates,
          {
            id: `upd-${Date.now()}`,
            date: nowStr,
            message: `Thank you for letting us know your preference: "${payload.optionLabel}". Our team is setting this up for you.`,
            author: 'SECOND CHANCE Recovery System',
          },
        ],
        timeline: tl,
      };
    });

    const notif: NotificationItem = {
      id: `notif-alt-${Date.now()}`,
      targetRole: 'student',
      targetUserId: recCase.studentId,
      title: 'Alternative Support Option Saved',
      message: `We are arranging "${payload.optionLabel}" for your case ${payload.caseId}.`,
      type: 'recovery',
      read: false,
      createdAt: nowStr,
      relatedCaseId: payload.caseId,
    };

    const nextData: SharedPlatformData = {
      ...data,
      recoveryCases: updatedCases,
      notifications: [notif, ...data.notifications],
      auditLogs: appendAudit(
        data.auditLogs,
        authUser,
        'ALTERNATIVE_SUPPORT_SELECTED',
        payload.caseId,
        payload.optionLabel
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },

  addInternalNote(
    data: SharedPlatformData,
    caseId: string,
    note: string,
    actor: UserAccount | null
  ): SharedPlatformData {
    const staffOrCoord = assertRole(actor, ['staff', 'coordinator']);
    const nowStr = formatNow();
    const nextData: SharedPlatformData = {
      ...data,
      recoveryCases: data.recoveryCases.map((c) =>
        c.id === caseId
          ? {
              ...c,
              lastUpdated: nowStr,
              internalStaffNotes: [
                ...c.internalStaffNotes,
                {
                  id: `note-${Date.now()}`,
                  date: nowStr,
                  note,
                  author: staffOrCoord.name,
                  role: staffOrCoord.title,
                },
              ],
            }
          : c
      ),
      auditLogs: appendAudit(
        data.auditLogs,
        staffOrCoord,
        'INTERNAL_NOTE_ADDED',
        caseId,
        'Added private staff coordination note.'
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },

  addStudentUpdate(
    data: SharedPlatformData,
    caseId: string,
    message: string,
    actor: UserAccount | null
  ): SharedPlatformData {
    const staffOrCoord = assertRole(actor, ['staff', 'coordinator']);
    const recCase = data.recoveryCases.find((c) => c.id === caseId);
    const nowStr = formatNow();
    const notif: NotificationItem = {
      id: `notif-upd-${Date.now()}`,
      targetRole: 'student',
      targetUserId: recCase?.studentId,
      title: 'Update on Your Recovery Case',
      message: `${staffOrCoord.name} posted an update on ${caseId}: "${message}"`,
      type: 'followup',
      read: false,
      createdAt: nowStr,
      relatedCaseId: caseId,
    };
    const nextData: SharedPlatformData = {
      ...data,
      recoveryCases: data.recoveryCases.map((c) =>
        c.id === caseId
          ? {
              ...c,
              lastUpdated: nowStr,
              studentVisibleUpdates: [
                ...c.studentVisibleUpdates,
                { id: `upd-${Date.now()}`, date: nowStr, message, author: staffOrCoord.name },
              ],
            }
          : c
      ),
      notifications: [notif, ...data.notifications],
    };
    savePlatformData(nextData);
    return nextData;
  },

  completeFollowUpTask(
    data: SharedPlatformData,
    caseId: string,
    taskId: string,
    actor: UserAccount | null,
    markDelivered = false
  ): SharedPlatformData {
    const staffOrCoord = assertRole(actor, ['staff', 'coordinator']);
    const recCase = data.recoveryCases.find((c) => c.id === caseId);
    const nowStr = formatNow();
    const updatedCases = data.recoveryCases.map((c) => {
      if (c.id !== caseId) return c;
      const tasks = c.followUpTasks.map((t) =>
        t.id === taskId ? { ...t, completed: true, completedAt: nowStr } : t
      );
      let tl = updateTimelineStage(
        c.timeline,
        'Follow-up Assigned',
        `Follow-up task completed by ${staffOrCoord.name}`,
        nowStr
      );
      if (markDelivered) {
        tl = updateTimelineStage(
          tl,
          'Support Delivered',
          `Support session/follow-up delivered by ${staffOrCoord.name}`,
          nowStr
        );
      }
      return {
        ...c,
        status: markDelivered ? ('Follow-up Completed' as const) : ('In Progress' as const),
        followUpTasks: tasks,
        nextAction: markDelivered
          ? 'Ready for coordinator review or case outcome recording'
          : 'Continue scheduled follow-up',
        lastUpdated: nowStr,
        studentVisibleUpdates: [
          ...c.studentVisibleUpdates,
          {
            id: `upd-${Date.now()}`,
            date: nowStr,
            message: markDelivered
              ? `Your support follow-up has been completed by ${staffOrCoord.name}.`
              : `Advisor ${staffOrCoord.name} completed a follow-up step for your case.`,
            author: staffOrCoord.name,
          },
        ],
        timeline: tl,
      };
    });

    const notif: NotificationItem = {
      id: `notif-fu-${Date.now()}`,
      targetRole: 'student',
      targetUserId: recCase?.studentId,
      title: 'Follow-up Update',
      message: `${staffOrCoord.name} completed a follow-up action for case ${caseId}.`,
      type: 'followup',
      read: false,
      createdAt: nowStr,
      relatedCaseId: caseId,
    };

    const nextData: SharedPlatformData = {
      ...data,
      recoveryCases: updatedCases,
      notifications: [notif, ...data.notifications],
      auditLogs: appendAudit(
        data.auditLogs,
        staffOrCoord,
        markDelivered ? 'SUPPORT_DELIVERED' : 'FOLLOWUP_COMPLETED',
        caseId,
        `Task ${taskId} completed.`
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },

  updateCaseStatus(
    data: SharedPlatformData,
    actor: UserAccount | null,
    caseId: string,
    status: RecoveryCase['status'],
    nextAction?: string
  ): SharedPlatformData {
    const staffOrCoord = assertRole(actor, ['staff', 'coordinator']);
    const nowStr = formatNow();
    const nextData: SharedPlatformData = {
      ...data,
      recoveryCases: data.recoveryCases.map((c) =>
        c.id === caseId
          ? {
              ...c,
              status,
              nextAction: nextAction ?? c.nextAction,
              lastUpdated: nowStr,
            }
          : c
      ),
      auditLogs: appendAudit(
        data.auditLogs,
        staffOrCoord,
        'CASE_STATUS_UPDATED',
        caseId,
        `Status changed to ${status}.`
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },

  assignStaffToCase(
    data: SharedPlatformData,
    actor: UserAccount | null,
    caseId: string,
    staffId: string,
    staffName: string
  ): SharedPlatformData {
    const coord = assertRole(actor, ['coordinator', 'admin']);
    const nowStr = formatNow();
    const staffNotif: NotificationItem = {
      id: `notif-assign-${Date.now()}`,
      targetRole: 'staff',
      title: 'Case Assigned to You',
      message: `Coordinator ${coord.name} assigned case ${caseId} to ${staffName}.`,
      type: 'recovery',
      read: false,
      createdAt: nowStr,
      relatedCaseId: caseId,
    };
    const nextData: SharedPlatformData = {
      ...data,
      recoveryCases: data.recoveryCases.map((c) =>
        c.id === caseId
          ? {
              ...c,
              assignedStaffId: staffId,
              assignedStaffName: staffName,
              lastUpdated: nowStr,
            }
          : c
      ),
      notifications: [staffNotif, ...data.notifications],
      auditLogs: appendAudit(
        data.auditLogs,
        coord,
        'CASE_STAFF_ASSIGNED',
        caseId,
        `Assigned case to ${staffName} (${staffId}).`
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },

  assignCoordinatorTask(
    data: SharedPlatformData,
    actor: UserAccount | null,
    caseId: string,
    title: string,
    assignedTo: string,
    dueDate: string
  ): SharedPlatformData {
    const coord = assertRole(actor, ['coordinator']);
    const nowStr = formatNow();
    const nextData: SharedPlatformData = {
      ...data,
      recoveryCases: data.recoveryCases.map((c) => {
        if (c.id !== caseId) return c;
        const tl = updateTimelineStage(c.timeline, 'Follow-up Assigned', `Task assigned to ${assignedTo}`, nowStr);
        return {
          ...c,
          dueDate,
          nextAction: title,
          lastUpdated: nowStr,
          followUpTasks: [
            ...c.followUpTasks,
            {
              id: `tsk-${Date.now()}`,
              title,
              assignedTo,
              dueDate,
              completed: false,
            },
          ],
          timeline: tl,
        };
      }),
      auditLogs: appendAudit(
        data.auditLogs,
        coord,
        'TASK_ASSIGNED',
        caseId,
        `Assigned "${title}" to ${assignedTo} (due ${dueDate}).`
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },

  removeFollowUpTask(
    data: SharedPlatformData,
    actor: UserAccount | null,
    caseId: string,
    taskId: string
  ): SharedPlatformData {
    const authUser = assertRole(actor, ['coordinator', 'staff']);
    const nowStr = formatNow();
    const nextData: SharedPlatformData = {
      ...data,
      recoveryCases: data.recoveryCases.map((c) =>
        c.id === caseId
          ? {
              ...c,
              lastUpdated: nowStr,
              followUpTasks: c.followUpTasks.filter((t) => t.id !== taskId),
            }
          : c
      ),
      auditLogs: appendAudit(
        data.auditLogs,
        authUser,
        'TASK_REMOVED',
        caseId,
        `Removed follow-up task ${taskId}.`
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },

  escalateCase(
    data: SharedPlatformData,
    caseId: string,
    actor: UserAccount | null
  ): SharedPlatformData {
    const coord = assertRole(actor, ['coordinator', 'admin']);
    const nowStr = formatNow();
    const notif: NotificationItem = {
      id: `notif-esc-${Date.now()}`,
      targetRole: 'staff',
      title: 'Overdue Task Escalated',
      message: `Coordinator ${coord.name} escalated overdue case ${caseId} for priority university follow-up.`,
      type: 'followup',
      read: false,
      createdAt: nowStr,
      relatedCaseId: caseId,
    };
    const nextData: SharedPlatformData = {
      ...data,
      recoveryCases: data.recoveryCases.map((c) =>
        c.id === caseId
          ? {
              ...c,
              escalated: true,
              lastUpdated: nowStr,
              internalStaffNotes: [
                ...c.internalStaffNotes,
                {
                  id: `note-esc-${Date.now()}`,
                  date: nowStr,
                  note: `Escalated by ${coord.name} per university SLA policy.`,
                  author: coord.name,
                  role: 'Coordinator',
                },
              ],
            }
          : c
      ),
      notifications: [notif, ...data.notifications],
      auditLogs: appendAudit(
        data.auditLogs,
        coord,
        'CASE_ESCALATED',
        caseId,
        `Escalated by ${coord.name}.`
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },

  recordSupportOutcome(
    data: SharedPlatformData,
    caseId: string,
    summary: string,
    actor: UserAccount | null
  ): SharedPlatformData {
    const coordOrStaff = assertRole(actor, ['coordinator', 'staff']);
    const recCase = data.recoveryCases.find((c) => c.id === caseId);
    const nowStr = formatNow();
    const updatedCases = data.recoveryCases.map((c) => {
      if (c.id !== caseId) return c;
      let tl = updateTimelineStage(
        c.timeline,
        'Support Delivered',
        `Support delivery verified by ${coordOrStaff.name}`,
        nowStr
      );
      tl = updateTimelineStage(tl, 'Case Outcome Recorded', summary, nowStr);
      return {
        ...c,
        status: 'Support Confirmed' as const,
        isOverdue: false,
        nextAction: 'Completed — Support Confirmed',
        lastUpdated: nowStr,
        outcomeRecorded: {
          summary,
          confirmedAt: nowStr,
          recordedBy: coordOrStaff.name,
        },
        studentVisibleUpdates: [
          ...c.studentVisibleUpdates,
          {
            id: `upd-out-${Date.now()}`,
            date: nowStr,
            message: `Your support recovery case is now marked Support Confirmed: ${summary}`,
            author: coordOrStaff.name,
          },
        ],
        timeline: tl,
      };
    });

    const notif: NotificationItem = {
      id: `notif-out-${Date.now()}`,
      targetRole: 'student',
      targetUserId: recCase?.studentId,
      title: 'Support Confirmed',
      message: `Your recovery case ${caseId} has been marked as Support Confirmed.`,
      type: 'followup',
      read: false,
      createdAt: nowStr,
      relatedCaseId: caseId,
    };

    const nextData: SharedPlatformData = {
      ...data,
      recoveryCases: updatedCases,
      notifications: [notif, ...data.notifications],
      auditLogs: appendAudit(
        data.auditLogs,
        coordOrStaff,
        'OUTCOME_CONFIRMED',
        caseId,
        summary
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },
};

export const referralsApi = {
  createReferral(
    data: SharedPlatformData,
    payload: {
      caseId: string;
      receivingDepartment: Department;
      assignedTeam: string;
      reason: string;
      actor: UserAccount | null;
    }
  ): { nextData: SharedPlatformData; referral: DepartmentReferral } {
    const actor = assertRole(payload.actor, ['staff', 'coordinator']);
    const recCase = data.recoveryCases.find((c) => c.id === payload.caseId);
    if (!recCase) throw new Error('Recovery case not found.');

    const nowStr = formatNow();
    const refNum = 109 + data.referrals.length;
    const referral: DepartmentReferral = {
      id: `REF-2026-${refNum}`,
      caseId: recCase.id,
      studentRef: recCase.studentRef,
      sendingDepartment: recCase.currentDepartment,
      receivingDepartment: payload.receivingDepartment,
      referralDate: formatDateOnly(),
      assignedTeam: payload.assignedTeam,
      reason: payload.reason,
      acknowledgmentStatus: 'Pending',
      referralStatus: 'Awaiting Acknowledgment',
      lastUpdated: nowStr,
    };

    const updatedCases = data.recoveryCases.map((c) => {
      if (c.id !== recCase.id) return c;
      const tl = updateTimelineStage(
        c.timeline,
        'Department Referral',
        `Referred from ${c.currentDepartment} to ${payload.receivingDepartment} (${referral.id})`,
        nowStr
      );
      return {
        ...c,
        status: 'Referred' as const,
        currentDepartment: payload.receivingDepartment,
        nextAction: `Awaiting ${payload.receivingDepartment} acknowledgment`,
        lastUpdated: nowStr,
        studentVisibleUpdates: [
          ...c.studentVisibleUpdates,
          {
            id: `upd-ref-${Date.now()}`,
            date: nowStr,
            message: `To ensure joined-up support, your case has been coordinated with ${payload.receivingDepartment}.`,
            author: actor.name,
          },
        ],
        timeline: tl,
      };
    });

    const notif: NotificationItem = {
      id: `notif-ref-${Date.now()}`,
      targetRole: 'coordinator',
      title: 'Department Referral Created',
      message: `${referral.id} created for ${recCase.id} -> ${payload.receivingDepartment}.`,
      type: 'referral',
      read: false,
      createdAt: nowStr,
      relatedCaseId: recCase.id,
    };

    const nextData: SharedPlatformData = {
      ...data,
      referrals: [referral, ...data.referrals],
      recoveryCases: updatedCases,
      notifications: [notif, ...data.notifications],
      auditLogs: appendAudit(
        data.auditLogs,
        actor,
        'REFERRAL_CREATED',
        referral.id,
        `${recCase.id} referred to ${payload.receivingDepartment}.`
      ),
    };
    savePlatformData(nextData);
    return { nextData, referral };
  },

  updateReferralStatus(
    data: SharedPlatformData,
    referralId: string,
    newStatus: ReferralStatus,
    actor: UserAccount | null
  ): SharedPlatformData {
    const authUser = assertRole(actor, ['staff', 'coordinator']);
    const ref = data.referrals.find((r) => r.id === referralId);
    if (!ref) throw new Error('Referral not found.');

    const recCase = data.recoveryCases.find((c) => c.id === ref.caseId);
    const nowStr = formatNow();
    const isAck = newStatus === 'Accepted' || newStatus === 'In Progress' || newStatus === 'Completed';

    const updatedReferrals = data.referrals.map((r) =>
      r.id === referralId
        ? {
            ...r,
            acknowledgmentStatus: isAck ? ('Acknowledged' as const) : r.acknowledgmentStatus,
            referralStatus: newStatus,
            lastUpdated: nowStr,
          }
        : r
    );

    const updatedCases = data.recoveryCases.map((c) => {
      if (c.id !== ref.caseId) return c;
      let tl = c.timeline;
      if (isAck) {
        tl = updateTimelineStage(
          tl,
          'Referral Acknowledged',
          `${ref.receivingDepartment} acknowledged referral ${ref.id} (${newStatus})`,
          nowStr
        );
      }
      if (newStatus === 'Completed') {
        tl = updateTimelineStage(
          tl,
          'Support Delivered',
          `Coordinated support delivered by ${ref.receivingDepartment}`,
          nowStr
        );
      }
      return {
        ...c,
        status: newStatus === 'Completed' ? ('Follow-up Completed' as const) : ('In Progress' as const),
        nextAction:
          newStatus === 'Completed'
            ? 'Ready to record final case outcome'
            : `${ref.receivingDepartment} handling (${newStatus})`,
        lastUpdated: nowStr,
        internalStaffNotes: [
          ...c.internalStaffNotes,
          {
            id: `note-ref-${Date.now()}`,
            date: nowStr,
            note: `Referral ${ref.id} updated to "${newStatus}" by ${authUser.name}.`,
            author: authUser.name,
            role: authUser.title,
          },
        ],
        timeline: tl,
      };
    });

    const notif: NotificationItem = {
      id: `notif-refack-${Date.now()}`,
      targetRole: 'student',
      targetUserId: recCase?.studentId,
      title: 'Department Support Update',
      message: `${ref.receivingDepartment} has ${newStatus.toLowerCase()} your coordinated support referral (${ref.caseId}).`,
      type: 'referral',
      read: false,
      createdAt: nowStr,
      relatedCaseId: ref.caseId,
    };

    const nextData: SharedPlatformData = {
      ...data,
      referrals: updatedReferrals,
      recoveryCases: updatedCases,
      notifications: [notif, ...data.notifications],
      auditLogs: appendAudit(
        data.auditLogs,
        authUser,
        'REFERRAL_STATUS_UPDATED',
        referralId,
        `Updated to "${newStatus}".`
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },
};

export const adminApi = {
  createUser(
    data: SharedPlatformData,
    actor: UserAccount | null,
    payload: {
      name: string;
      email: string;
      role: UserRole;
      department?: Department;
      title: string;
    }
  ): SharedPlatformData {
    const admin = assertRole(actor, ['admin']);
    const initials = payload.name
      .split(' ')
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    const prefix =
      payload.role === 'student'
        ? 'STU'
        : payload.role === 'staff'
          ? 'STF'
          : payload.role === 'coordinator'
            ? 'CRD'
            : 'ADM';
    const newUser: UserAccount = {
      id: `usr-${Date.now()}`,
      name: payload.name,
      initials,
      email: payload.email,
      studentOrStaffId: `${prefix}-2026-${600 + data.users.length}`,
      role: payload.role,
      department: payload.department,
      title: payload.title,
      active: true,
    };
    const nextData: SharedPlatformData = {
      ...data,
      users: [newUser, ...data.users],
      auditLogs: appendAudit(
        data.auditLogs,
        admin,
        'USER_CREATED',
        newUser.studentOrStaffId,
        `Created ${newUser.role} account for ${newUser.name}.`
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },

  toggleUserActive(
    data: SharedPlatformData,
    actor: UserAccount | null,
    userId: string
  ): SharedPlatformData {
    const admin = assertRole(actor, ['admin']);
    const target = data.users.find((u) => u.id === userId);
    const nextActive = target?.active === false;
    const nextData: SharedPlatformData = {
      ...data,
      users: data.users.map((u) => (u.id === userId ? { ...u, active: nextActive } : u)),
      auditLogs: appendAudit(
        data.auditLogs,
        admin,
        nextActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
        target?.studentOrStaffId ?? userId,
        `${target?.name ?? userId} marked ${nextActive ? 'Active' : 'Inactive'}.`
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },

  updateDepartmentConfig(
    data: SharedPlatformData,
    actor: UserAccount | null,
    deptId: string,
    updates: Partial<Pick<DepartmentConfig, 'leadName' | 'slaHours' | 'active'>>
  ): SharedPlatformData {
    const admin = assertRole(actor, ['admin']);
    const target = data.departments.find((d) => d.id === deptId);
    const nextData: SharedPlatformData = {
      ...data,
      departments: data.departments.map((d) => (d.id === deptId ? { ...d, ...updates } : d)),
      auditLogs: appendAudit(
        data.auditLogs,
        admin,
        'DEPARTMENT_UPDATED',
        target?.name ?? deptId,
        `Updated department configuration (${JSON.stringify(updates)}).`
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },

  togglePermission(
    data: SharedPlatformData,
    actor: UserAccount | null,
    permissionId: string,
    role: UserRole
  ): SharedPlatformData {
    const admin = assertRole(actor, ['admin']);
    const perm = data.permissions.find((p) => p.id === permissionId);
    const nextVal = perm ? !perm[role] : true;
    const nextData: SharedPlatformData = {
      ...data,
      permissions: data.permissions.map((p) =>
        p.id === permissionId ? { ...p, [role]: nextVal } : p
      ),
      auditLogs: appendAudit(
        data.auditLogs,
        admin,
        'PERMISSION_CHANGED',
        perm?.capability ?? permissionId,
        `Set ${role} permission to ${nextVal}.`
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },

  updateSystemSettings(
    data: SharedPlatformData,
    actor: UserAccount | null,
    updates: Partial<SystemSettings>
  ): SharedPlatformData {
    const admin = assertRole(actor, ['admin']);
    const nextData: SharedPlatformData = {
      ...data,
      settings: { ...data.settings, ...updates },
      auditLogs: appendAudit(
        data.auditLogs,
        admin,
        'SYSTEM_SETTINGS_UPDATED',
        'Platform Settings',
        `Updated system governance configuration.`
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },
};

export const notificationsApi = {
  markRead(data: SharedPlatformData, notificationId: string): SharedPlatformData {
    const nextData = {
      ...data,
      notifications: data.notifications.map((n) => (n.id === notificationId ? { ...n, read: true } : n)),
    };
    savePlatformData(nextData);
    return nextData;
  },
  markAllRead(data: SharedPlatformData, role?: UserRole): SharedPlatformData {
    const nextData = {
      ...data,
      notifications: data.notifications.map((n) =>
        !role || n.targetRole === role || n.targetRole === 'all' ? { ...n, read: true } : n
      ),
    };
    savePlatformData(nextData);
    return nextData;
  },
};
