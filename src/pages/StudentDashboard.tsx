import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CalendarCheck,
  CalendarPlus,
  CheckCircle2,
  Clock,
  FolderHeart,
  Mail,
  Phone,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { AppShellHeader } from '../components/AppShellHeader';
import { CaseTimeline } from '../components/CaseTimeline';
import { StatusBadge } from '../components/StatusBadge';
import { StudentAIAssistant } from '../components/StudentAIAssistant';
import { usePlatform } from '../context/PlatformContext';
import { RecoveryCase } from '../types';

export const StudentDashboard: React.FC = () => {
  const {
    data,
    currentUser,
    updateProfile,
    markNotificationRead,
  } = usePlatform();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab = rawTab === 'profile' || rawTab === 'assistant' ? rawTab : 'overview';

  const [aptFilter, setAptFilter] = useState<'ALL' | 'UPCOMING' | 'MISSED' | 'HISTORY'>('ALL');
  const [workspaceTab, setWorkspaceTab] = useState<'appointments' | 'cases'>('appointments');
  const [selectedCase, setSelectedCase] = useState<RecoveryCase | null>(null);

  const [phone, setPhone] = useState(currentUser?.phone ?? '');
  const [preferredContact, setPreferredContact] = useState(
    currentUser?.preferredContact ?? ''
  );
  const [profileSaved, setProfileSaved] = useState(false);

  useEffect(() => {
    setPhone(currentUser?.phone ?? '');
    setPreferredContact(currentUser?.preferredContact ?? '');
  }, [currentUser?.id, currentUser?.phone, currentUser?.preferredContact]);

  const myAppointments = data.appointments;
  const myCases = data.recoveryCases;
  const myNotifications = data.notifications;

  const upcomingAppointments = useMemo(
    () => myAppointments.filter((a) => a.status === 'Confirmed' || a.status === 'Rescheduled'),
    [myAppointments]
  );
  const missedAppointments = useMemo(
    () => myAppointments.filter((a) => a.status === 'Missed'),
    [myAppointments]
  );
  const historyAppointments = useMemo(
    () =>
      myAppointments.filter(
        (a) => a.status === 'Completed' || a.status === 'Missed' || a.status === 'Rescheduled'
      ),
    [myAppointments]
  );

  const displayedAppointments = useMemo(() => {
    if (aptFilter === 'UPCOMING') return upcomingAppointments;
    if (aptFilter === 'MISSED') return missedAppointments;
    if (aptFilter === 'HISTORY') return historyAppointments;
    return myAppointments;
  }, [aptFilter, myAppointments, upcomingAppointments, missedAppointments, historyAppointments]);

  const activeCasesCount = myCases.filter((c) => c.status !== 'Support Confirmed').length;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!await updateProfile({ phone, preferredContact })) return;
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 3500);
  };

  return (
    <div className="min-h-screen flex flex-col sn-hero-gradient text-white">
      <AppShellHeader />

      <main className="flex-1 max-w-[1380px] w-full mx-auto px-4 sm:px-6 py-7 space-y-6">
        {/* Welcome Header */}
        <section className="rounded-2xl bg-[#043344]/95 border border-white/15 text-white p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4 sn-card-shadow">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#62D84E]">
              Student Portal • {currentUser?.studentOrStaffId} • {currentUser?.title}
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold mt-1">
              Welcome back, {currentUser?.name}
            </h1>
            <p className="text-sm text-[#b6d0da] mt-1">
              Book support appointments, track personal recovery cases, and connect with campus services.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              to="/app/appointments"
              className="px-4 py-2.5 rounded-full bg-[#62D84E] text-[#002B3A] text-xs sm:text-sm font-bold hover:bg-[#53c740] transition inline-flex items-center gap-1.5"
            >
              <CalendarPlus className="w-4 h-4" />
              Book Appointment
            </Link>
            <Link
              to="/app/recovery"
              className="px-4 py-2.5 rounded-full bg-[#002633] border border-white/20 text-white text-xs sm:text-sm font-semibold hover:bg-white/10 transition inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-4 h-4 text-[#62D84E]" />
              Recovery Center
            </Link>
            <button
              type="button"
              onClick={() => setSearchParams({ tab: 'assistant' })}
              className="px-4 py-2.5 rounded-full bg-[#1769AA]/35 border border-[#7cc4ff]/30 text-[#b9dcff] text-xs sm:text-sm font-semibold hover:bg-[#1769AA]/50 transition inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-4 h-4" />
              AI Support Assistant
            </button>
          </div>
        </section>

        {activeTab === 'assistant' ? (
          <StudentAIAssistant
            cases={myCases.map((item) => ({
              id: item.id,
              status: item.status,
              currentDepartment: item.currentDepartment,
            }))}
          />
        ) : activeTab === 'profile' ? (
          /* STUDENT PROFILE VIEW */
          <div className="grid lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sm:p-8 sn-card-shadow space-y-5">
              <div className="flex items-center gap-3 border-b border-white/10 pb-4">
                <div className="w-12 h-12 rounded-full bg-[#62D84E] text-[#002B3A] font-extrabold text-base flex items-center justify-center">
                  {currentUser?.initials}
                </div>
                <div>
                  <h2 className="font-display font-bold text-xl text-white">
                    {currentUser?.name}
                  </h2>
                  <p className="text-xs text-[#9ec5d1]">
                    {currentUser?.studentOrStaffId} • {currentUser?.title}
                  </p>
                </div>
              </div>

              {profileSaved && (
                <div className="rounded-xl bg-[#62D84E]/15 border border-[#62D84E]/35 px-4 py-2.5 text-xs font-bold text-[#62D84E] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  Profile preferences updated successfully.
                </div>
              )}

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#9ec5d1] mb-1">Full Name</label>
                    <input
                      type="text"
                      disabled
                      value={currentUser?.name ?? ''}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-white/15 bg-[#00222e] text-sm text-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#9ec5d1] mb-1">Student ID</label>
                    <input
                      type="text"
                      disabled
                      value={currentUser?.studentOrStaffId ?? ''}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-white/15 bg-[#00222e] text-sm text-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#9ec5d1] mb-1">
                      University Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#9ec5d1] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        disabled
                        value={currentUser?.email ?? ''}
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-white/15 bg-[#00222e] text-sm text-slate-300"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#9ec5d1] mb-1">
                      Phone Number (For Callbacks)
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-[#62D84E] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-white/20 bg-[#002633] text-white text-sm"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#9ec5d1] mb-1">
                    Preferred Support Contact Channel
                  </label>
                  <select
                    value={preferredContact}
                    onChange={(e) => setPreferredContact(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-white/20 bg-[#002633] text-white text-sm"
                  >
                    <option>University Email &amp; Phone Callback</option>
                    <option>Portal Notifications Only</option>
                    <option>SMS Reminder &amp; Video Check-in</option>
                  </select>
                </div>

                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-[#62D84E] hover:bg-[#53c740] text-[#002B3A] font-bold text-sm cursor-pointer"
                >
                  Save Preferences
                </button>
              </form>
            </section>

            <aside className="lg:col-span-5 space-y-5">
              <div className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-3">
                <h3 className="font-display font-bold text-base text-white flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#62D84E]" />
                  Your Privacy Guarantee
                </h3>
                <ul className="space-y-2 text-xs sm:text-sm text-[#b6d0da]">
                  <li>• Only your own appointments, recovery cases, and notifications are visible here.</li>
                  <li>• You are never required to give a reason if you miss an appointment.</li>
                  <li>• Support staff internal coordination notes remain private and separated.</li>
                </ul>
              </div>

              <div className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-3">
                <h3 className="font-display font-bold text-base text-white flex items-center gap-2">
                  <User className="w-4 h-4 text-[#7cc4ff]" />
                  Personal Summary
                </h3>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[#002633] border border-white/10">
                    <p className="text-[#9ec5d1]">Total Bookings</p>
                    <p className="font-display text-2xl font-extrabold text-white">{myAppointments.length}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#002633] border border-white/10">
                    <p className="text-[#9ec5d1]">Recovery Cases</p>
                    <p className="font-display text-2xl font-extrabold text-[#62D84E]">{myCases.length}</p>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        ) : (
          /* STUDENT MAIN DASHBOARD */
          <>
            {/* Clean 4-Card Summary Strip */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <button
                type="button"
                onClick={() => {
                  setWorkspaceTab('appointments');
                  setAptFilter('UPCOMING');
                }}
                className="text-left bg-[#043344]/85 hover:bg-[#053c50] rounded-2xl p-5 border border-white/10 transition cursor-pointer"
              >
                <div className="flex items-center justify-between text-[#9ec5d1] text-xs font-bold uppercase">
                  <span>Upcoming Appointments</span>
                  <CalendarCheck className="w-4 h-4 text-[#62D84E]" />
                </div>
                <p className="font-display text-3xl font-extrabold text-white mt-2">
                  {upcomingAppointments.length}
                </p>
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorkspaceTab('appointments');
                  setAptFilter('MISSED');
                }}
                className="text-left bg-[#043344]/85 hover:bg-[#053c50] rounded-2xl p-5 border border-white/10 transition cursor-pointer"
              >
                <div className="flex items-center justify-between text-[#9ec5d1] text-xs font-bold uppercase">
                  <span>Missed Appointments</span>
                  <AlertTriangle className="w-4 h-4 text-[#ffc368]" />
                </div>
                <p className="font-display text-3xl font-extrabold text-[#ffc368] mt-2">
                  {missedAppointments.length}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceTab('cases')}
                className="text-left bg-[#043344]/85 hover:bg-[#053c50] rounded-2xl p-5 border border-white/10 transition cursor-pointer"
              >
                <div className="flex items-center justify-between text-[#9ec5d1] text-xs font-bold uppercase">
                  <span>Active Recovery Cases</span>
                  <FolderHeart className="w-4 h-4 text-[#7cc4ff]" />
                </div>
                <p className="font-display text-3xl font-extrabold text-[#7cc4ff] mt-2">
                  {activeCasesCount}
                </p>
              </button>
              <div className="bg-[#043344]/85 rounded-2xl p-5 border border-white/10">
                <div className="flex items-center justify-between text-[#9ec5d1] text-xs font-bold uppercase">
                  <span>Unread Reminders</span>
                  <Bell className="w-4 h-4 text-[#5ce8dc]" />
                </div>
                <p className="font-display text-3xl font-extrabold text-[#5ce8dc] mt-2">
                  {myNotifications.filter((n) => !n.read).length}
                </p>
              </div>
            </section>

            {/* Unified 2-Column Workspace: Appointments / Recovery Cases + Notifications */}
            <div className="grid lg:grid-cols-12 gap-6 items-start">
              <section className="lg:col-span-8 bg-[#043344]/85 rounded-2xl border border-white/10 p-5 sm:p-6 space-y-5">
                {/* Main Card Switcher */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setWorkspaceTab('appointments')}
                      className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-bold transition cursor-pointer ${
                        workspaceTab === 'appointments'
                          ? 'bg-[#62D84E] text-[#002B3A]'
                          : 'bg-[#002633] text-[#b6d0da] hover:text-white'
                      }`}
                    >
                      My Appointments ({myAppointments.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkspaceTab('cases')}
                      className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-bold transition cursor-pointer ${
                        workspaceTab === 'cases'
                          ? 'bg-[#62D84E] text-[#002B3A]'
                          : 'bg-[#002633] text-[#b6d0da] hover:text-white'
                      }`}
                    >
                      Recovery Cases ({myCases.length})
                    </button>
                  </div>

                  {workspaceTab === 'appointments' && (
                    <div className="flex flex-wrap gap-1.5">
                      {(['ALL', 'UPCOMING', 'MISSED', 'HISTORY'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setAptFilter(f)}
                          className={`px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
                            aptFilter === f
                              ? 'bg-white/15 text-white'
                              : 'text-[#9ec5d1] hover:text-white'
                          }`}
                        >
                          {f === 'ALL'
                            ? 'All'
                            : f === 'UPCOMING'
                              ? 'Upcoming'
                              : f === 'MISSED'
                                ? 'Missed'
                                : 'History'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {workspaceTab === 'appointments' ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-white/10 text-xs font-bold text-[#9ec5d1]">
                          <th className="py-2.5 pr-3">Appointment ID</th>
                          <th className="py-2.5 pr-3">Department</th>
                          <th className="py-2.5 pr-3">Date &amp; Time</th>
                          <th className="py-2.5 pr-3">Type</th>
                          <th className="py-2.5 pr-3">Status</th>
                          <th className="py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {displayedAppointments.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-xs text-[#9ec5d1]">
                              No appointments match this filter.
                            </td>
                          </tr>
                        ) : (
                          displayedAppointments.map((apt) => (
                            <tr key={apt.id} className="hover:bg-white/5">
                              <td className="py-3.5 pr-3 font-bold text-[#7cc4ff] whitespace-nowrap">
                                {apt.id}
                              </td>
                              <td className="py-3.5 pr-3 text-white">{apt.department}</td>
                              <td className="py-3.5 pr-3 whitespace-nowrap text-[#b6d0da]">
                                {apt.date} • {apt.timeSlot.split(' – ')[0]}
                              </td>
                              <td className="py-3.5 pr-3 text-[#b6d0da]">{apt.type}</td>
                              <td className="py-3.5 pr-3">
                                <StatusBadge status={apt.status} />
                              </td>
                              <td className="py-3.5 text-right whitespace-nowrap">
                                {apt.status === 'Confirmed' ? (
                                  <span className="text-xs text-[#9ec5d1]">
                                    Missed attendance is recorded by support staff.
                                  </span>
                                ) : apt.recoveryCaseId ? (
                                  <Link
                                    to="/app/recovery"
                                    className="text-xs font-bold text-[#62D84E] hover:underline"
                                  >
                                    Recover ({apt.recoveryCaseId})
                                  </Link>
                                ) : (
                                  <span className="text-xs text-[#9ec5d1]">Completed</span>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {myCases.length === 0 ? (
                      <div className="rounded-xl bg-[#002633] p-8 text-center text-sm text-[#9ec5d1]">
                        You have no missed-appointment recovery cases. Your support journey is up to date.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-sm">
                          <thead>
                            <tr className="border-b border-white/10 text-xs font-bold text-[#9ec5d1]">
                              <th className="py-2.5 pr-3">Case ID</th>
                              <th className="py-2.5 pr-3">Department</th>
                              <th className="py-2.5 pr-3">Status</th>
                              <th className="py-2.5 pr-3">Next Action</th>
                              <th className="py-2.5 text-right">Progress</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/10">
                            {myCases.map((c) => (
                              <tr key={c.id} className="hover:bg-white/5">
                                <td className="py-3.5 pr-3 font-bold text-white whitespace-nowrap">{c.id}</td>
                                <td className="py-3.5 pr-3 text-[#b6d0da]">{c.currentDepartment}</td>
                                <td className="py-3.5 pr-3">
                                  <StatusBadge status={c.status} />
                                </td>
                                <td className="py-3.5 pr-3 text-xs text-[#b6d0da] max-w-xs">{c.nextAction}</td>
                                <td className="py-3.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedCase(c)}
                                    className="px-3 py-1 rounded-lg border border-[#62D84E]/45 text-xs font-bold text-[#62D84E] hover:bg-[#62D84E]/15 cursor-pointer"
                                  >
                                    Track Progress
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {selectedCase && (
                      <div className="pt-5 border-t border-white/10 grid md:grid-cols-12 gap-5">
                        <div className="md:col-span-7 space-y-3">
                          <div className="flex items-center justify-between">
                            <h3 className="font-display font-bold text-sm text-white">
                              Case Updates: {selectedCase.id}
                            </h3>
                            <button
                              type="button"
                              onClick={() => setSelectedCase(null)}
                              className="text-xs font-semibold text-[#9ec5d1] hover:text-white"
                            >
                              Close
                            </button>
                          </div>
                          <div className="space-y-2">
                            {selectedCase.studentVisibleUpdates.map((u) => (
                              <div key={u.id} className="p-3 rounded-xl bg-[#002633]">
                                <div className="flex justify-between text-[11px] text-[#9ec5d1]">
                                  <span className="font-bold text-[#62D84E]">{u.author}</span>
                                  <span>{u.date}</span>
                                </div>
                                <p className="text-xs text-white mt-1">{u.message}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                        <div className="md:col-span-5 bg-[#002633] rounded-xl p-4">
                          <p className="text-xs font-bold uppercase tracking-wider text-[#9ec5d1] mb-3 flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-[#62D84E]" />
                            Journey Progress
                          </p>
                          <CaseTimeline steps={selectedCase.timeline} compact />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Notifications & Quick Support Links */}
              <section className="lg:col-span-4 bg-[#043344]/85 rounded-2xl border border-white/10 p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display font-bold text-base text-white flex items-center gap-2">
                    <Bell className="w-4 h-4 text-[#62D84E]" />
                    Notifications &amp; Reminders
                  </h2>
                </div>
                <div className="space-y-2.5 max-h-[290px] overflow-y-auto pr-1">
                  {myNotifications.length === 0 && (
                    <p className="py-4 text-xs text-[#9ec5d1]">No notifications are available.</p>
                  )}
                  {myNotifications.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => markNotificationRead(n.id)}
                      className={`p-3.5 rounded-xl border cursor-pointer transition ${
                        !n.read
                          ? 'bg-[#62D84E]/10 border-[#62D84E]/30'
                          : 'bg-[#002633] border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-white">{n.title}</p>
                        {!n.read && <span className="w-2 h-2 rounded-full bg-[#62D84E]" />}
                      </div>
                      <p className="text-xs text-[#b6d0da] mt-1 leading-relaxed">{n.message}</p>
                      <p className="text-[10px] text-[#7ea6b5] mt-1.5">{n.createdAt}</p>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-white/10 flex flex-col gap-2 text-xs">
                  <Link
                    to="/app/recovery?action=callback"
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#002633] hover:bg-white/5 text-white font-semibold transition"
                  >
                    <span className="flex items-center gap-2">
                      <PhoneCall className="w-3.5 h-3.5 text-[#7cc4ff]" />
                      Request a Phone Callback
                    </span>
                    <span className="text-[#62D84E]">→</span>
                  </Link>
                  <Link
                    to="/app/services"
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#002633] hover:bg-white/5 text-white font-semibold transition"
                  >
                    <span className="flex items-center gap-2">
                      <FolderHeart className="w-3.5 h-3.5 text-[#62D84E]" />
                      Explore Support Services
                    </span>
                    <span className="text-[#62D84E]">→</span>
                  </Link>
                </div>
              </section>
            </div>

            {/* Clean 3-Step Student Guide */}
            <section className="bg-[#043344]/70 rounded-2xl border border-white/10 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="font-display font-bold text-sm sm:text-base text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#62D84E]" />
                  What You Can Do on SECOND CHANCE
                </h2>
                <span className="text-xs text-[#9ec5d1]">
                  Simple, stigma-free student support in 3 steps
                </span>
              </div>
              <div className="grid md:grid-cols-3 gap-5 text-xs sm:text-sm">
                <div className="flex gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#62D84E]/20 text-[#62D84E] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <div>
                    <p className="font-bold text-white">Book Any Campus Support</p>
                    <p className="text-xs text-[#b6d0da] mt-1 leading-relaxed">
                      Choose Counselling, Academic, Career, Financial, or Wellbeing support in-person, online, or by phone.
                    </p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#1769AA]/40 text-[#7cc4ff] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <div>
                    <p className="font-bold text-white">Recover Missed Sessions Without Blame</p>
                    <p className="text-xs text-[#b6d0da] mt-1 leading-relaxed">
                      If you miss an appointment, no explanation is required—reschedule, request a callback, or switch support format.
                    </p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#00B8A9]/25 text-[#5ce8dc] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <div>
                    <p className="font-bold text-white">Track Your Reconnection Journey</p>
                    <p className="text-xs text-[#b6d0da] mt-1 leading-relaxed">
                      Receive supportive reminders and follow every coordinated step until your support session is confirmed.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
};
