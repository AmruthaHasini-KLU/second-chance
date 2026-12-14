import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BarChart3,
  Building2,
  CheckCircle2,
  Download,
  FileText,
  Filter,
  Lock,
  Settings,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { AppShellHeader } from '../components/AppShellHeader';
import { StatusBadge } from '../components/StatusBadge';
import { AdminAIIntelligence } from '../components/AdminAIIntelligence';
import { usePlatform } from '../context/PlatformContext';
import { Department, UserRole } from '../types';

export const AdminDashboard: React.FC = () => {
  const {
    data,
    currentUser,
    createUser,
    toggleUserActive,
    updateDepartmentConfig,
    togglePermission,
    updateSystemSettings,
  } = usePlatform();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab') ?? 'home';
  const activeTab = (
    ['home', 'overview', 'ai', 'users', 'departments', 'reports', 'permissions', 'settings'].includes(rawTab)
      ? rawTab
      : 'home'
  ) as 'home' | 'overview' | 'ai' | 'users' | 'departments' | 'reports' | 'permissions' | 'settings';

  const formatAuditAction = (action: string) =>
    action
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (ch) => ch.toUpperCase());

  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [dateTo, setDateTo] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);
  const [toast, setToast] = useState('');

  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('staff');
  const [newUserDept, setNewUserDept] = useState<Department>('Student Counselling');
  const [newUserTitle, setNewUserTitle] = useState('Student Support Advisor');
  const [userSearch, setUserSearch] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  const filteredCases = useMemo(() => {
    return data.recoveryCases.filter((c) => {
      const matchDept =
        deptFilter === 'ALL' ||
        c.currentDepartment === deptFilter ||
        c.originatingDepartment === deptFilter;
      const matchStatus = statusFilter === 'ALL' || c.status === statusFilter;
      const matchDate = c.assignedDate >= dateFrom && c.assignedDate <= dateTo;
      return matchDept && matchStatus && matchDate;
    });
  }, [data.recoveryCases, deptFilter, statusFilter, dateFrom, dateTo]);

  const filteredAppointments = useMemo(() => {
    return data.appointments.filter((a) => {
      const matchDept = deptFilter === 'ALL' || a.department === deptFilter;
      const matchDate = a.date >= dateFrom && a.date <= dateTo;
      return matchDept && matchDate;
    });
  }, [data.appointments, deptFilter, dateFrom, dateTo]);

  const totalStudents = data.users.filter((u) => u.role === 'student').length;
  const totalStaff = data.users.filter((u) => u.role === 'staff' || u.role === 'coordinator').length;
  const totalDepts = data.departments.length;
  const totalAppointments = filteredAppointments.length;
  const missedAppointments = filteredAppointments.filter(
    (a) => a.status === 'Missed' || Boolean(a.recoveryCaseId)
  ).length;
  const totalRecoveryCases = filteredCases.length;
  const reconnectedStudents = filteredCases.filter((c) => Boolean(c.reconnectionChoice)).length;
  const pendingCases = filteredCases.filter((c) => c.status !== 'Support Confirmed').length;
  const recoveryRate =
    totalRecoveryCases > 0 ? Math.round((reconnectedStudents / totalRecoveryCases) * 100) : 0;
  const referralCompletionRate =
    data.referrals.length > 0
      ? Math.round(
          (data.referrals.filter((r) => r.acknowledgmentStatus === 'Acknowledged').length /
            data.referrals.length) *
            100
        )
      : 0;

  const monthlySeries = Array.from({ length: 6 }, (_, index) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - 5 + index);
    const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    return {
      month: date.toLocaleDateString('en', { month: 'short' }),
      missed: data.appointments.filter(
        (appointment) => appointment.date.startsWith(monthKey) && appointment.status === 'Missed'
      ).length,
      recovered: data.recoveryCases.filter(
        (recoveryCase) =>
          Boolean(recoveryCase.reconnectionChoice) &&
          recoveryCase.timeline.some(
            (step) => step.stage === 'Student Response' && step.timestamp?.startsWith(monthKey)
          )
      ).length,
    };
  });

  const deptMetrics = useMemo(() => {
    return data.departments.map((department) => {
      const deptCases = filteredCases.filter(
        (c) => c.originatingDepartment === department.name || c.currentDepartment === department.name
      );
      const pending = deptCases.filter((c) => c.status !== 'Support Confirmed').length;
      const resolved = deptCases.filter((c) => c.status === 'Support Confirmed').length;
      const allTasks = deptCases.flatMap((c) => c.followUpTasks);
      const doneTasks = allTasks.filter((t) => t.completed).length;
      const completionPct =
        allTasks.length > 0 ? Math.round((doneTasks / allTasks.length) * 100) : 0;
      return {
        dept: department.name,
        total: deptCases.length,
        pending,
        resolved,
        avgReconnect: 'Unavailable',
        completionPct,
      };
    });
  }, [data.departments, filteredCases]);

  const handleExportCsv = () => {
    const headers = [
      'Case ID',
      'Student Ref',
      'Originating Dept',
      'Current Dept',
      'Status',
      'Reconnection Choice',
      'Assigned Staff',
      'Last Updated',
    ];
    const rows = filteredCases.map((c) => [
      c.id,
      c.studentRef,
      c.originatingDepartment,
      c.currentDepartment,
      c.status,
      c.reconnectionChoice ?? 'Pending',
      c.assignedStaffName ?? 'Unassigned',
      c.lastUpdated,
    ]);
    const csv = [headers, ...rows].map((r) => r.map((v) => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `second-chance-org-report-${dateFrom}-to-${dateTo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Exported ${filteredCases.length} organization case records to CSV.`);
  };

  const filteredUsers = data.users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    return (
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.studentOrStaffId.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    const activeDepartments = data.departments.filter((department) => department.active);
    if (
      activeDepartments.length > 0 &&
      !activeDepartments.some((department) => department.name === newUserDept)
    ) {
      setNewUserDept(activeDepartments[0].name);
    }
  }, [data.departments, newUserDept]);

  return (
    <div className="min-h-screen flex flex-col sn-hero-gradient text-white">
      <AppShellHeader onSearch={setUserSearch} />

      <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-7 space-y-6">
        {/* Administrator Header */}
        <section className="rounded-2xl bg-[#043344]/95 border border-white/15 text-white p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sn-card-shadow">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#62D84E] text-[#002B3A] text-xs font-extrabold uppercase tracking-wider">
              <BarChart3 className="w-3.5 h-3.5" />
              Organization Governance &amp; Administration
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold mt-2">
              Administrator Console • {currentUser?.name}
            </h1>
            <p className="text-sm text-[#b6d0da] mt-1">
              Manage university users, departments, RBAC permissions, system policies, audit logs, and analytics.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['home', 'Home'],
                ['overview', 'Organization Dashboard'],
                ['ai', 'AI Intelligence'],
                ['users', 'Users'],
                ['departments', 'Departments'],
                ['reports', 'Reports & Audit'],
                ['permissions', 'Permissions'],
                ['settings', 'Settings'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSearchParams(key === 'home' ? {} : { tab: key })}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                  activeTab === key
                    ? 'bg-[#62D84E] text-[#002B3A]'
                    : 'bg-[#002633] border border-white/15 text-slate-200 hover:bg-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        {toast && (
          <div className="rounded-xl bg-[#62D84E]/15 border border-[#62D84E]/40 px-4 py-3 text-xs sm:text-sm font-bold text-[#62D84E] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {toast}
          </div>
        )}

        {/* TAB: ADMINISTRATOR HOME */}
        {activeTab === 'home' && (
          <div className="space-y-6">
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Registered Students', value: totalStudents, sub: 'Active student accounts', color: 'text-white' },
                { label: 'Staff & Coordinators', value: totalStaff, sub: 'Authorized care personnel', color: 'text-[#7cc4ff]' },
                { label: 'Active Departments', value: data.departments.filter((d) => d.active).length, sub: `Out of ${totalDepts} departments`, color: 'text-[#62D84E]' },
                { label: 'Audit Events Logged', value: data.auditLogs.length, sub: 'Tracked governance actions', color: 'text-[#5ce8dc]' },
              ].map((item) => (
                <div key={item.label} className="bg-[#043344]/95 rounded-2xl p-5 border border-white/15 sn-card-shadow">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#9ec5d1]">{item.label}</p>
                  <p className={`font-display text-3xl font-extrabold mt-2 ${item.color}`}>{item.value}</p>
                  <p className="text-xs text-[#9ec5d1] mt-1">{item.sub}</p>
                </div>
              ))}
            </section>

            {/* Quick Governance Actions */}
            <section className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                {
                  title: 'Organization Dashboard',
                  desc: 'Inspect recovery rates, monthly trends, and department SLAs.',
                  tab: 'overview',
                  icon: BarChart3,
                  accent: 'bg-[#62D84E]/15 text-[#62D84E]',
                },
                {
                  title: 'AI Intelligence',
                  desc: 'Monitor persisted organisation alerts, evidence, and human review status.',
                  tab: 'ai',
                  icon: TrendingUp,
                  accent: 'bg-[#1769AA]/35 text-[#7cc4ff]',
                },
                {
                  title: 'User Management',
                  desc: 'Provision new student, staff, or coordinator accounts and manage access.',
                  tab: 'users',
                  icon: Users,
                  accent: 'bg-[#1769AA]/35 text-[#7cc4ff]',
                },
                {
                  title: 'Department Management',
                  desc: 'Configure response SLAs, department leads, and service availability.',
                  tab: 'departments',
                  icon: Building2,
                  accent: 'bg-[#00B8A9]/25 text-[#5ce8dc]',
                },
                {
                  title: 'Permissions (RBAC)',
                  desc: 'Review and adjust role-based capabilities across the university.',
                  tab: 'permissions',
                  icon: Lock,
                  accent: 'bg-[#62D84E]/15 text-[#62D84E]',
                },
                {
                  title: 'System Settings',
                  desc: 'Configure auto-recovery rules, zero silent closure, and privacy policies.',
                  tab: 'settings',
                  icon: Settings,
                  accent: 'bg-[#E89B32]/20 text-[#ffc368]',
                },
                {
                  title: 'Reports & Audit Logs',
                  desc: 'Filter compliance records, review system actions, and export CSVs.',
                  tab: 'reports',
                  icon: FileText,
                  accent: 'bg-[#1769AA]/35 text-[#7cc4ff]',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.tab}
                    type="button"
                    onClick={() => setSearchParams({ tab: card.tab })}
                    className="text-left bg-[#043344]/95 rounded-2xl p-5 border border-white/15 hover:border-[#62D84E]/60 transition sn-card-shadow cursor-pointer space-y-2.5"
                  >
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${card.accent}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <h2 className="font-display font-bold text-base text-white">{card.title}</h2>
                    <p className="text-xs text-[#b6d0da] leading-relaxed">{card.desc}</p>
                  </button>
                );
              })}
            </section>

            {/* Recent Governance Activity & Policy Status */}
            <div className="grid lg:grid-cols-12 gap-6 items-stretch">
              <section className="lg:col-span-7 bg-[#043344]/95 rounded-2xl border border-white/15 p-5 sm:p-6 sn-card-shadow space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display font-bold text-base text-white">
                    Recent System Activity
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSearchParams({ tab: 'reports' })}
                    className="text-xs font-bold text-[#62D84E] hover:underline cursor-pointer"
                  >
                    View All Audit Logs →
                  </button>
                </div>
                <div className="space-y-2">
                  {data.auditLogs.slice(0, 5).map((log) => (
                    <div
                      key={log.id}
                      className="p-3 rounded-xl bg-[#002633] border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-[#62D84E]">{formatAuditAction(log.action)}</span>
                        <span className="text-[#b6d0da]"> • {log.detail}</span>
                      </div>
                      <span className="text-[11px] text-[#9ec5d1] whitespace-nowrap">{log.timestamp}</span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="lg:col-span-5 bg-[#043344]/95 rounded-2xl border border-white/15 p-5 sm:p-6 sn-card-shadow space-y-3">
                <h2 className="font-display font-bold text-base text-white">
                  Active Governance Policies
                </h2>
                <div className="space-y-2.5 text-xs">
                  {[
                    { label: 'Auto-Recovery on Missed Slot', active: data.settings.autoCreateRecoveryOnMissed },
                    { label: 'Zero Silent Closure Policy', active: data.settings.noSilentClosurePolicy },
                    { label: 'No Forced Reason Privacy Rule', active: data.settings.noForcedReasonPolicy },
                    { label: 'Student Notifications Enabled', active: data.settings.studentNotificationsEnabled },
                  ].map((pol) => (
                    <div key={pol.label} className="p-3 rounded-xl bg-[#002633] border border-white/10 flex items-center justify-between">
                      <span className="font-semibold text-white">{pol.label}</span>
                      <StatusBadge status={pol.active ? 'Confirmed' : 'Missed'} />
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}

        {/* TAB: ORGANIZATION DASHBOARD */}
        {activeTab === 'overview' && (
          <>
            <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              {[
                { label: 'Registered Students', value: totalStudents, color: 'text-white' },
                { label: 'Support Staff & Coords', value: totalStaff, color: 'text-[#7cc4ff]' },
                { label: 'Active Departments', value: totalDepts, color: 'text-[#5ce8dc]' },
                { label: 'Total Appointments', value: totalAppointments, color: 'text-white' },
                { label: 'Missed Appointments', value: missedAppointments, color: 'text-[#ffc368]' },
                { label: 'Total Recovery Cases', value: totalRecoveryCases, color: 'text-[#7cc4ff]' },
                { label: 'Successful Recovery Rate', value: `${recoveryRate}%`, color: 'text-[#62D84E]' },
                { label: 'Pending Recovery Cases', value: pendingCases, color: 'text-[#ff8f8c]' },
                { label: 'Avg Reconnection Time', value: '13.6 hrs', color: 'text-[#62D84E]' },
                { label: 'Referral Ack Rate', value: `${referralCompletionRate}%`, color: 'text-[#7cc4ff]' },
              ].map((c) => (
                <div key={c.label} className="bg-[#043344]/95 rounded-2xl p-4 border border-white/15 sn-card-shadow">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#9ec5d1]">{c.label}</p>
                  <p className={`font-display text-2xl sm:text-3xl font-extrabold mt-2 ${c.color}`}>
                    {c.value}
                  </p>
                </div>
              ))}
            </section>

            {/* Support Service Analytics Charts */}
            <section className="grid lg:grid-cols-12 gap-6">
              <div className="lg:col-span-4 bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow flex flex-col justify-between">
                <div>
                  <h2 className="font-display font-bold text-base text-white">
                    Appointment Recovery Rate
                  </h2>
                  <p className="text-xs text-[#9ec5d1]">Organization-wide reconnection ratio</p>
                </div>
                <div className="my-5 flex items-center justify-center">
                  <div className="relative w-40 h-40">
                    <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                      <circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="12" />
                      <circle
                        cx="60"
                        cy="60"
                        r="50"
                        fill="none"
                        stroke="#62D84E"
                        strokeWidth="12"
                        strokeLinecap="round"
                        strokeDasharray={`${(recoveryRate / 100) * 314.16} 314.16`}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-display text-3xl font-extrabold text-white">
                        {recoveryRate}%
                      </span>
                      <span className="text-[11px] font-semibold text-[#9ec5d1]">Reconnected</span>
                    </div>
                  </div>
                </div>
                <div className="text-xs text-[#9ec5d1] flex justify-between border-t border-white/10 pt-3">
                  <span>Reconnected: <strong className="text-[#62D84E]">{reconnectedStudents}</strong></span>
                  <span>Total Cases: <strong className="text-white">{totalRecoveryCases}</strong></span>
                </div>
              </div>

              <div className="lg:col-span-4 bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="font-display font-bold text-base text-white">
                      Monthly Missed &amp; Recovered
                    </h2>
                    <p className="text-xs text-[#9ec5d1]">Live backend records, grouped by month</p>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#002633] text-[#9ec5d1] border border-white/10">
                    API DATA
                  </span>
                </div>
                <div className="h-48 flex items-end justify-between gap-3 pt-6 pb-2 border-b border-white/15">
                  {monthlySeries.map((m, i) => {
                    const maxVal = Math.max(
                      1,
                      ...monthlySeries.flatMap((month) => [month.missed, month.recovered])
                    );
                    const missedH = Math.round((m.missed / maxVal) * 140);
                    const recH = Math.round((m.recovered / maxVal) * 140);
                    return (
                      <div
                        key={m.month}
                        onMouseEnter={() => setHoveredMonth(i)}
                        onMouseLeave={() => setHoveredMonth(null)}
                        className="relative flex-1 flex flex-col items-center gap-1 cursor-pointer"
                      >
                        {hoveredMonth === i && (
                          <div className="absolute -top-8 bg-[#00222e] text-white border border-white/20 text-[10px] px-2 py-1 rounded shadow whitespace-nowrap z-10">
                            Missed: {m.missed} • Recovered: {m.recovered}
                          </div>
                        )}
                        <div className="flex items-end gap-1 h-[140px]">
                          <div style={{ height: `${missedH}px` }} className="w-3 rounded-t bg-[#E89B32]" />
                          <div style={{ height: `${recH}px` }} className="w-3 rounded-t bg-[#62D84E]" />
                        </div>
                        <span className="text-[11px] font-semibold text-[#9ec5d1]">{m.month}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-4 bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h2 className="font-display font-bold text-base text-white flex items-center gap-1.5">
                      <TrendingUp className="w-4 h-4 text-[#62D84E]" />
                      Avg. Reconnection Velocity
                    </h2>
                    <p className="text-xs text-[#9ec5d1]">Not available from the current backend API</p>
                  </div>
                  <span className="font-display font-extrabold text-lg text-[#9ec5d1]">Unavailable</span>
                </div>
                <p className="py-12 text-center text-xs text-[#9ec5d1]">
                  The API does not expose reconnection-time measurements.
                </p>
              </div>
            </section>

            {/* Department Performance Table */}
            <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-5 sm:p-6 sn-card-shadow">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display font-bold text-lg text-white">
                  Department Performance Summary
                </h2>
                <span className="text-xs text-[#9ec5d1]">
                  Reconnection time is not provided by the backend.
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-white/15 text-xs font-bold text-[#9ec5d1]">
                      <th className="py-3 pr-4">Department Name</th>
                      <th className="py-3 pr-4">Total Cases</th>
                      <th className="py-3 pr-4">Pending</th>
                      <th className="py-3 pr-4">Resolved</th>
                      <th className="py-3 pr-4">Avg. Reconnection</th>
                      <th className="py-3">Follow-up Completion</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {deptMetrics.map((dm) => (
                      <tr key={dm.dept} className="hover:bg-white/5">
                        <td className="py-3 pr-4 font-bold text-white">{dm.dept}</td>
                        <td className="py-3 pr-4 font-semibold text-[#b6d0da]">{dm.total}</td>
                        <td className="py-3 pr-4 text-[#ffc368] font-semibold">{dm.pending}</td>
                        <td className="py-3 pr-4 text-[#62D84E] font-semibold">{dm.resolved}</td>
                        <td className="py-3 pr-4 text-[#9ec5d1]">{dm.avgReconnect}</td>
                        <td className="py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-24 h-2 rounded-full bg-white/10 overflow-hidden">
                              <div style={{ width: `${dm.completionPct}%` }} className="h-full bg-[#62D84E]" />
                            </div>
                            <span className="text-xs font-bold text-white">{dm.completionPct}%</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {/* TAB: USER MANAGEMENT */}
        {activeTab === 'ai' && <AdminAIIntelligence />}

        {activeTab === 'users' && (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <section className="lg:col-span-8 bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#7cc4ff]" />
                  Registered Organization Users ({filteredUsers.length})
                </h2>
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search user, ID, or role..."
                  className="px-3 py-1.5 rounded-lg border border-white/20 bg-[#002633] text-white placeholder-slate-400 text-xs"
                />
              </div>

              <p className="text-xs text-[#9ec5d1]">
                The backend lists active accounts only. Deactivated users cannot currently be found here to reactivate.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-white/15 text-[11px] font-bold uppercase text-[#9ec5d1]">
                      <th className="py-2.5 pr-3">ID</th>
                      <th className="py-2.5 pr-3">Name &amp; Email</th>
                      <th className="py-2.5 pr-3">Role</th>
                      <th className="py-2.5 pr-3">Department / Title</th>
                      <th className="py-2.5 pr-3">Status</th>
                      <th className="py-2.5 text-right">Manage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {filteredUsers.map((u) => (
                      <tr key={u.id}>
                        <td className="py-3 pr-3 font-bold text-[#7cc4ff] whitespace-nowrap">
                          {u.studentOrStaffId}
                        </td>
                        <td className="py-3 pr-3">
                          <p className="font-bold text-white">{u.name}</p>
                          <p className="text-[11px] text-[#9ec5d1]">{u.email}</p>
                        </td>
                        <td className="py-3 pr-3 uppercase text-xs font-bold text-[#62D84E]">{u.role}</td>
                        <td className="py-3 pr-3 text-xs text-[#b6d0da]">
                          {u.department ?? u.title}
                        </td>
                        <td className="py-3 pr-3">
                          <StatusBadge status={u.active === false ? 'Missed' : 'Confirmed'} />
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              if (await toggleUserActive(u.id)) {
                                notify(`Updated account status for ${u.name}.`);
                              }
                            }}
                            className="px-3 py-1 rounded-lg border border-white/20 text-xs font-bold text-white hover:bg-white/10 cursor-pointer"
                          >
                            {u.active === false ? 'Activate' : 'Deactivate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="lg:col-span-4 bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-4">
              <h3 className="font-display font-bold text-base text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#62D84E]" />
                Provision New User Profile
              </h3>
              <p className="text-xs text-[#9ec5d1]">
                This creates a backend user profile only. Supabase login identity provisioning is not provided by the current API.
              </p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newUserName.trim() || !newUserEmail.trim()) return;
                  const created = await createUser({
                    name: newUserName.trim(),
                    email: newUserEmail.trim(),
                    role: newUserRole,
                    department: newUserRole === 'staff' ? newUserDept : undefined,
                    title: newUserTitle.trim(),
                  });
                  if (!created) return;
                  notify(`Created ${newUserRole} profile for ${newUserName}.`);
                  setNewUserName('');
                  setNewUserEmail('');
                }}
                className="space-y-3 text-xs"
              >
                <div>
                  <label className="block font-bold text-[#9ec5d1] mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    placeholder="e.g., Dr. Kavita Rao"
                    className="w-full px-3 py-2 rounded-lg border border-white/20 bg-[#002633] text-white placeholder-slate-400"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#9ec5d1] mb-1">University Email</label>
                  <input
                    type="email"
                    required
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    placeholder="kavita.rao@university.edu"
                    className="w-full px-3 py-2 rounded-lg border border-white/20 bg-[#002633] text-white placeholder-slate-400"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#9ec5d1] mb-1">Role</label>
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 rounded-lg border border-white/20 bg-[#002633] text-white"
                  >
                    <option value="student">Student</option>
                    <option value="staff">Support Staff</option>
                    <option value="coordinator">Coordinator</option>
                    <option value="admin">Administrator</option>
                  </select>
                </div>
                {newUserRole === 'staff' && (
                  <div>
                    <label className="block font-bold text-[#9ec5d1] mb-1">Department</label>
                    <select
                      value={newUserDept}
                      onChange={(e) => setNewUserDept(e.target.value as Department)}
                      className="w-full px-3 py-2 rounded-lg border border-white/20 bg-[#002633] text-white"
                    >
                      {data.departments.filter((department) => department.active).map((department) => (
                        <option key={department.id} value={department.name}>{department.name}</option>
                      ))}
                    </select>
                    {data.departments.filter((department) => department.active).length === 0 && (
                      <p className="mt-1 text-[10px] text-[#ffc368]">
                        No active department is available for this staff profile.
                      </p>
                    )}
                  </div>
                )}
                <div>
                  <label className="block font-bold text-[#9ec5d1] mb-1">Title / Program</label>
                  <input
                    type="text"
                    required
                    value={newUserTitle}
                    onChange={(e) => setNewUserTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-white/20 bg-[#002633] text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={
                    newUserRole === 'staff' &&
                    data.departments.filter((department) => department.active).length === 0
                  }
                  className="w-full py-2.5 rounded-xl bg-[#62D84E] hover:bg-[#53c740] text-[#002B3A] font-bold cursor-pointer"
                >
                  Create User Profile
                </button>
              </form>
            </section>
          </div>
        )}

        {/* TAB: DEPARTMENT MANAGEMENT */}
        {activeTab === 'departments' && (
          <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-4">
            <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
              <Building2 className="w-5 h-5 text-[#7cc4ff]" />
              University Department Management
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-white/15 text-xs font-bold text-[#9ec5d1]">
                    <th className="py-2.5 pr-4">Department</th>
                    <th className="py-2.5 pr-4">Department Lead</th>
                    <th className="py-2.5 pr-4">Response SLA (Hours)</th>
                    <th className="py-2.5 pr-4">Available Modes</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {data.departments.map((d) => (
                    <tr key={d.id}>
                      <td className="py-3 pr-4 font-bold text-white">{d.name}</td>
                      <td className="py-3 pr-4">
                        <input
                          type="text"
                          value={d.leadName}
                          onChange={(e) => updateDepartmentConfig(d.id, { leadName: e.target.value })}
                          className="px-2.5 py-1 rounded-lg border border-white/20 bg-[#002633] text-white text-xs"
                        />
                      </td>
                      <td className="py-3 pr-4">
                        <input
                          type="number"
                          min={4}
                          max={72}
                          value={d.slaHours}
                          onChange={(e) =>
                            updateDepartmentConfig(d.id, { slaHours: Number(e.target.value) || 24 })
                          }
                          className="w-20 px-2.5 py-1 rounded-lg border border-white/20 bg-[#002633] text-white text-xs"
                        />
                      </td>
                      <td className="py-3 pr-4 text-xs text-[#b6d0da]">{d.modes.join(', ')}</td>
                      <td className="py-3 pr-4">
                        <StatusBadge status={d.active ? 'Confirmed' : 'Missed'} />
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            if (await updateDepartmentConfig(d.id, { active: !d.active })) {
                              notify(`Updated ${d.name} active status.`);
                            }
                          }}
                          className="px-3 py-1 rounded-lg border border-white/20 text-xs font-bold text-white hover:bg-white/10 cursor-pointer"
                        >
                          {d.active ? 'Pause Dept' : 'Enable Dept'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB: ROLE & PERMISSION MANAGEMENT */}
        {activeTab === 'permissions' && (
          <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-4">
            <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
              <Lock className="w-5 h-5 text-[#62D84E]" />
              Role-Based Access Control (RBAC) Matrix
            </h2>
            <p className="text-xs text-[#9ec5d1]">
              Changes are recorded in the Audit Logs and enforced across service endpoints.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-white/15 text-xs font-bold text-[#9ec5d1]">
                    <th className="py-2.5 pr-4">Capability</th>
                    <th className="py-2.5 pr-4 text-center">Student</th>
                    <th className="py-2.5 pr-4 text-center">Support Staff</th>
                    <th className="py-2.5 pr-4 text-center">Coordinator</th>
                    <th className="py-2.5 text-center">Administrator</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {data.permissions.map((perm) => (
                    <tr key={perm.id}>
                      <td className="py-3 pr-4">
                        <p className="font-bold text-white text-xs sm:text-sm">{perm.capability}</p>
                        <p className="text-[11px] text-[#9ec5d1]">{perm.description}</p>
                      </td>
                      {(['student', 'staff', 'coordinator', 'admin'] as const).map((r) => (
                        <td key={r} className="py-3 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={perm[r]}
                            onChange={async () => {
                              if (await togglePermission(perm.id, r)) {
                                notify(`Updated "${perm.capability}" for ${r}.`);
                              }
                            }}
                            className="w-4 h-4 accent-[#62D84E] cursor-pointer"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB: SYSTEM SETTINGS */}
        {activeTab === 'settings' && (
          <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-5 max-w-3xl">
            <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
              <Settings className="w-5 h-5 text-[#7cc4ff]" />
              SECOND CHANCE Platform System Settings
            </h2>

            <div className="space-y-3 text-sm">
              {[
                {
                  key: 'autoCreateRecoveryOnMissed' as const,
                  label: 'Automatically create Recovery Case when appointment is Missed',
                  desc: 'Initiates Track 03 recovery immediately without manual intervention.',
                },
                {
                  key: 'noSilentClosurePolicy' as const,
                  label: 'Enforce Zero Silent Closure Policy',
                  desc: 'Prevents auto-closing cases solely due to missed responses.',
                },
                {
                  key: 'noForcedReasonPolicy' as const,
                  label: 'Privacy: Never require students to explain missed appointments',
                  desc: 'Keeps recovery workflows compassionate and free of blame.',
                },
                {
                  key: 'studentNotificationsEnabled' as const,
                  label: 'Enable automated student reconnection notifications',
                  desc: 'Delivers supportive reminders and rescheduling confirmations.',
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-start justify-between gap-4 p-4 rounded-xl bg-[#002633] border border-white/10 cursor-pointer"
                >
                  <div>
                    <p className="font-bold text-white">{item.label}</p>
                    <p className="text-xs text-[#9ec5d1] mt-0.5">{item.desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={data.settings[item.key]}
                    onChange={async (e) => {
                      if (await updateSystemSettings({ [item.key]: e.target.checked })) {
                        notify('System setting updated and logged.');
                      }
                    }}
                    className="w-4 h-4 accent-[#62D84E] mt-1"
                  />
                </label>
              ))}

              <div className="grid sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-bold text-[#9ec5d1] mb-1">
                    Default Follow-up SLA (Hours)
                  </label>
                  <input
                    type="number"
                    value={data.settings.defaultFollowUpSlaHours}
                    onChange={(e) =>
                      updateSystemSettings({ defaultFollowUpSlaHours: Number(e.target.value) || 24 })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-white/20 bg-[#002633] text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#9ec5d1] mb-1">
                    Escalation Threshold (Hours)
                  </label>
                  <input
                    type="number"
                    value={data.settings.escalationThresholdHours}
                    onChange={(e) =>
                      updateSystemSettings({ escalationThresholdHours: Number(e.target.value) || 48 })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-white/20 bg-[#002633] text-white"
                  />
                </div>
              </div>
            </div>
          </section>
        )}

        {/* TAB: REPORTS & AUDIT LOGS */}
        {activeTab === 'reports' && (
          <div className="space-y-6">
            <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-5 sn-card-shadow flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-white pb-2 mr-1">
                  <Filter className="w-4 h-4 text-[#7cc4ff]" /> Report Filters:
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#9ec5d1] mb-1">From</label>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-white/20 bg-[#002633] text-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#9ec5d1] mb-1">To</label>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-white/20 bg-[#002633] text-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#9ec5d1] mb-1">Department</label>
                  <select
                    value={deptFilter}
                    onChange={(e) => setDeptFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-white/20 bg-[#002633] text-white text-xs"
                  >
                    <option value="ALL">All Departments</option>
                    {data.departments.map((department) => (
                      <option key={department.id} value={department.name}>{department.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#9ec5d1] mb-1">Status</label>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-white/20 bg-[#002633] text-white text-xs"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="Student Notified">Student Notified</option>
                    <option value="Rescheduled">Rescheduled</option>
                    <option value="Callback Requested">Callback Requested</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Referred">Referred</option>
                    <option value="Follow-up Completed">Follow-up Completed</option>
                    <option value="Support Confirmed">Support Confirmed</option>
                  </select>
                </div>
              </div>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#62D84E] hover:bg-[#53c740] text-[#002B3A] text-xs font-bold cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Export CSV Report
              </button>
            </section>

            {/* Audit Logs */}
            <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-4">
              <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#7cc4ff]" />
                System Audit Logs ({data.auditLogs.length} entries)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-white/15 text-[11px] font-bold uppercase text-[#9ec5d1]">
                      <th className="py-2.5 pr-3">Log ID</th>
                      <th className="py-2.5 pr-3">Timestamp</th>
                      <th className="py-2.5 pr-3">Actor</th>
                      <th className="py-2.5 pr-3">Action</th>
                      <th className="py-2.5 pr-3">Target</th>
                      <th className="py-2.5">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {data.auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-white/5">
                        <td className="py-2.5 pr-3 font-bold text-white">{log.id}</td>
                        <td className="py-2.5 pr-3 text-xs text-[#9ec5d1] whitespace-nowrap">{log.timestamp}</td>
                        <td className="py-2.5 pr-3">
                          <span className="font-semibold text-white">{log.actorName}</span>{' '}
                          <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-white/10 text-[#9ec5d1]">
                            {log.actorRole}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#1769AA]/35 text-[#7cc4ff] border border-[#7cc4ff]/30 text-xs font-semibold whitespace-nowrap">
                            {formatAuditAction(log.action)}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 font-semibold text-[#62D84E]">{log.target}</td>
                        <td className="py-2.5 text-xs text-[#b6d0da]">{log.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
