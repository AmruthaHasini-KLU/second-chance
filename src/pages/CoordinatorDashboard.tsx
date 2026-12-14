import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRightLeft,
  BarChart3,
  BellRing,
  CheckCircle2,
  ClipboardList,
  Clock,
  GitBranch,
  Layers,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { AppShellHeader } from '../components/AppShellHeader';
import { CaseTimeline } from '../components/CaseTimeline';
import { HandoffIntelligencePanel } from '../components/HandoffIntelligencePanel';
import { StatusBadge } from '../components/StatusBadge';
import { usePlatform } from '../context/PlatformContext';
import { Department, ReferralStatus } from '../types';

export const CoordinatorDashboard: React.FC = () => {
  const {
    data,
    currentUser,
    createReferral,
    updateReferralStatus,
    assignStaffToCase,
    assignCoordinatorTask,
    completeFollowUpTask,
    removeFollowUpTask,
    escalateCase,
    recordSupportOutcome,
    addStudentUpdate,
  } = usePlatform();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab') ?? 'home';
  const activeTab = (
    ['home', 'cases', 'referrals', 'followups', 'escalations', 'analytics'].includes(rawTab)
      ? rawTab
      : 'home'
  ) as 'home' | 'cases' | 'referrals' | 'followups' | 'escalations' | 'analytics';

  const [selectedCaseId, setSelectedCaseId] = useState<string>(data.recoveryCases[0]?.id ?? '');
  const [searchQuery, setSearchQuery] = useState('');

  const [refReceivingDept, setRefReceivingDept] = useState<Department>('Academic Support');
  const [refTeam, setRefTeam] = useState('');
  const [refReason, setRefReason] = useState('');

  const [taskTitle, setTaskTitle] = useState('');
  const [taskAssignee, setTaskAssignee] = useState('');
  const [taskDepartmentId, setTaskDepartmentId] = useState('');
  const [taskDependencyId, setTaskDependencyId] = useState('');
  const [taskDueDate, setTaskDueDate] = useState(() => {
    const due = new Date();
    due.setDate(due.getDate() + 7);
    return due.toISOString().slice(0, 10);
  });

  const [outcomeSummary, setOutcomeSummary] = useState('');

  const [toast, setToast] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4500);
  };

  const cases = data.recoveryCases;
  const referrals = data.referrals;
  const staffPool = useMemo(() => data.users.filter((user) => user.role === 'staff'), [data.users]);

  const filteredCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return cases;
    return cases.filter(
      (c) =>
        c.id.toLowerCase().includes(q) ||
        c.studentRef.toLowerCase().includes(q) ||
        c.currentDepartment.toLowerCase().includes(q) ||
        c.originatingDepartment.toLowerCase().includes(q)
    );
  }, [cases, searchQuery]);

  const unresolvedCount = cases.filter((c) => c.status !== 'Support Confirmed').length;
  const pendingFollowUps = cases.reduce(
    (sum, c) => sum + c.followUpTasks.filter((t) => !t.completed).length,
    0
  );
  const overdueCases = cases.filter((c) => c.isOverdue && c.status !== 'Support Confirmed');
  const escalatedCases = cases.filter((c) => c.escalated);
  const awaitingAckCount = referrals.filter((r) => r.acknowledgmentStatus === 'Pending').length;
  const acknowledgedReferrals = referrals.filter((r) => r.acknowledgmentStatus === 'Acknowledged').length;

  const activeCase = useMemo(
    () => cases.find((c) => c.id === selectedCaseId) ?? cases[0],
    [cases, selectedCaseId]
  );
  const referralDepartments = data.departments.filter(
    (department) => department.active && department.name !== activeCase?.currentDepartment
  );

  useEffect(() => {
    if (!staffPool.some((staff) => staff.name === taskAssignee)) {
      setTaskAssignee(staffPool[0]?.name ?? '');
    }
  }, [staffPool, taskAssignee]);

  useEffect(() => {
    if (!referralDepartments.some((department) => department.name === refReceivingDept)) {
      setRefReceivingDept(referralDepartments[0]?.name ?? 'Academic Support');
    }
  }, [referralDepartments, refReceivingDept]);

  const handleCreateReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCase) return;
    const ref = await createReferral({
      caseId: activeCase.id,
      receivingDepartment: refReceivingDept,
      assignedTeam: refTeam,
      reason: refReason.trim(),
    });
    if (ref) notify(`Referral ${ref.id} created for ${activeCase.id} → ${refReceivingDept}.`);
  };

  const handleAssignTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCase || !taskTitle.trim() || !taskAssignee) return;
    const saved = await assignCoordinatorTask(
      activeCase.id,
      taskTitle.trim(),
      taskAssignee,
      taskDueDate,
      taskDepartmentId || undefined,
      taskDependencyId || undefined
    );
    if (!saved) return;
    setTaskTitle('');
    setTaskDependencyId('');
    notify(`Follow-up task assigned to ${taskAssignee} on ${activeCase.id}.`);
  };

  const handleRecordOutcome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCase || !outcomeSummary.trim()) return;
    const saved = await recordSupportOutcome(activeCase.id, outcomeSummary.trim());
    if (!saved) return;
    notify(`Verified support outcome recorded for ${activeCase.id} — Support Confirmed!`);
  };

  return (
    <div className="min-h-screen flex flex-col sn-hero-gradient text-white">
      <AppShellHeader onSearch={setSearchQuery} />

      <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-7 space-y-6">
        {/* Track 03 Hero Header */}
        <section className="rounded-2xl bg-[#043344]/95 border border-white/15 text-white p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sn-card-shadow">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#62D84E] text-[#002B3A] text-xs font-extrabold uppercase tracking-wider">
              <GitBranch className="w-3.5 h-3.5" />
              Track 03 – Joined-Up Case Management Control Tower
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold mt-2">
              Coordinator Hub • {currentUser?.name}
            </h1>
            <p className="text-sm text-[#b6d0da] mt-1">
              Privacy-preserving cross-department coordination using Student Reference IDs without exposing unnecessary sensitive details.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                ['home', 'Control Tower'],
                ['cases', 'Shared Cases'],
                ['referrals', 'Department Referrals'],
                ['followups', 'Follow-ups'],
                ['escalations', 'Escalations'],
                ['analytics', 'Analytics'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSearchParams(key === 'home' ? {} : { tab: key })}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                  activeTab === key
                    ? 'bg-[#62D84E] text-[#002B3A]'
                    : 'bg-[#002633] border border-white/15 text-slate-100 hover:bg-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        {toast && (
          <div className="rounded-xl bg-[#62D84E]/15 border border-[#62D84E]/40 px-4 py-3 text-sm font-semibold text-[#62D84E] flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* 6 Coordinator Summary Cards */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {[
            { label: 'Total Recovery Cases', value: cases.length, color: 'text-white' },
            { label: 'Unresolved Cases', value: unresolvedCount, color: 'text-[#7cc4ff]' },
            { label: 'Pending Follow-ups', value: pendingFollowUps, color: 'text-[#5ce8dc]' },
            { label: 'Overdue Tasks', value: overdueCases.length, color: 'text-[#ff8f8c]' },
            { label: 'Department Referrals', value: referrals.length, color: 'text-white' },
            { label: 'Referrals Awaiting Ack', value: awaitingAckCount, color: 'text-[#ffc368]' },
          ].map((stat) => (
            <div key={stat.label} className="bg-[#043344]/95 rounded-2xl p-4 border border-white/15 sn-card-shadow">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#9ec5d1]">{stat.label}</p>
              <p className={`font-display text-2xl sm:text-3xl font-extrabold mt-1.5 ${stat.color}`}>
                {stat.value}
              </p>
            </div>
          ))}
        </section>

        {/* HOME: COORDINATOR CONTROL TOWER OVERVIEW */}
        {activeTab === 'home' && (
          <div className="space-y-6">
            <div className="grid lg:grid-cols-2 gap-6 items-stretch">
              {/* Left: Referrals Awaiting Acknowledgment */}
              <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-5 sm:p-6 sn-card-shadow flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
                      <ArrowRightLeft className="w-4 h-4 text-[#7cc4ff]" />
                      Referrals Awaiting Acknowledgment ({awaitingAckCount})
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSearchParams({ tab: 'referrals' })}
                      className="text-xs font-bold text-[#62D84E] hover:underline cursor-pointer"
                    >
                      Manage Referrals →
                    </button>
                  </div>
                  {referrals.filter((r) => r.acknowledgmentStatus === 'Pending').length === 0 ? (
                    <p className="text-xs text-[#9ec5d1] py-4">
                      All cross-department referrals have been acknowledged.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {referrals
                        .filter((r) => r.acknowledgmentStatus === 'Pending')
                        .map((r) => (
                          <div
                            key={r.id}
                            className="p-3.5 rounded-xl bg-[#002633] border border-white/10 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div>
                              <p className="text-xs sm:text-sm font-bold text-white">
                                {r.id} ({r.caseId}) • {r.sendingDepartment} → {r.receivingDepartment}
                              </p>
                              <p className="text-xs text-[#9ec5d1]">{r.assignedTeam}</p>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                if (await updateReferralStatus(r.id, 'Accepted')) {
                                  notify(`Referral ${r.id} acknowledged & accepted.`);
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-[#62D84E] text-[#002B3A] text-xs font-bold cursor-pointer"
                            >
                              Acknowledge
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </section>

              {/* Right: Overdue & SLA Attention Queue */}
              <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-5 sm:p-6 sn-card-shadow flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-[#ff8f8c]" />
                      SLA &amp; Escalation Priority ({overdueCases.length} overdue)
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSearchParams({ tab: 'escalations' })}
                      className="text-xs font-bold text-[#ff8f8c] hover:underline cursor-pointer"
                    >
                      Open Escalations →
                    </button>
                  </div>
                  {overdueCases.length === 0 ? (
                    <p className="text-xs text-[#9ec5d1] py-4">
                      No overdue recovery tasks at this time.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {overdueCases.map((c) => (
                        <div
                          key={c.id}
                          className="p-3.5 rounded-xl bg-[#D9534F]/15 border border-[#D9534F]/35 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div>
                            <p className="text-xs sm:text-sm font-bold text-white">
                              {c.id} ({c.studentRef}) • {c.currentDepartment}
                            </p>
                            <p className="text-xs text-[#b6d0da]">
                              Due {c.dueDate} • {c.nextAction}
                            </p>
                          </div>
                          {!c.escalated ? (
                            <button
                              type="button"
                              onClick={async () => {
                                if (await escalateCase(c.id)) {
                                  notify(`Case ${c.id} escalated for priority SLA follow-up.`);
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-[#D9534F] text-white text-xs font-bold cursor-pointer"
                            >
                              Escalate
                            </button>
                          ) : (
                            <StatusBadge status="Overdue" />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </div>

            {/* Active Case Journey Progress Snapshot */}
            <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-5 sm:p-6 sn-card-shadow space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-lg text-white">
                  Joined-Up Journey Progress Snapshot
                </h2>
                <button
                  type="button"
                  onClick={() => setSearchParams({ tab: 'cases' })}
                  className="text-xs sm:text-sm font-bold text-[#62D84E] hover:underline cursor-pointer"
                >
                  Open Shared Cases Table →
                </button>
              </div>
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {cases.map((c) => {
                  const done = c.timeline.filter((s) => s.completed).length;
                  const pct = Math.round((done / 10) * 100);
                  return (
                    <div
                      key={c.id}
                      className="p-4 rounded-xl bg-[#002633] border border-white/10 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-white">
                          {c.id} ({c.studentRef})
                        </span>
                        <StatusBadge status={c.status} />
                      </div>
                      <p className="text-xs text-[#9ec5d1]">
                        {c.originatingDepartment} → <strong className="text-white">{c.currentDepartment}</strong>
                      </p>
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-semibold">
                          <span className="text-[#9ec5d1]">Journey Progress</span>
                          <span className="text-[#62D84E]">{done} / 10 stages</span>
                        </div>
                        <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                          <div style={{ width: `${pct}%` }} className="h-full bg-[#62D84E]" />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCaseId(c.id);
                          setSearchParams({ tab: 'cases' });
                        }}
                        className="text-xs font-bold text-[#62D84E] hover:underline cursor-pointer"
                      >
                        Manage in Shared Cases →
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* SHARED CASES WORKSPACE */}
        {activeTab === 'cases' && (
          <>
            <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-5 sm:p-6 sn-card-shadow">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
                  <Layers className="w-5 h-5 text-[#7cc4ff]" />
                  Shared Case Management – All Authorized Departments
                </h2>
                <span className="text-xs text-[#9ec5d1]">
                  Click any row to inspect timeline, referrals, or record outcome
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-white/15 text-[11px] font-bold uppercase text-[#9ec5d1]">
                      <th className="py-2.5 pr-3">Case ID</th>
                      <th className="py-2.5 pr-3">Student Ref ID</th>
                      <th className="py-2.5 pr-3">Originating Dept</th>
                      <th className="py-2.5 pr-3">Current Dept</th>
                      <th className="py-2.5 pr-3">Assigned Staff</th>
                      <th className="py-2.5 pr-3">Case Status</th>
                      <th className="py-2.5 pr-3">Next Action</th>
                      <th className="py-2.5">Last Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {filteredCases.map((c) => {
                      const selected = activeCase?.id === c.id;
                      return (
                        <tr
                          key={c.id}
                          onClick={() => setSelectedCaseId(c.id)}
                          className={`cursor-pointer transition ${
                            selected ? 'bg-[#62D84E]/10' : 'hover:bg-white/5'
                          }`}
                        >
                          <td className="py-3 pr-3 font-bold text-white whitespace-nowrap">
                            {c.id}
                            {c.escalated && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#D9534F]/25 text-[#ff8f8c] text-[10px]">
                                Escalated
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-3 font-semibold text-[#7cc4ff]">{c.studentRef}</td>
                          <td className="py-3 pr-3 text-[#b6d0da]">{c.originatingDepartment}</td>
                          <td className="py-3 pr-3 font-medium text-white">{c.currentDepartment}</td>
                          <td className="py-3 pr-3" onClick={(e) => e.stopPropagation()}>
                            <select
                              value={c.assignedStaffId}
                              onChange={async (e) => {
                                const staff = staffPool.find((u) => u.studentOrStaffId === e.target.value);
                                if (staff) {
                                  if (await assignStaffToCase(c.id, staff.studentOrStaffId, staff.name)) {
                                    notify(`Assigned ${c.id} to ${staff.name}.`);
                                  }
                                }
                              }}
                              className="px-2 py-1 rounded-lg border border-white/20 bg-[#002633] text-white text-xs font-medium"
                            >
                              {staffPool.map((st) => (
                                <option key={st.id} value={st.studentOrStaffId}>
                                  {st.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 pr-3">
                            <StatusBadge status={c.status} />
                          </td>
                          <td className="py-3 pr-3 text-xs text-[#b6d0da] max-w-xs">{c.nextAction}</td>
                          <td className="py-3 text-xs text-[#9ec5d1] whitespace-nowrap">{c.lastUpdated}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Case Timeline + Quick Coordination */}
            {activeCase && (
              <div className="grid lg:grid-cols-12 gap-6 items-stretch">
                <div className="lg:col-span-7 flex flex-col gap-6">
                  <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-5 sm:p-6 sn-card-shadow space-y-4">
                    <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
                      <ArrowRightLeft className="w-5 h-5 text-[#62D84E]" />
                      Coordinate Referral ({activeCase.id} • {activeCase.studentRef})
                    </h2>
                    <form
                      onSubmit={handleCreateReferral}
                      className="grid sm:grid-cols-2 gap-3 bg-[#002633] p-4 rounded-xl border border-white/10"
                    >
                      <div>
                        <label className="block text-[11px] font-bold text-[#9ec5d1] uppercase mb-1">
                          Sending Department
                        </label>
                        <input
                          type="text"
                          disabled
                          value={activeCase.currentDepartment}
                          className="w-full px-3 py-2 rounded-lg border border-white/15 bg-[#001d27] text-slate-300 text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#9ec5d1] uppercase mb-1">
                          Receiving Department
                        </label>
                        <select
                          value={refReceivingDept}
                          onChange={(e) => {
                            const dept = e.target.value as Department;
                            setRefReceivingDept(dept);
                            setRefTeam(`${dept} Liaison Team`);
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-white/20 bg-[#043344] text-white text-xs font-semibold"
                        >
                          {referralDepartments.map((department) => (
                            <option key={department.id} value={department.name}>
                              {department.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#9ec5d1] uppercase mb-1">
                          Assigned Team
                        </label>
                        <input
                          type="text"
                          required
                          value={refTeam}
                          onChange={(e) => setRefTeam(e.target.value)}
                          placeholder="Receiving team"
                          className="w-full px-3 py-2 rounded-lg border border-white/20 bg-[#043344] text-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#9ec5d1] uppercase mb-1">
                          Coordination Summary
                        </label>
                        <input
                          type="text"
                          required
                          value={refReason}
                          onChange={(e) => setRefReason(e.target.value)}
                          placeholder="Reason for referral"
                          className="w-full px-3 py-2 rounded-lg border border-white/20 bg-[#043344] text-white text-xs"
                        />
                      </div>
                      <div className="sm:col-span-2 flex justify-end">
                        <button
                          type="submit"
                          disabled={referralDepartments.length === 0}
                          className="px-5 py-2 rounded-xl bg-[#62D84E] hover:bg-[#53c740] text-[#002B3A] text-xs font-bold cursor-pointer"
                        >
                          Create Department Referral →
                        </button>
                      </div>
                    </form>
                  </section>

                  <section className="flex-1 bg-[#043344]/95 rounded-2xl border border-white/15 p-5 sm:p-6 sn-card-shadow space-y-4 flex flex-col justify-between">
                    <div className="space-y-4">
                      <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
                        <ShieldCheck className="w-5 h-5 text-[#62D84E]" />
                        Verified Support Outcomes ({activeCase.id})
                      </h2>
                      <form
                        onSubmit={handleRecordOutcome}
                        className="p-4 rounded-xl bg-[#62D84E]/10 border border-[#62D84E]/30 space-y-2.5"
                      >
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            required
                            value={outcomeSummary}
                            onChange={(e) => setOutcomeSummary(e.target.value)}
                            placeholder="Record the verified support outcome"
                            className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border border-white/20 bg-[#002633] text-white text-xs"
                          />
                          <button
                            type="submit"
                            className="px-4 py-2 rounded-lg bg-[#62D84E] hover:bg-[#53c740] text-[#002B3A] text-xs font-bold cursor-pointer"
                          >
                            Record Verified Outcome ✓
                          </button>
                        </div>
                      </form>
                    </div>

                    <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9ec5d1]">
                      <span>
                        Active Referrals for Case:{' '}
                        <strong className="text-white">
                          {referrals.filter((r) => r.caseId === activeCase.id).length}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setSearchParams({ tab: 'referrals' })}
                        className="font-bold text-[#62D84E] hover:underline cursor-pointer"
                      >
                        Track Referral Acknowledgments →
                      </button>
                    </div>
                  </section>
                </div>

                <aside className="lg:col-span-5 bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow">
                  <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#62D84E]">
                        Complete Support Journey Timeline
                      </span>
                      <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
                        <Clock className="w-4 h-4 text-[#7cc4ff]" />
                        {activeCase.id}
                      </h2>
                    </div>
                    <StatusBadge status={activeCase.status} />
                  </div>
                  <CaseTimeline steps={activeCase.timeline} />
                  <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between text-xs text-[#9ec5d1]">
                    <span className="flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> {activeCase.studentRef}
                    </span>
                    <span>
                      Completed:{' '}
                      <strong className="text-[#62D84E]">
                        {activeCase.timeline.filter((s) => s.completed).length} / 10
                      </strong>
                    </span>
                  </div>
                </aside>
              </div>
            )}
            {activeCase && (
              <HandoffIntelligencePanel
                caseId={activeCase.id}
                tasks={activeCase.followUpTasks}
                departments={data.departments}
              />
            )}
          </>
        )}

        {/* TAB: DEPARTMENT REFERRALS */}
        {activeTab === 'referrals' && (
          <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-bold text-lg text-white">
                Department Referrals &amp; Acknowledgment Tracking
              </h2>
              <span className="text-xs font-semibold text-[#62D84E]">
                Acknowledged: {acknowledgedReferrals} / {referrals.length}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-white/15 text-[11px] font-bold uppercase text-[#9ec5d1]">
                    <th className="py-2.5 pr-3">Ref ID</th>
                    <th className="py-2.5 pr-3">Case &amp; Student Ref</th>
                    <th className="py-2.5 pr-3">Sending → Receiving</th>
                    <th className="py-2.5 pr-3">Assigned Team</th>
                    <th className="py-2.5 pr-3">Acknowledgment</th>
                    <th className="py-2.5 pr-3">Referral Status</th>
                    <th className="py-2.5 text-right">Update</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {referrals.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 pr-3 font-bold text-white">{r.id}</td>
                      <td className="py-3 pr-3 font-semibold text-[#7cc4ff]">
                        {r.caseId} ({r.studentRef})
                      </td>
                      <td className="py-3 pr-3 text-[#b6d0da]">
                        {r.sendingDepartment} → <strong className="text-white">{r.receivingDepartment}</strong>
                      </td>
                      <td className="py-3 pr-3 text-xs text-[#9ec5d1]">{r.assignedTeam}</td>
                      <td className="py-3 pr-3">
                        <StatusBadge status={r.acknowledgmentStatus} />
                      </td>
                      <td className="py-3 pr-3">
                        <StatusBadge status={r.referralStatus} />
                      </td>
                      <td className="py-3 text-right">
                        <select
                          value={r.referralStatus}
                          onChange={async (e) => {
                            const st = e.target.value as ReferralStatus;
                            if (await updateReferralStatus(r.id, st)) {
                              notify(`Referral ${r.id} updated to "${st}".`);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg border border-white/20 bg-[#002633] text-white text-xs font-semibold"
                        >
                          <option value="Awaiting Acknowledgment">Awaiting Acknowledgment</option>
                          <option value="Accepted">Accepted</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Completed">Completed</option>
                          <option value="Returned for Clarification">Returned for Clarification</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB: FOLLOW-UPS */}
        {activeTab === 'followups' && (
          <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-[#62D84E]" />
                Cross-Department Follow-up Task Assignment
              </h2>
              <span className="text-xs text-[#9ec5d1]">
                Assign, complete, or remove follow-up tasks across recovery cases
              </span>
            </div>

            {activeCase && (
              <form
                onSubmit={handleAssignTask}
                className="grid sm:grid-cols-4 lg:grid-cols-8 gap-2.5 items-end bg-[#002633] p-4 rounded-xl border border-white/10"
              >
                <div>
                  <label className="block text-[11px] font-bold text-[#9ec5d1] mb-1">Target Case</label>
                  <select
                    value={activeCase.id}
                    onChange={(e) => setSelectedCaseId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-white/20 bg-[#043344] text-white text-xs font-semibold"
                  >
                    {cases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.id} ({c.studentRef})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-[#9ec5d1] mb-1">Task Title</label>
                  <input
                    type="text"
                    required
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="e.g., Verify joined-up care session"
                    className="w-full px-3 py-2 rounded-lg border border-white/20 bg-[#043344] text-white placeholder-slate-400 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#9ec5d1] mb-1">Assignee</label>
                  <select
                    value={taskAssignee}
                    disabled={staffPool.length === 0}
                    onChange={(e) => setTaskAssignee(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-white/20 bg-[#043344] text-white text-xs"
                  >
                    {staffPool.map((staff) => (
                      <option key={staff.id} value={staff.name}>
                        {staff.name}
                      </option>
                    ))}
                  </select>
                  {staffPool.length === 0 && (
                    <p className="mt-1 text-[10px] text-[#ffc368]">
                      No active staff accounts are available to assign.
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#9ec5d1] mb-1">Due Date</label>
                  <input
                    type="date"
                    min={new Date().toISOString().slice(0, 10)}
                    value={taskDueDate}
                    onChange={(e) => setTaskDueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-white/20 bg-[#043344] text-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#9ec5d1] mb-1">
                    Owning Department
                  </label>
                  <select
                    value={taskDepartmentId}
                    onChange={(e) => setTaskDepartmentId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-white/20 bg-[#043344] text-white text-xs"
                  >
                    <option value="">Not specified</option>
                    {data.departments.map((department) => (
                      <option key={department.id} value={department.id}>
                        {department.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#9ec5d1] mb-1">
                    Depends On
                  </label>
                  <select
                    value={taskDependencyId}
                    onChange={(e) => setTaskDependencyId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-white/20 bg-[#043344] text-white text-xs"
                  >
                    <option value="">No prerequisite</option>
                    {activeCase.followUpTasks.map((task) => (
                      <option key={task.id} value={task.id}>
                        {task.title}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={staffPool.length === 0}
                  className="py-2 px-3 rounded-lg bg-[#62D84E] hover:bg-[#53c740] text-[#002B3A] text-xs font-bold cursor-pointer"
                >
                  Assign Task
                </button>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-white/15 text-[11px] font-bold uppercase text-[#9ec5d1]">
                    <th className="py-2.5 pr-3">Case &amp; Student Ref</th>
                    <th className="py-2.5 pr-3">Follow-up Task</th>
                    <th className="py-2.5 pr-3">Assigned To</th>
                    <th className="py-2.5 pr-3">Due Date</th>
                    <th className="py-2.5 pr-3">Status</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {cases.flatMap((c) =>
                    c.followUpTasks.map((t) => (
                      <tr key={t.id} className="hover:bg-white/5">
                        <td className="py-3 pr-3 font-bold text-white whitespace-nowrap">
                          {c.id} <span className="text-[#7cc4ff] font-semibold">({c.studentRef})</span>
                        </td>
                        <td className="py-3 pr-3 font-medium text-[#b6d0da]">{t.title}</td>
                        <td className="py-3 pr-3 text-[#9ec5d1]">{t.assignedTo}</td>
                        <td className="py-3 pr-3 text-[#9ec5d1] whitespace-nowrap">{t.dueDate}</td>
                        <td className="py-3 pr-3">
                          <StatusBadge status={t.completed ? 'Completed' : 'In Progress'} />
                        </td>
                        <td className="py-3 text-right whitespace-nowrap space-x-2">
                          {!t.completed && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (await completeFollowUpTask(c.id, t.id, false)) {
                                  notify(`Follow-up task completed on ${c.id}.`);
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#62D84E] hover:bg-[#53c740] text-[#002B3A] text-xs font-bold cursor-pointer"
                            >
                              Complete
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              if (await removeFollowUpTask(c.id, t.id)) {
                                notify(`Removed follow-up task "${t.title}" from ${c.id}.`);
                              }
                            }}
                            title="Remove task"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#D9534F]/45 text-[#ff8f8c] hover:bg-[#D9534F]/20 text-xs font-bold cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Remove
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB: ESCALATIONS */}
        {activeTab === 'escalations' && (
          <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-4">
            <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-[#ff8f8c]" />
              Overdue Cases &amp; Escalation Queue ({overdueCases.length} overdue, {escalatedCases.length} escalated)
            </h2>
            <div className="space-y-3">
              {cases.map((c) => (
                <div
                  key={c.id}
                  className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                    c.isOverdue || c.escalated
                      ? 'bg-[#D9534F]/15 border-[#D9534F]/35'
                      : 'bg-[#002633] border-white/10'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-white">
                        {c.id} ({c.studentRef})
                      </span>
                      <StatusBadge status={c.status} />
                      {c.isOverdue && <StatusBadge status="Overdue" />}
                    </div>
                    <p className="text-xs text-[#b6d0da] mt-1">
                      {c.currentDepartment} • Due: {c.dueDate} • {c.nextAction}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        if (await addStudentUpdate(
                          c.id,
                          'Friendly reminder: Your university support team is ready whenever you want to connect.'
                        )) notify(`Reminder sent on ${c.id}.`);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-[#7cc4ff]/40 text-xs font-bold text-[#7cc4ff] hover:bg-[#1769AA]/20 cursor-pointer inline-flex items-center gap-1"
                    >
                      <BellRing className="w-3.5 h-3.5" /> Send Reminder
                    </button>
                    {!c.escalated && c.status !== 'Support Confirmed' && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (await escalateCase(c.id)) {
                            notify(`Case ${c.id} escalated for priority SLA review.`);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#D9534F] text-white text-xs font-bold cursor-pointer"
                      >
                        Escalate Case
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* TAB: ANALYTICS */}
        {activeTab === 'analytics' && (
          <section className="grid md:grid-cols-3 gap-6">
            <div className="bg-[#043344]/95 rounded-2xl p-6 border border-white/15 sn-card-shadow">
              <BarChart3 className="w-6 h-6 text-[#62D84E] mb-2" />
              <p className="text-xs font-bold uppercase text-[#9ec5d1]">Referral Acknowledgment Rate</p>
              <p className="font-display text-3xl font-extrabold text-white mt-2">
                {referrals.length > 0 ? Math.round((acknowledgedReferrals / referrals.length) * 100) : 0}%
              </p>
              <p className="text-xs text-[#b6d0da] mt-1">
                {acknowledgedReferrals} of {referrals.length} referrals acknowledged
              </p>
            </div>
            <div className="bg-[#043344]/95 rounded-2xl p-6 border border-white/15 sn-card-shadow">
              <ShieldCheck className="w-6 h-6 text-[#7cc4ff] mb-2" />
              <p className="text-xs font-bold uppercase text-[#9ec5d1]">Verified Outcome Rate</p>
              <p className="font-display text-3xl font-extrabold text-[#62D84E] mt-2">
                {cases.length > 0
                  ? Math.round(
                      (cases.filter((c) => c.status === 'Support Confirmed').length / cases.length) *
                        100
                    )
                  : 0}
                %
              </p>
              <p className="text-xs text-[#b6d0da] mt-1">Confirmed support delivery across cases</p>
            </div>
            <div className="bg-[#043344]/95 rounded-2xl p-6 border border-white/15 sn-card-shadow">
              <AlertTriangle className="w-6 h-6 text-[#ffc368] mb-2" />
              <p className="text-xs font-bold uppercase text-[#9ec5d1]">Cases Requiring Attention</p>
              <p className="font-display text-3xl font-extrabold text-[#ffc368] mt-2">
                {overdueCases.length + awaitingAckCount}
              </p>
              <p className="text-xs text-[#b6d0da] mt-1">Overdue tasks + unacknowledged referrals</p>
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
