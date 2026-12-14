import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  Appointment,
  AppointmentStatus,
  AppointmentType,
  Department,
  DepartmentConfig,
  DepartmentReferral,
  RecoveryCase,
  ReferralStatus,
  SharedPlatformData,
  SupportCategory,
  SystemSettings,
  UserAccount,
  UserRole,
} from '../types';
import {
  adminApi,
  ApiError,
  appointmentsApi,
  authApi,
  AuthorizationError,
  loadPlatformData,
  notificationsApi,
  recoveryCasesApi,
  referralsApi,
} from '../services/api';

const EMPTY_PLATFORM_DATA: SharedPlatformData = {
  appointments: [],
  recoveryCases: [],
  referrals: [],
  notifications: [],
  users: [],
  departments: [],
  permissions: [],
  settings: {
    autoCreateRecoveryOnMissed: false,
    noSilentClosurePolicy: false,
    noForcedReasonPolicy: false,
    defaultFollowUpSlaHours: 0,
    escalationThresholdHours: 0,
    studentNotificationsEnabled: false,
  },
  auditLogs: [],
};

type MutationResult = Promise<boolean | undefined>;

interface PlatformContextValue {
  data: SharedPlatformData;
  isLoading: boolean;
  apiError: string | null;
  dismissApiError: () => void;
  isSlotAvailable: (department: Department, date: string, timeSlot: string) => boolean;
  currentUser: UserAccount | null;
  login: (email: string, password: string) => Promise<UserAccount>;
  updateProfile: (updates: Partial<Pick<UserAccount, 'phone' | 'preferredContact' | 'title'>>) => MutationResult;
  logout: () => void;
  bookAppointment: (payload: {
    department: Department;
    category: SupportCategory;
    type: AppointmentType;
    date: string;
    timeSlot: string;
  }) => Promise<Appointment | undefined>;
  updateAppointmentStatus: (appointmentId: string, status: AppointmentStatus) => MutationResult;
  simulateMissedAppointment: (appointmentId: string) => Promise<RecoveryCase | undefined>;
  rescheduleCase: (payload: {
    caseId: string;
    newDate: string;
    newTimeSlot: string;
    newType: AppointmentType;
  }) => Promise<Appointment | undefined>;
  requestCallback: (payload: {
    caseId: string;
    preferredTime: string;
    contactMethod: string;
    note?: string;
  }) => MutationResult;
  chooseAlternativeSupport: (payload: {
    caseId: string;
    optionLabel: string;
    targetDepartment?: Department;
  }) => MutationResult;
  addInternalNote: (caseId: string, note: string) => MutationResult;
  addStudentUpdate: (caseId: string, message: string) => MutationResult;
  completeFollowUpTask: (caseId: string, taskId: string, markDelivered?: boolean) => MutationResult;
  updateCaseStatus: (caseId: string, status: RecoveryCase['status'], nextAction?: string) => MutationResult;
  assignStaffToCase: (caseId: string, staffId: string, staffName: string) => MutationResult;
  assignCoordinatorTask: (
    caseId: string,
    title: string,
    assignedTo: string,
    dueDate: string,
    departmentId?: string,
    dependsOnTaskId?: string
  ) => MutationResult;
  removeFollowUpTask: (caseId: string, taskId: string) => MutationResult;
  escalateCase: (caseId: string) => MutationResult;
  recordSupportOutcome: (caseId: string, summary: string) => MutationResult;
  createReferral: (payload: {
    caseId: string;
    receivingDepartment: Department;
    assignedTeam: string;
    reason: string;
  }) => Promise<DepartmentReferral | undefined>;
  updateReferralStatus: (referralId: string, status: ReferralStatus) => MutationResult;
  createUser: (payload: {
    name: string;
    email: string;
    role: UserRole;
    department?: Department;
    title: string;
  }) => MutationResult;
  toggleUserActive: (userId: string) => MutationResult;
  updateDepartmentConfig: (
    deptId: string,
    updates: Partial<Pick<DepartmentConfig, 'leadName' | 'slaHours' | 'active'>>
  ) => MutationResult;
  togglePermission: (permissionId: string, role: UserRole) => MutationResult;
  updateSystemSettings: (updates: Partial<SystemSettings>) => MutationResult;
  markNotificationRead: (id: string) => MutationResult;
  markAllNotificationsRead: (role?: UserRole) => MutationResult;
}

