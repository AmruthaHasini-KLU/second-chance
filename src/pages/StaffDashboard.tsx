import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowRightLeft,
  Briefcase,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  EyeOff,
  Filter,
  History,
  MessageSquare,
  PhoneCall,
  Search,
  Send,
  UserCheck,
  X,
} from 'lucide-react';
import { AppShellHeader } from '../components/AppShellHeader';
import { CaseTimeline } from '../components/CaseTimeline';
import { HandoffIntelligencePanel } from '../components/HandoffIntelligencePanel';
import { StatusBadge } from '../components/StatusBadge';
import { usePlatform } from '../context/PlatformContext';
import { Department, RecoveryCaseStatus, ReferralStatus } from '../types';

export const StaffDashboard: React.FC = () => {
  const {
    data,
    currentUser,
    addInternalNote,
    addStudentUpdate,
    completeFollowUpTask,
    updateCaseStatus,
    updateAppointmentStatus,
    recordSupportOutcome,
    createReferral,
    updateReferralStatus,
  } = usePlatform();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab') ?? 'home';
  const activeTab = (
    ['home', 'cases', 'appointments', 'followups', 'referrals', 'support'].includes(rawTab)
      ? rawTab
      : 'home'
  ) as 'home' | 'cases' | 'appointments' | 'followups' | 'referrals' | 'support';

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [openCaseId, setOpenCaseId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'actions' | 'notes' | 'timeline'>('actions');

  const [internalNoteText, setInternalNoteText] = useState('');
  const [studentMsgText, setStudentMsgText] = useState('');
  const [handoffDept, setHandoffDept] = useState<Department>('Academic Support');
  const [handoffReason, setHandoffReason] = useState('');
  const [toast, setToast] = useState('');

  const notifyToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  const myCases = data.recoveryCases;
  const myAppointments = data.appointments;
  const myReferrals = data.referrals;

  const TODAY = new Date().toISOString().slice(0, 10);
  const todaysAppointments = useMemo(
    () => myAppointments.filter((a) => a.date === TODAY),
    [myAppointments]
  );
  const upcomingAppointments = useMemo(
    () => myAppointments.filter((a) => a.date > TODAY && (a.status === 'Confirmed' || a.status === 'Rescheduled')),
    [myAppointments]
  );
  const missedAppointments = useMemo(
    () => myAppointments.filter((a) => a.status === 'Missed'),
    [myAppointments]
  );
  const callbackRequests = useMemo(
    () => myCases.filter((c) => c.status === 'Callback Requested'),
    [myCases]
  );
  const pendingTasks = useMemo(
    () =>
      myCases.flatMap((c) =>
        c.followUpTasks
          .filter((t) => !t.completed)
          .map((t) => ({ ...t, caseId: c.id, studentRef: c.studentRef, dept: c.currentDepartment }))
      ),
    [myCases]
  );

  const filteredCases = useMemo(() => {
    return myCases.filter((c) => {
      const matchesStatus = statusFilter === 'ALL' || c.status === statusFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        c.id.toLowerCase().includes(q) ||
        c.studentRef.toLowerCase().includes(q) ||
        c.studentName.toLowerCase().includes(q) ||
        c.currentDepartment.toLowerCase().includes(q) ||
        c.nextAction.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [myCases, statusFilter, searchQuery]);

  const activeCase = useMemo(
    () => (openCaseId ? myCases.find((c) => c.id === openCaseId) ?? null : null),
    [myCases, openCaseId]
  );

  const activeAppointment = useMemo(
    () => (activeCase ? myAppointments.find((a) => a.id === activeCase.appointmentId) : undefined),
    [myAppointments, activeCase]
  );

  const authorizedStudentHistory = useMemo(() => {
    if (!activeCase) return [];
    return myAppointments.filter((a) => a.studentId === activeCase.studentId);
  }, [myAppointments, activeCase]);

  const openCaseModal = (caseId: string) => {
    setOpenCaseId(caseId);
    setDrawerTab('actions');
  };

  return (
    <div className="min-h-screen flex flex-col sn-hero-gradient text-white">
      <AppShellHeader onSearch={setSearchQuery} />

      <main className="flex-1 max-w-[1380px] w-full mx-auto px-4 sm:px-6 py-7 space-y-6">
        {/* Staff Workspace Banner */}
        <section className="rounded-2xl bg-[#043344]/95 border border-white/15 text-white p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sn-card-shadow">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#62D84E]">
              <Briefcase className="w-3.5 h-3.5" />
              Support Staff Workspace • {currentUser?.name} ({currentUser?.department})
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold mt-1">
              {activeTab === 'home' && 'Advisor Operations & Recovery Overview'}
              {activeTab === 'cases' && 'My Assigned Recovery Cases'}
              {activeTab === 'appointments' && "Today's, Upcoming & Missed Appointments"}
              {activeTab === 'followups' && 'Follow-up Tasks & Callback Requests'}
              {activeTab === 'referrals' && 'Department Referrals & Handoffs'}
              {activeTab === 'support' && 'Authorized Student Support History'}
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['home', 'Overview'],
                ['cases', 'My Cases'],
                ['appointments', 'Appointments'],
                ['followups', 'Follow-ups'],
                ['referrals', 'Referrals'],
                ['support', 'Student Support'],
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
          <div className="rounded-xl bg-[#62D84E]/15 border border-[#62D84E]/40 px-4 py-3 text-sm font-semibold text-[#62D84E] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {toast}
          </div>
        )}

        {/* SUMMARY METRICS */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {[
            { label: 'My Assigned Cases', value: myCases.length, accent: 'text-white' },
            { label: "Today's Appointments", value: todaysAppointments.length, accent: 'text-[#7cc4ff]' },
            { label: 'Upcoming Sessions', value: upcomingAppointments.length, accent: 'text-[#62D84E]' },
            { label: 'Missed Sessions', value: missedAppointments.length, accent: 'text-[#ff8f8c]' },
            { label: 'Pending Follow-ups', value: pendingTasks.length, accent: 'text-[#ffc368]' },
            { label: 'Callback Requests', value: callbackRequests.length, accent: 'text-[#5ce8dc]' },
          ].map((card) => (
            <div key={card.label} className="bg-[#043344]/95 rounded-2xl p-4 border border-white/15 sn-card-shadow">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#9ec5d1]">{card.label}</p>
              <p className={`font-display text-2xl sm:text-3xl font-extrabold mt-1.5 ${card.accent}`}>
                {card.value}
              </p>
            </div>
          ))}
        </section>

        {/* OVERVIEW: BALANCED 2-COL SCHEDULE & CALLBACKS */}
        {activeTab === 'home' && (
          <div className="grid lg:grid-cols-2 gap-6 items-stretch">
            <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-5 sm:p-6 sn-card-shadow flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#7cc4ff]" />
                    Today&apos;s Appointments ({TODAY})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSearchParams({ tab: 'appointments' })}
                    className="text-xs font-bold text-[#62D84E] hover:underline cursor-pointer"
                  >
                    View All →
                  </button>
                </div>
                {todaysAppointments.length === 0 ? (
                  <p className="text-xs text-[#9ec5d1] py-4">No appointments scheduled for today.</p>
                ) : (
                  <div className="space-y-2.5">
                    {todaysAppointments.map((apt) => (
                      <div
                        key={apt.id}
                        className="p-3.5 rounded-xl bg-[#002633] border border-white/10 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-xs sm:text-sm font-bold text-white">
                            {apt.studentName} ({apt.studentRef}) • {apt.timeSlot}
                          </p>
                          <p className="text-xs text-[#9ec5d1]">
                            {apt.department} • {apt.type}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={apt.status} />
                          {apt.status === 'Confirmed' && (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (await updateAppointmentStatus(apt.id, 'Completed')) {
                                    notifyToast(`Appointment ${apt.id} marked Completed.`);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[#62D84E] text-[#002B3A] text-[11px] font-bold cursor-pointer"
                              >
                                Completed
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (await updateAppointmentStatus(apt.id, 'Missed')) {
                                    notifyToast(`Appointment ${apt.id} marked Missed.`);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[#E89B32]/20 border border-[#E89B32]/35 text-[#ffc368] text-[11px] font-bold cursor-pointer"
                              >
                                Mark Missed
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-5 sm:p-6 sn-card-shadow flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
                    <PhoneCall className="w-4 h-4 text-[#62D84E]" />
                    Pending Follow-ups &amp; Callback Requests
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSearchParams({ tab: 'followups' })}
                    className="text-xs font-bold text-[#62D84E] hover:underline cursor-pointer"
                  >
                    Open Queue →
                  </button>
                </div>
                {pendingTasks.length === 0 ? (
                  <p className="text-xs text-[#9ec5d1] py-4">No pending follow-up tasks.</p>
                ) : (
                  <div className="space-y-2.5">
                    {pendingTasks.slice(0, 3).map((t) => (
                      <div
                        key={t.id}
                        className="p-3.5 rounded-xl bg-[#002633] border border-white/10 flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-xs sm:text-sm font-bold text-white">{t.title}</p>
                          <p className="text-xs text-[#9ec5d1]">
                            {t.caseId} ({t.studentRef}) • Due {t.dueDate}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            if (await completeFollowUpTask(t.caseId, t.id, true)) {
                              notifyToast(`Support provided and task completed on ${t.caseId}.`);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#62D84E] text-[#002B3A] text-xs font-bold cursor-pointer shrink-0"
                        >
                          Record Support
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* FULL-WIDTH ASSIGNED CASES TABLE */}
        {(activeTab === 'home' || activeTab === 'cases') && (
          <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-5 sm:p-6 sn-card-shadow space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg text-white">
                  My Assigned Recovery Cases ({filteredCases.length})
                </h2>
                <p className="text-xs text-[#9ec5d1]">
                  Click <strong className="text-white">Manage Case</strong> on any row to add internal notes, send student messages, complete tasks, or refer departments.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#9ec5d1] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search case, student, dept..."
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-white/20 bg-[#002633] text-white placeholder-slate-400 text-xs w-48"
                  />
                </div>
                <div className="relative">
                  <Filter className="w-3.5 h-3.5 text-[#9ec5d1] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="pl-7 pr-3 py-1.5 rounded-lg border border-white/20 bg-[#002633] text-white text-xs"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="Student Notified">Student Notified</option>
                    <option value="Rescheduled">Rescheduled</option>
                    <option value="Callback Requested">Callback Requested</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Follow-up Completed">Follow-up Completed</option>
                    <option value="Referred">Referred</option>
                    <option value="Support Confirmed">Support Confirmed</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-white/15 text-[11px] font-bold uppercase text-[#9ec5d1]">
                    <th className="py-3 pr-3">Case ID</th>
                    <th className="py-3 pr-3">Student</th>
                    <th className="py-3 pr-3">Department</th>
                    <th className="py-3 pr-3">Status</th>
                    <th className="py-3 pr-3">Assigned Date</th>
                    <th className="py-3 pr-3">Next Action</th>
                    <th className="py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {filteredCases.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[#9ec5d1]">
                        No assigned cases match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    filteredCases.map((c) => (
                      <tr key={c.id} className="hover:bg-white/5 transition">
                        <td className="py-3.5 pr-3 font-bold text-white whitespace-nowrap">{c.id}</td>
                        <td className="py-3.5 pr-3 font-medium text-[#7cc4ff] whitespace-nowrap">
                          {c.studentName} <span className="text-[#9ec5d1]">({c.studentRef})</span>
                        </td>
                        <td className="py-3.5 pr-3 text-[#b6d0da]">{c.currentDepartment}</td>
                        <td className="py-3.5 pr-3">
                          <StatusBadge status={c.status} />
                        </td>
                        <td className="py-3.5 pr-3 text-xs text-[#9ec5d1] whitespace-nowrap">{c.assignedDate}</td>
                        <td className="py-3.5 pr-3 text-xs text-[#b6d0da] max-w-xs">{c.nextAction}</td>
                        <td className="py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openCaseModal(c.id)}
                            className="px-3.5 py-1.5 rounded-lg bg-[#62D84E] hover:bg-[#53c740] text-[#002B3A] text-xs font-bold transition cursor-pointer"
                          >
                            Manage Case →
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

        {/* TAB: APPOINTMENTS */}
        {activeTab === 'appointments' && (
          <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-4">
            <h2 className="font-display font-bold text-lg text-white">
              Authorized Department &amp; Advisor Appointments
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-white/15 text-xs font-bold text-[#9ec5d1]">
                    <th className="py-2.5 pr-3">ID</th>
                    <th className="py-2.5 pr-3">Student</th>
                    <th className="py-2.5 pr-3">Department</th>
                    <th className="py-2.5 pr-3">Date &amp; Time</th>
                    <th className="py-2.5 pr-3">Mode</th>
                    <th className="py-2.5 pr-3">Status</th>
                    <th className="py-2.5 text-right">Staff Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {myAppointments.map((apt) => (
                    <tr key={apt.id}>
                      <td className="py-3 pr-3 font-bold text-[#7cc4ff]">{apt.id}</td>
                      <td className="py-3 pr-3 font-medium text-white">
                        {apt.studentName} ({apt.studentRef})
                      </td>
                      <td className="py-3 pr-3 text-[#b6d0da]">{apt.department}</td>
                      <td className="py-3 pr-3 text-[#b6d0da]">
                        {apt.date} • {apt.timeSlot}
                      </td>
                      <td className="py-3 pr-3 text-[#b6d0da]">{apt.type}</td>
                      <td className="py-3 pr-3">
                        <StatusBadge status={apt.status} />
                      </td>
                      <td className="py-3 text-right space-x-2">
                        {apt.status === 'Confirmed' && (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                if (await updateAppointmentStatus(apt.id, 'Completed')) {
                                  notifyToast(`${apt.id} marked Completed.`);
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#62D84E] text-[#002B3A] text-xs font-bold cursor-pointer"
                            >
                              Mark Completed
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (await updateAppointmentStatus(apt.id, 'Missed')) {
                                  notifyToast(`${apt.id} marked Missed.`);
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#E89B32]/20 border border-[#E89B32]/35 text-[#ffc368] text-xs font-bold cursor-pointer"
                            >
                              Mark Missed
                            </button>
                          </>
                        )}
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
          <div className="grid lg:grid-cols-2 gap-6">
            <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-4">
              <h2 className="font-display font-bold text-lg text-white">Pending Follow-up Tasks</h2>
              {pendingTasks.length === 0 ? (
                <p className="text-sm text-[#9ec5d1]">All assigned follow-up tasks are complete.</p>
              ) : (
                <div className="space-y-3">
                  {pendingTasks.map((t) => (
                    <div
                      key={t.id}
                      className="p-4 rounded-xl bg-[#002633] border border-white/10 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-bold text-white">{t.title}</p>
                        <p className="text-xs text-[#9ec5d1]">
                          {t.caseId} ({t.studentRef}) • {t.dept} • Due {t.dueDate}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          if (await completeFollowUpTask(t.caseId, t.id, true)) {
                            notifyToast(`Task completed and support recorded for ${t.caseId}.`);
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-[#62D84E] text-[#002B3A] text-xs font-bold cursor-pointer"
                      >
                        Complete Task
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-4">
              <h2 className="font-display font-bold text-lg text-white">Student Callback Requests</h2>
              {callbackRequests.length === 0 ? (
                <p className="text-sm text-[#9ec5d1]">No active callback requests right now.</p>
              ) : (
                <div className="space-y-3">
                  {callbackRequests.map((c) => (
                    <div key={c.id} className="p-4 rounded-xl bg-[#002633] border border-white/10 space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-bold text-white">
                          {c.id} • {c.studentName}
                        </span>
                        <StatusBadge status={c.status} />
                      </div>
                      <p className="text-xs text-[#b6d0da]">
                        Preferred: {c.callbackPreference?.preferredTime} via {c.callbackPreference?.contactMethod}
                      </p>
                      <button
                        type="button"
                        onClick={async () => {
                          if (await recordSupportOutcome(c.id, `Callback completed by ${currentUser?.name}.`)) {
                            notifyToast(`Callback completed and support confirmed for ${c.id}.`);
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-[#62D84E] text-[#002B3A] text-xs font-bold cursor-pointer"
                      >
                        Mark Callback Completed
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB: REFERRALS */}
        {activeTab === 'referrals' && (
          <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-4">
            <h2 className="font-display font-bold text-lg text-white">
              Department Referrals Involving {currentUser?.department}
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-white/15 text-xs font-bold text-[#9ec5d1]">
                    <th className="py-2.5 pr-3">Ref ID</th>
                    <th className="py-2.5 pr-3">Case</th>
                    <th className="py-2.5 pr-3">Sending → Receiving</th>
                    <th className="py-2.5 pr-3">Acknowledgment</th>
                    <th className="py-2.5 pr-3">Status</th>
                    <th className="py-2.5 text-right">Update Progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {myReferrals.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 pr-3 font-bold text-white">{r.id}</td>
                      <td className="py-3 pr-3 font-semibold text-[#7cc4ff]">{r.caseId}</td>
                      <td className="py-3 pr-3 text-[#b6d0da]">
                        {r.sendingDepartment} → <strong className="text-white">{r.receivingDepartment}</strong>
                      </td>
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
                            if (await updateReferralStatus(r.id, e.target.value as ReferralStatus)) {
                              notifyToast(`Referral ${r.id} updated to ${e.target.value}.`);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg border border-white/20 text-xs bg-[#002633] text-white"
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

        {/* TAB: STUDENT SUPPORT */}
        {activeTab === 'support' && (
          <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-4">
            <h2 className="font-display font-bold text-lg text-white">
              Authorized Student Support Records
            </h2>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {myCases.map((c) => (
                <div key={c.id} className="p-4 rounded-xl bg-[#002633] border border-white/10 space-y-2.5">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-sm text-white">
                      {c.studentName} ({c.studentRef})
                    </span>
                    <StatusBadge status={c.status} />
                  </div>
                  <p className="text-xs text-[#9ec5d1]">
                    {c.currentDepartment} • {c.id}
                  </p>
                  <p className="text-xs text-[#b6d0da]">{c.nextAction}</p>
                  <button
                    type="button"
                    onClick={() => openCaseModal(c.id)}
                    className="text-xs font-bold text-[#62D84E] hover:underline cursor-pointer"
                  >
                    Manage Case →
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* SLIDE-OVER CASE WORKBENCH (Dark Teal Theme) */}
      {activeCase && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-2xl bg-[#032D3D] text-white h-full overflow-y-auto shadow-2xl border-l border-white/15 flex flex-col">
            <div className="sticky top-0 z-10 bg-[#00222e] text-white px-6 py-4 flex items-start justify-between gap-4 border-b border-white/10">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#62D84E]">
                  {activeCase.id} • {activeCase.studentName} ({activeCase.studentRef})
                </span>
                <h2 className="font-display font-extrabold text-lg sm:text-xl mt-0.5">
                  {activeCase.currentDepartment} Case Workbench
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setOpenCaseId(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-200 cursor-pointer"
                aria-label="Close case workbench"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-3 bg-[#002633] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-2">
                {(
                  [
                    ['actions', 'Tasks & Referral'],
                    ['notes', 'Notes & Messages'],
                    ['timeline', 'History & Timeline'],
                  ] as const
                ).map(([tKey, tLabel]) => (
                  <button
                    key={tKey}
                    type="button"
                    onClick={() => setDrawerTab(tKey)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                      drawerTab === tKey
                        ? 'bg-[#62D84E] text-[#002B3A]'
                        : 'bg-[#043344] border border-white/15 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    {tLabel}
                  </button>
                ))}
              </div>
              <StatusBadge status={activeCase.status} />
            </div>

            <div className="p-6 space-y-5 flex-1">
              {drawerTab === 'actions' && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-[#002633] border border-white/10">
                    <div>
                      <p className="text-[11px] font-bold uppercase text-[#9ec5d1]">Update Case Status</p>
                      <p className="text-xs text-white mt-0.5">{activeCase.nextAction}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={activeCase.status}
                        onChange={async (e) => {
                          if (await updateCaseStatus(activeCase.id, e.target.value as RecoveryCaseStatus)) {
                            notifyToast(`Case ${activeCase.id} updated to ${e.target.value}.`);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg border border-white/20 text-xs font-bold bg-[#043344] text-white"
                      >
                        <option value="Case Created">Case Created</option>
                        <option value="Student Notified">Student Notified</option>
                        <option value="Rescheduled">Rescheduled</option>
                        <option value="Callback Requested">Callback Requested</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Follow-up Completed">Follow-up Completed</option>
                        <option value="Support Confirmed">Support Confirmed</option>
                      </select>
                      {activeCase.status !== 'Support Confirmed' && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (await recordSupportOutcome(
                              activeCase.id,
                              `Support successfully provided by ${currentUser?.name}.`
                            )) notifyToast(`Support confirmed for ${activeCase.id}.`);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#62D84E] text-[#002B3A] text-xs font-bold hover:bg-[#53c740] cursor-pointer"
                        >
                          Confirm Support Provided
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3 text-xs bg-[#002633] p-4 rounded-xl border border-white/10">
                    <div>
                      <p className="font-bold text-[#9ec5d1] uppercase">Originating Appointment</p>
                      <p className="font-semibold text-white mt-1">
                        {activeAppointment?.id} • {activeCase.originatingDepartment}
                      </p>
                      <p className="text-[#9ec5d1]">
                        {activeAppointment?.date} ({activeAppointment?.timeSlot})
                      </p>
                    </div>
                    <div>
                      <p className="font-bold text-[#9ec5d1] uppercase">Student Request</p>
                      <p className="font-semibold text-[#62D84E] mt-1">
                        {activeCase.reconnectionChoice ?? 'Awaiting student response'}
                      </p>
                      {activeCase.callbackPreference && (
                        <p className="text-[#b6d0da]">
                          {activeCase.callbackPreference.contactMethod} •{' '}
                          {activeCase.callbackPreference.preferredTime}
                        </p>
                      )}
                      {activeCase.rescheduledAppointmentId && (
                        <p className="text-[#b6d0da]">Rescheduled: {activeCase.rescheduledAppointmentId}</p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#9ec5d1] flex items-center gap-1.5">
                      <ClipboardCheck className="w-4 h-4 text-[#62D84E]" />
                      Follow-up Tasks
                    </h3>
                    {activeCase.followUpTasks.map((task) => (
                      <div
                        key={task.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-[#002633] border border-white/10"
                      >
                        <div>
                          <p
                            className={`text-xs font-semibold ${
                              task.completed ? 'line-through text-slate-400' : 'text-white'
                            }`}
                          >
                            {task.title}
                          </p>
                          <p className="text-[11px] text-[#9ec5d1]">
                            Assigned: {task.assignedTo} • Due: {task.dueDate}
                          </p>
                        </div>
                        {!task.completed ? (
                          <button
                            type="button"
                            onClick={async () => {
                              if (await completeFollowUpTask(activeCase.id, task.id, true)) {
                                notifyToast(`Task completed and support recorded for ${activeCase.id}.`);
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[#62D84E] text-[#002B3A] text-[11px] font-bold cursor-pointer"
                          >
                            Complete &amp; Record Support
                          </button>
                        ) : (
                          <span className="text-[11px] font-bold text-[#62D84E] flex items-center gap-1">
                            <UserCheck className="w-3.5 h-3.5" /> Done ({task.completedAt})
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const referral = await createReferral({
                        caseId: activeCase.id,
                        receivingDepartment: handoffDept,
                        assignedTeam: `${handoffDept} Liaison Team`,
                        reason:
                          handoffReason.trim() ||
                          `Referred from ${activeCase.currentDepartment} to ${handoffDept}.`,
                      });
                      if (!referral) return;
                      setHandoffReason('');
                      notifyToast(`Case ${activeCase.id} referred to ${handoffDept}.`);
                    }}
                    className="rounded-xl bg-[#002633] p-4 border border-white/10 space-y-3"
                  >
                    <p className="text-xs font-bold text-white flex items-center gap-1.5">
                      <ArrowRightLeft className="w-4 h-4 text-[#7cc4ff]" />
                      Refer Case to Another Department
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <select
                        value={handoffDept}
                        onChange={(e) => setHandoffDept(e.target.value as Department)}
                        className="px-3 py-2 rounded-lg border border-white/20 bg-[#043344] text-white text-xs font-medium"
                      >
                        {data.departments.filter((department) => department.active).map((department) => (
                          <option key={department.id} value={department.name}>
                            {department.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={handoffReason}
                        onChange={(e) => setHandoffReason(e.target.value)}
                        placeholder="Referral context..."
                        className="flex-1 min-w-[180px] px-3 py-2 rounded-lg border border-white/20 bg-[#043344] text-white placeholder-slate-400 text-xs"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-lg bg-[#62D84E] text-[#002B3A] text-xs font-bold cursor-pointer"
                      >
                        Send Referral
                      </button>
                    </div>
                  </form>
                  <HandoffIntelligencePanel
                    caseId={activeCase.id}
                    tasks={activeCase.followUpTasks}
                    departments={data.departments}
                  />
                </>
              )}

              {drawerTab === 'notes' && (
                <div className="space-y-5">
                  <div className="rounded-xl bg-[#E89B32]/10 border border-[#E89B32]/35 p-4 space-y-3">
                    <span className="text-xs font-bold text-[#ffc368] flex items-center gap-1.5">
                      <EyeOff className="w-4 h-4" /> Internal Case Notes (Staff Only — Hidden from Student)
                    </span>
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {activeCase.internalStaffNotes.map((n) => (
                        <div key={n.id} className="text-xs bg-[#002633] p-3 rounded-lg border border-white/10">
                          <p className="font-semibold text-white">{n.note}</p>
                          <p className="text-[11px] text-[#9ec5d1] mt-1">
                            {n.author} • {n.date}
                          </p>
                        </div>
                      ))}
                    </div>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!internalNoteText.trim()) return;
                        if (!await addInternalNote(activeCase.id, internalNoteText.trim())) return;
                        setInternalNoteText('');
                        notifyToast('Internal note saved (hidden from student).');
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={internalNoteText}
                        onChange={(e) => setInternalNoteText(e.target.value)}
                        placeholder="Add private staff note..."
                        className="flex-1 px-3 py-2 rounded-lg border border-white/20 bg-[#002633] text-white placeholder-slate-400 text-xs"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-lg bg-[#E89B32] text-[#002B3A] text-xs font-bold cursor-pointer"
                      >
                        Save Note
                      </button>
                    </form>
                  </div>

                  <div className="rounded-xl bg-[#62D84E]/10 border border-[#62D84E]/30 p-4 space-y-3">
                    <span className="text-xs font-bold text-[#62D84E] flex items-center gap-1.5">
                      <MessageSquare className="w-4 h-4" /> Student-Visible Updates
                    </span>
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {activeCase.studentVisibleUpdates.map((u) => (
                        <div key={u.id} className="text-xs bg-[#002633] p-3 rounded-lg border border-white/10">
                          <p className="text-white">{u.message}</p>
                          <p className="text-[11px] text-[#9ec5d1] mt-1">
                            {u.author} • {u.date}
                          </p>
                        </div>
                      ))}
                    </div>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!studentMsgText.trim()) return;
                        if (!await addStudentUpdate(activeCase.id, studentMsgText.trim())) return;
                        setStudentMsgText('');
                        notifyToast('Supportive message sent to student.');
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={studentMsgText}
                        onChange={(e) => setStudentMsgText(e.target.value)}
                        placeholder="Send supportive message to student..."
                        className="flex-1 px-3 py-2 rounded-lg border border-white/20 bg-[#002633] text-white placeholder-slate-400 text-xs"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-lg bg-[#62D84E] text-[#002B3A] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" /> Send
                      </button>
                    </form>
                  </div>
                </div>
              )}

              {drawerTab === 'timeline' && (
                <div className="space-y-5">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-[#9ec5d1] mb-2.5 flex items-center gap-1.5">
                      <History className="w-4 h-4 text-[#7cc4ff]" />
                      Authorized Student Support History
                    </p>
                    <div className="space-y-2">
                      {authorizedStudentHistory.map((h) => (
                        <div
                          key={h.id}
                          className="p-3 rounded-xl bg-[#002633] border border-white/10 text-xs flex justify-between items-center"
                        >
                          <div>
                            <p className="font-bold text-white">
                              {h.id} • {h.department}
                            </p>
                            <p className="text-[11px] text-[#9ec5d1]">
                              {h.date} ({h.timeSlot}) • {h.type}
                            </p>
                          </div>
                          <StatusBadge status={h.status} />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-4 border-t border-white/15">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#9ec5d1] mb-3 flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-[#62D84E]" />
                      Chronological Case Timeline
                    </p>
                    <CaseTimeline steps={activeCase.timeline} />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
