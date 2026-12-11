import React, { createContext, useContext, useMemo, useState } from 'react';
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
  appointmentsApi,
  authApi,
  getAuthorizedDataForUser,
  loadPlatformData,
  notificationsApi,
  recoveryCasesApi,
  referralsApi,
} from '../services/api';

interface PlatformContextValue {
  /** Authorized, role-scoped view of platform data */
  data: SharedPlatformData;
  /** Public appointment availability check */
  isSlotAvailable: (department: Department, date: string, timeSlot: string) => boolean;
  currentUser: UserAccount | null;
  login: (identifier: string, role: UserRole) => UserAccount;
  updateProfile: (updates: Partial<Pick<UserAccount, 'phone' | 'preferredContact' | 'title'>>) => UserAccount;
  logout: () => void;
  bookAppointment: (payload: {
    department: Department;
    category: SupportCategory;
    type: AppointmentType;
    date: string;
    timeSlot: string;
  }) => Appointment;
  updateAppointmentStatus: (appointmentId: string, status: AppointmentStatus) => void;
  simulateMissedAppointment: (appointmentId: string) => RecoveryCase;
  rescheduleCase: (payload: {
    caseId: string;
    newDate: string;
    newTimeSlot: string;
    newType: AppointmentType;
  }) => Appointment;
  requestCallback: (payload: {
    caseId: string;
    preferredTime: string;
    contactMethod: string;
    note?: string;
  }) => void;
  chooseAlternativeSupport: (payload: {
    caseId: string;
    optionLabel: string;
    targetDepartment?: Department;
  }) => void;
  addInternalNote: (caseId: string, note: string) => void;
  addStudentUpdate: (caseId: string, message: string) => void;
  completeFollowUpTask: (caseId: string, taskId: string, markDelivered?: boolean) => void;
  updateCaseStatus: (caseId: string, status: RecoveryCase['status'], nextAction?: string) => void;
  assignStaffToCase: (caseId: string, staffId: string, staffName: string) => void;
  assignCoordinatorTask: (caseId: string, title: string, assignedTo: string, dueDate: string) => void;
  removeFollowUpTask: (caseId: string, taskId: string) => void;
  escalateCase: (caseId: string) => void;
  recordSupportOutcome: (caseId: string, summary: string) => void;
  createReferral: (payload: {
    caseId: string;
    receivingDepartment: Department;
    assignedTeam: string;
    reason: string;
  }) => DepartmentReferral;
  updateReferralStatus: (referralId: string, status: ReferralStatus) => void;
  createUser: (payload: {
    name: string;
    email: string;
    role: UserRole;
    department?: Department;
    title: string;
  }) => void;
  toggleUserActive: (userId: string) => void;
  updateDepartmentConfig: (
    deptId: string,
    updates: Partial<Pick<DepartmentConfig, 'leadName' | 'slaHours' | 'active'>>
  ) => void;
  togglePermission: (permissionId: string, role: UserRole) => void;
  updateSystemSettings: (updates: Partial<SystemSettings>) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: (role?: UserRole) => void;
}

const PlatformContext = createContext<PlatformContextValue | undefined>(undefined);