const PlatformContext = createContext<PlatformContextValue | undefined>(undefined);

function messageForError(error: unknown): string {
  return error instanceof Error ? error.message : 'The API request could not be completed.';
}

function isAuthenticationFailure(error: unknown): boolean {
  return (
    error instanceof AuthorizationError ||
    (error instanceof ApiError && error.status === 401)
  );
}

export const PlatformProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<SharedPlatformData>(EMPTY_PLATFORM_DATA);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const refreshData = useCallback(async (user: UserAccount) => {
    const freshData = await loadPlatformData(user);
    setData(freshData);
  }, []);

  useEffect(() => {
    let active = true;
    const initialize = async () => {
      try {
        const user = await authApi.getCurrentUser();
        if (!active || !user) return;
        setCurrentUser(user);
        await refreshData(user);
      } catch (error) {
        if (active) setApiError(messageForError(error));
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void initialize();
    return () => {
      active = false;
    };
  }, [refreshData]);

  const perform = useCallback(
    async <T,>(
      operation: () => Promise<T>,
      updatedUser?: (result: T) => UserAccount
    ): Promise<T | undefined> => {
      if (!currentUser) {
        setApiError('Please sign in before performing this action.');
        return undefined;
      }
      setApiError(null);
      try {
        const result = await operation();
        const user = updatedUser ? updatedUser(result) : currentUser;
        if (updatedUser) setCurrentUser(user);
        await refreshData(user);
        return result;
      } catch (error) {
        if (isAuthenticationFailure(error)) {
          setCurrentUser(null);
          setData(EMPTY_PLATFORM_DATA);
          setApiError(messageForError(error));
        } else {
          let message = messageForError(error);
          try {
            await refreshData(currentUser);
          } catch (refreshError) {
            message = `${message} Data reload failed: ${messageForError(refreshError)}`;
          }
          setApiError(message);
        }
        return undefined;
      }
    },
    [currentUser, refreshData]
  );

  const performMutation = (operation: () => Promise<unknown>): MutationResult =>
    perform(async () => {
      await operation();
      return true;
    });

  const login = async (email: string, password: string): Promise<UserAccount> => {
    setApiError(null);
    setIsLoading(true);
    try {
      const user = await authApi.login(email, password);
      setCurrentUser(user);
      try {
        await refreshData(user);
      } catch (error) {
        setApiError(messageForError(error));
      }
      return user;
    } finally {
      setIsLoading(false);
    }
  };

  const updateProfile = async (
    updates: Partial<Pick<UserAccount, 'phone' | 'preferredContact' | 'title'>>
  ): MutationResult => {
    const updated = await perform(
      () => authApi.updateCurrentUserProfile(updates),
      (user) => user
    );
    return updated ? true : undefined;
  };

  const logout = (): void => {
    setApiError(null);
    setIsLoading(true);
    void authApi
      .logout()
      .catch((error: unknown) => setApiError(messageForError(error)))
      .finally(() => {
        setCurrentUser(null);
        setData(EMPTY_PLATFORM_DATA);
        setIsLoading(false);
      });
  };

  const bookAppointment: PlatformContextValue['bookAppointment'] = (payload) =>
    perform(() => appointmentsApi.createAppointment(payload));

  const isSlotAvailable: PlatformContextValue['isSlotAvailable'] = (department, date, timeSlot) =>
    appointmentsApi.isSlotAvailable(data.appointments, department, date, timeSlot);

  const updateAppointmentStatus: PlatformContextValue['updateAppointmentStatus'] = (
    appointmentId,
    status
  ) => performMutation(() => appointmentsApi.updateStatus(appointmentId, status));

  const simulateMissedAppointment: PlatformContextValue['simulateMissedAppointment'] = (
    appointmentId
  ) => perform(() => appointmentsApi.markMissed(appointmentId));

  const rescheduleCase: PlatformContextValue['rescheduleCase'] = (payload) =>
    perform(() => recoveryCasesApi.reschedule(payload));

  const requestCallback: PlatformContextValue['requestCallback'] = (payload) => {
    return performMutation(() => recoveryCasesApi.requestCallback(payload));
  };

  const chooseAlternativeSupport: PlatformContextValue['chooseAlternativeSupport'] = (payload) => {
    return performMutation(() => recoveryCasesApi.chooseAlternativeSupport(payload));
  };

  const addInternalNote: PlatformContextValue['addInternalNote'] = (caseId, note) => {
    return performMutation(() => recoveryCasesApi.addInternalNote(caseId, note));
  };

  const getCaseStudentId = (caseId: string): string | undefined =>
    data.recoveryCases.find((recoveryCase) => recoveryCase.id === caseId)?.studentId;

  const addStudentUpdate: PlatformContextValue['addStudentUpdate'] = (caseId, message) => {
    const studentId = getCaseStudentId(caseId);
    if (!studentId) {
      setApiError('The student for this case is not available in the backend response.');
      return Promise.resolve(undefined);
    }
    return performMutation(() => recoveryCasesApi.addStudentUpdate(caseId, message, studentId));
  };

  const completeFollowUpTask: PlatformContextValue['completeFollowUpTask'] = (
    caseId,
    taskId,
    markDelivered = false
  ) => {
    const studentId = getCaseStudentId(caseId);
    if (!studentId) {
      setApiError('The student for this case is not available in the backend response.');
      return Promise.resolve(undefined);
    }
    return performMutation(() =>
      recoveryCasesApi.completeFollowUpTask(caseId, taskId, studentId, markDelivered)
    );
  };

  const updateCaseStatus: PlatformContextValue['updateCaseStatus'] = (
    caseId,
    status,
    nextAction
  ) => {
    return performMutation(() => recoveryCasesApi.updateStatus(caseId, status, nextAction));
  };

  const assignStaffToCase: PlatformContextValue['assignStaffToCase'] = (
    caseId,
    staffId,
    staffName
  ) => {
    return performMutation(() =>
      recoveryCasesApi.assignStaff(caseId, staffId, staffName, currentUser?.name ?? 'Your coordinator')
    );
  };

  const assignCoordinatorTask: PlatformContextValue['assignCoordinatorTask'] = (
    caseId,
    title,
    assignedTo,
    dueDate,
    departmentId,
    dependsOnTaskId
  ) => {
    return performMutation(() =>
      recoveryCasesApi.assignTask(
        caseId,
        title,
        assignedTo,
        dueDate,
        departmentId,
        dependsOnTaskId
      )
    );
  };

  const removeFollowUpTask: PlatformContextValue['removeFollowUpTask'] = (_caseId, taskId) => {
    return performMutation(() => recoveryCasesApi.removeTask(taskId));
  };

  const escalateCase: PlatformContextValue['escalateCase'] = (caseId) => {
    return performMutation(() => recoveryCasesApi.escalate(caseId));
  };

  const recordSupportOutcome: PlatformContextValue['recordSupportOutcome'] = (caseId, summary) => {
    const studentId = getCaseStudentId(caseId);
    if (!studentId) {
      setApiError('The student for this case is not available in the backend response.');
      return Promise.resolve(undefined);
    }
    return performMutation(() => recoveryCasesApi.recordOutcome(caseId, summary, studentId));
  };

  const createReferral: PlatformContextValue['createReferral'] = (payload) =>
    perform(() => referralsApi.create(payload));

  const updateReferralStatus: PlatformContextValue['updateReferralStatus'] = (
    referralId,
    status
  ) => {
    return performMutation(() => referralsApi.updateStatus(referralId, status));
  };

  const createUser: PlatformContextValue['createUser'] = (payload) => {
    const departmentId = payload.department
      ? data.departments.find((department) => department.name === payload.department)?.id
      : undefined;
    if (payload.department && !departmentId) {
      setApiError('The selected department is not available from the backend.');
      return Promise.resolve(undefined);
    }
    return performMutation(() =>
      adminApi.createUser({
        name: payload.name,
        email: payload.email,
        role: payload.role,
        departmentId,
        title: payload.title,
      })
    );
  };

  const toggleUserActive: PlatformContextValue['toggleUserActive'] = (userId) => {
    const target = data.users.find((user) => user.id === userId);
    if (!target) {
      setApiError('This user is not available in the backend response.');
      return Promise.resolve(undefined);
    }
    return performMutation(() => adminApi.setUserActive(userId, target.active === false));
  };

  const updateDepartmentConfig: PlatformContextValue['updateDepartmentConfig'] = (
    deptId,
    updates
  ) => {
    return performMutation(() => adminApi.updateDepartment(deptId, updates));
  };

  const togglePermission: PlatformContextValue['togglePermission'] = (permissionId, role) => {
    const permission = data.permissions.find((item) => item.id === permissionId);
    if (!permission) {
      setApiError('This permission is not available in the backend response.');
      return Promise.resolve(undefined);
    }
    return performMutation(() => adminApi.updatePermission(permissionId, role, !permission[role]));
  };

  const updateSystemSettings: PlatformContextValue['updateSystemSettings'] = (updates) => {
    return performMutation(() => adminApi.updateSettings(updates));
  };

  const markNotificationRead: PlatformContextValue['markNotificationRead'] = (id) => {
    return performMutation(() => notificationsApi.markRead(id));
  };

  const markAllNotificationsRead: PlatformContextValue['markAllNotificationsRead'] = (_role) => {
    return performMutation(() => notificationsApi.markAllRead());
  };

  const value = useMemo(
    () => ({
      data,
      isLoading,
      apiError,
      dismissApiError: () => setApiError(null),
      isSlotAvailable,
      currentUser,
      login,
      updateProfile,
      logout,
      bookAppointment,
      updateAppointmentStatus,
      simulateMissedAppointment,
      rescheduleCase,
      requestCallback,
      chooseAlternativeSupport,
      addInternalNote,
      addStudentUpdate,
      completeFollowUpTask,
      updateCaseStatus,
      assignStaffToCase,
      assignCoordinatorTask,
      removeFollowUpTask,
      escalateCase,
      recordSupportOutcome,
      createReferral,
      updateReferralStatus,
      createUser,
      toggleUserActive,
      updateDepartmentConfig,
      togglePermission,
      updateSystemSettings,
      markNotificationRead,
      markAllNotificationsRead,
    }),
    [
      data,
      isLoading,
      apiError,
      isSlotAvailable,
      currentUser,
      login,
      updateProfile,
      logout,
      bookAppointment,
      updateAppointmentStatus,
      simulateMissedAppointment,
      rescheduleCase,
      requestCallback,
      chooseAlternativeSupport,
      addInternalNote,
      addStudentUpdate,
      completeFollowUpTask,
      updateCaseStatus,
      assignStaffToCase,
      assignCoordinatorTask,
      removeFollowUpTask,
      escalateCase,
      recordSupportOutcome,
      createReferral,
      updateReferralStatus,
      createUser,
      toggleUserActive,
      updateDepartmentConfig,
      togglePermission,
      updateSystemSettings,
      markNotificationRead,
      markAllNotificationsRead,
    ]
  );

  return (
    <PlatformContext.Provider value={value}>
      {apiError && (
        <div
          role="alert"
          className="fixed top-3 right-3 z-[100] max-w-lg rounded-xl border border-[#D9534F]/50 bg-[#043344] px-4 py-3 text-sm text-[#ffb5b2] shadow-xl"
        >
          <div className="flex items-start gap-3">
            <span>{apiError}</span>
            <button
              type="button"
              onClick={() => setApiError(null)}
              className="font-bold text-white hover:text-[#62D84E]"
              aria-label="Dismiss API error"
            >
              ×
            </button>
          </div>
        </div>
      )}
      {isLoading && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-[90] rounded-full border border-white/20 bg-[#043344] px-4 py-2 text-xs font-semibold text-[#b6d0da] shadow-lg"
        >
          Loading live platform data…
        </div>
      )}
      {children}
    </PlatformContext.Provider>
  );
};

export function usePlatform(): PlatformContextValue {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error('usePlatform must be used within PlatformProvider');
  return ctx;
}