export const PlatformProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [rawData, setRawData] = useState<SharedPlatformData>(() => loadPlatformData());
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() => authApi.getCurrentUser());

  // Enforce backend-style role scoping on all data exposed to UI components
  const data = useMemo(() => getAuthorizedDataForUser(rawData, currentUser), [rawData, currentUser]);

  const login = (identifier: string, role: UserRole) => {
    const { user, nextData } = authApi.loginWithCredentials(rawData, identifier, role);
    setCurrentUser(user);
    setRawData(nextData);
    return user;
  };

  const updateProfile: PlatformContextValue['updateProfile'] = (updates) => {
    if (!currentUser) throw new Error('Authentication required.');
    const { user, nextData } = authApi.updateCurrentUserProfile(rawData, currentUser, updates);
    setCurrentUser(user);
    setRawData(nextData);
    return user;
  };

  const logout = () => {
    authApi.logout();
    setCurrentUser(null);
  };

  const bookAppointment: PlatformContextValue['bookAppointment'] = (payload) => {
    const { nextData, appointment } = appointmentsApi.createAppointment(rawData, currentUser, payload);
    setRawData(nextData);
    return appointment;
  };

  const isSlotAvailable: PlatformContextValue['isSlotAvailable'] = (department, date, timeSlot) => {
    return appointmentsApi.isSlotAvailable(rawData.appointments, department, date, timeSlot);
  };

  const updateAppointmentStatus: PlatformContextValue['updateAppointmentStatus'] = (
    appointmentId,
    status
  ) => {
    setRawData(appointmentsApi.updateAppointmentStatus(rawData, currentUser, appointmentId, status));
  };

  const simulateMissedAppointment: PlatformContextValue['simulateMissedAppointment'] = (
    appointmentId
  ) => {
    const { nextData, recoveryCase } = appointmentsApi.markAppointmentMissed(
      rawData,
      currentUser,
      appointmentId
    );
    setRawData(nextData);
    return recoveryCase;
  };

  const rescheduleCase: PlatformContextValue['rescheduleCase'] = (payload) => {
    const { nextData, newAppointment } = recoveryCasesApi.rescheduleFromRecovery(
      rawData,
      currentUser,
      payload
    );
    setRawData(nextData);
    return newAppointment;
  };

  const requestCallback: PlatformContextValue['requestCallback'] = (payload) => {
    setRawData(recoveryCasesApi.requestCallback(rawData, currentUser, payload));
  };

  const chooseAlternativeSupport: PlatformContextValue['chooseAlternativeSupport'] = (payload) => {
    setRawData(recoveryCasesApi.chooseAlternativeSupport(rawData, currentUser, payload));
  };

  const addInternalNote: PlatformContextValue['addInternalNote'] = (caseId, note) => {
    setRawData(recoveryCasesApi.addInternalNote(rawData, caseId, note, currentUser));
  };

  const addStudentUpdate: PlatformContextValue['addStudentUpdate'] = (caseId, message) => {
    setRawData(recoveryCasesApi.addStudentUpdate(rawData, caseId, message, currentUser));
  };

  const completeFollowUpTask: PlatformContextValue['completeFollowUpTask'] = (
    caseId,
    taskId,
    markDelivered = false
  ) => {
    setRawData(
      recoveryCasesApi.completeFollowUpTask(rawData, caseId, taskId, currentUser, markDelivered)
    );
  };

  const updateCaseStatus: PlatformContextValue['updateCaseStatus'] = (caseId, status, nextAction) => {
    setRawData(recoveryCasesApi.updateCaseStatus(rawData, currentUser, caseId, status, nextAction));
  };

  const assignStaffToCase: PlatformContextValue['assignStaffToCase'] = (
    caseId,
    staffId,
    staffName
  ) => {
    setRawData(recoveryCasesApi.assignStaffToCase(rawData, currentUser, caseId, staffId, staffName));
  };

  const assignCoordinatorTask: PlatformContextValue['assignCoordinatorTask'] = (
    caseId,
    title,
    assignedTo,
    dueDate
  ) => {
    setRawData(
      recoveryCasesApi.assignCoordinatorTask(rawData, currentUser, caseId, title, assignedTo, dueDate)
    );
  };

  const removeFollowUpTask: PlatformContextValue['removeFollowUpTask'] = (caseId, taskId) => {
    setRawData(recoveryCasesApi.removeFollowUpTask(rawData, currentUser, caseId, taskId));
  };

  const escalateCase: PlatformContextValue['escalateCase'] = (caseId) => {
    setRawData(recoveryCasesApi.escalateCase(rawData, caseId, currentUser));
  };

  const recordSupportOutcome: PlatformContextValue['recordSupportOutcome'] = (caseId, summary) => {
    setRawData(recoveryCasesApi.recordSupportOutcome(rawData, caseId, summary, currentUser));
  };

  const createReferral: PlatformContextValue['createReferral'] = (payload) => {
    const { nextData, referral } = referralsApi.createReferral(rawData, {
      ...payload,
      actor: currentUser,
    });
    setRawData(nextData);
    return referral;
  };

  const updateReferralStatus: PlatformContextValue['updateReferralStatus'] = (referralId, status) => {
    setRawData(referralsApi.updateReferralStatus(rawData, referralId, status, currentUser));
  };

  const createUser: PlatformContextValue['createUser'] = (payload) => {
    setRawData(adminApi.createUser(rawData, currentUser, payload));
  };

  const toggleUserActive: PlatformContextValue['toggleUserActive'] = (userId) => {
    setRawData(adminApi.toggleUserActive(rawData, currentUser, userId));
  };

  const updateDepartmentConfig: PlatformContextValue['updateDepartmentConfig'] = (deptId, updates) => {
    setRawData(adminApi.updateDepartmentConfig(rawData, currentUser, deptId, updates));
  };

  const togglePermission: PlatformContextValue['togglePermission'] = (permissionId, role) => {
    setRawData(adminApi.togglePermission(rawData, currentUser, permissionId, role));
  };

  const updateSystemSettings: PlatformContextValue['updateSystemSettings'] = (updates) => {
    setRawData(adminApi.updateSystemSettings(rawData, currentUser, updates));
  };

  const markNotificationRead: PlatformContextValue['markNotificationRead'] = (id) => {
    setRawData(notificationsApi.markRead(rawData, id));
  };

  const markAllNotificationsRead: PlatformContextValue['markAllNotificationsRead'] = (role) => {
    setRawData(notificationsApi.markAllRead(rawData, role));
  };

  return (
    <PlatformContext.Provider
      value={{
        data,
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
      }}
    >
      {children}
    </PlatformContext.Provider>
  );
};

export function usePlatform(): PlatformContextValue {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error('usePlatform must be used within PlatformProvider');
  return ctx;
}
