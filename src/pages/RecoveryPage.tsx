import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CalendarPlus,
  CheckCircle2,
  Clock,
  Compass,
  HeartHandshake,
  MessageSquareHeart,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import { AppShellHeader } from '../components/AppShellHeader';
import { CaseTimeline } from '../components/CaseTimeline';
import { StatusBadge } from '../components/StatusBadge';
import { usePlatform } from '../context/PlatformContext';
import { APPOINTMENT_TYPES, TIME_SLOTS } from '../data/options';
import { AppointmentType, RecoveryCase } from '../types';

export const RecoveryPage: React.FC = () => {
  const {
    data,
    currentUser,
    isSlotAvailable,
    rescheduleCase,
    requestCallback,
    chooseAlternativeSupport,
  } = usePlatform();
  const [searchParams] = useSearchParams();

  const studentName = currentUser?.role === 'student' ? currentUser.name : '';
  const studentFirst = studentName.split(' ')[0];
  const studentId = currentUser?.role === 'student' ? currentUser.studentOrStaffId : '';

  const myCases = useMemo(
    () => data.recoveryCases.filter((c) => c.studentId === studentId),
    [data.recoveryCases, studentId]
  );

  const [selectedCaseId, setSelectedCaseId] = useState<string>('');
  const activeCase: RecoveryCase | undefined = useMemo(() => {
    if (selectedCaseId) {
      return myCases.find((c) => c.id === selectedCaseId) ?? myCases[0];
    }
    return myCases[0];
  }, [myCases, selectedCaseId]);

  const initialPanel =
    searchParams.get('action') === 'callback'
      ? 'callback'
      : searchParams.get('action') === 'alt'
        ? 'alt'
        : 'reschedule';

  const [activeAction, setActiveAction] = useState<'reschedule' | 'callback' | 'alt'>(initialPanel);

  const [newDate, setNewDate] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() + 7);
    return date.toISOString().slice(0, 10);
  });
  const [newSlot, setNewSlot] = useState(TIME_SLOTS[1]);
  const [newType, setNewType] = useState<AppointmentType>('Online');

  const [preferredTime, setPreferredTime] = useState('Afternoon (02:00 PM – 04:00 PM)');
  const [contactMethod, setContactMethod] = useState('Phone Call');
  const [callbackNote, setCallbackNote] = useState('');

  const [altOption, setAltOption] = useState('20-Minute Drop-in Wellbeing Check-in');

  const [feedback, setFeedback] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  const handleReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCase) return;
    setErrorMsg('');
    setFeedback('');
    try {
      const apt = await rescheduleCase({
        caseId: activeCase.id,
        newDate,
        newTimeSlot: newSlot,
        newType,
      });
      if (!apt) {
        setErrorMsg('The appointment was not rescheduled. Check the API error message and try again.');
        return;
      }
      setFeedback(
        `Your appointment has been rescheduled! Confirmation ID ${apt.id} on ${apt.date} (${apt.timeSlot}).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reschedule.');
    }
  };

  const handleCallback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCase) return;
    setErrorMsg('');
    const saved = await requestCallback({
      caseId: activeCase.id,
      preferredTime,
      contactMethod,
      note: callbackNote.trim() || undefined,
    });
    if (!saved) {
      setErrorMsg('The callback request was not saved. Check the API error message and try again.');
      return;
    }
    setFeedback(
      `Callback request received for ${preferredTime} via ${contactMethod}. We are here whenever you are ready.`
    );
    setCallbackNote('');
  };

  const handleAltSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCase) return;
    setErrorMsg('');
    const saved = await chooseAlternativeSupport({
      caseId: activeCase.id,
      optionLabel: altOption,
    });
    if (!saved) {
      setErrorMsg('The support preference was not saved. Check the API error message and try again.');
      return;
    }
    setFeedback(`Alternative support option "${altOption}" has been linked to case ${activeCase.id}.`);
  };

  return (
    <div className="min-h-screen flex flex-col sn-hero-gradient text-white">
      <AppShellHeader showCampusBanner />

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-7 space-y-6">
        {/* Compassionate Hero Recovery Greeting */}
        <section className="rounded-2xl bg-[#043344]/95 border border-white/15 text-white p-6 sm:p-8 sn-card-shadow">
          <div className="space-y-2.5 max-w-3xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#62D84E]/15 border border-[#62D84E]/30 text-[#62D84E] text-xs font-bold">
              <HeartHandshake className="w-3.5 h-3.5" />
              Recovery Without Blame • No Explanation Required
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold leading-snug">
              Hi {studentFirst}, we noticed you couldn&apos;t attend your scheduled appointment.
              That&apos;s okay! If you still need support, we&apos;re here to help.
            </h1>
            <p className="text-sm text-[#b6d0da]">
              Choose whichever option feels easiest right now. You never have to explain why you missed a session.
            </p>
          </div>
        </section>

        {feedback && (
          <div className="rounded-xl bg-[#62D84E]/15 border border-[#62D84E]/40 px-4 py-3 text-sm font-medium text-[#62D84E] flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-[#D9534F]/20 border border-[#D9534F]/40 px-4 py-3 text-sm font-medium text-[#ff8f8c] flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* THREE ACTION CARDS */}
        <section className="grid md:grid-cols-3 gap-5">
          <button
            type="button"
            onClick={() => setActiveAction('reschedule')}
            className={`text-left rounded-2xl p-6 border transition sn-card-shadow cursor-pointer ${
              activeAction === 'reschedule'
                ? 'bg-[#053b4f] border-[#62D84E] ring-2 ring-[#62D84E]/30'
                : 'bg-[#043344]/95 border-white/15 hover:border-[#62D84E]/50'
            }`}
          >
            <div className="w-11 h-11 rounded-xl bg-[#62D84E]/15 text-[#62D84E] flex items-center justify-center mb-3">
              <RefreshCw className="w-5 h-5" />
            </div>
            <h2 className="font-display font-bold text-lg text-white">
              1. Reschedule Appointment
            </h2>
            <p className="text-xs sm:text-sm text-[#b6d0da] mt-1.5">
              Pick a new available date, time slot, and session format (Online, In-Person, or Phone).
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveAction('callback')}
            className={`text-left rounded-2xl p-6 border transition sn-card-shadow cursor-pointer ${
              activeAction === 'callback'
                ? 'bg-[#053b4f] border-[#7cc4ff] ring-2 ring-[#7cc4ff]/30'
                : 'bg-[#043344]/95 border-white/15 hover:border-[#7cc4ff]/50'
            }`}
          >
            <div className="w-11 h-11 rounded-xl bg-[#1769AA]/35 text-[#7cc4ff] flex items-center justify-center mb-3">
              <PhoneCall className="w-5 h-5" />
            </div>
            <h2 className="font-display font-bold text-lg text-white">
              2. Request a Callback
            </h2>
            <p className="text-xs sm:text-sm text-[#b6d0da] mt-1.5">
              Let a support advisor call or message you at a comfortable time window.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveAction('alt')}
            className={`text-left rounded-2xl p-6 border transition sn-card-shadow cursor-pointer ${
              activeAction === 'alt'
                ? 'bg-[#053b4f] border-[#5ce8dc] ring-2 ring-[#5ce8dc]/30'
                : 'bg-[#043344]/95 border-white/15 hover:border-[#5ce8dc]/50'
            }`}
          >
            <div className="w-11 h-11 rounded-xl bg-[#00B8A9]/20 text-[#5ce8dc] flex items-center justify-center mb-3">
              <Compass className="w-5 h-5" />
            </div>
            <h2 className="font-display font-bold text-lg text-white">
              3. Choose Alternative Support
            </h2>
            <p className="text-xs sm:text-sm text-[#b6d0da] mt-1.5">
              Switch to a drop-in check-in, asynchronous advisor chat, or another support unit.
            </p>
          </button>
        </section>

        {/* ACTIVE RECOVERY CASE WORKSPACE */}
        {!activeCase ? (
          <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-8 text-center space-y-3 sn-card-shadow">
            <Sparkles className="w-10 h-10 text-[#62D84E] mx-auto" />
            <h2 className="font-display font-bold text-xl text-white">
              No Missed Appointments Right Now
            </h2>
            <p className="text-sm text-[#b6d0da] max-w-lg mx-auto">
              You have no open missed-appointment recovery cases right now.
            </p>
            <div className="pt-2">
              <Link
                to="/app/appointments"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#62D84E] text-[#002B3A] font-bold text-sm hover:bg-[#53c740]"
              >
                <CalendarPlus className="w-4 h-4" />
                Book an Appointment
              </Link>
            </div>
          </section>
        ) : (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Left: Interactive Action Form */}
            <section className="lg:col-span-7 bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <span className="text-xs font-bold text-[#62D84E] uppercase tracking-wider">
                    Active Recovery Case: {activeCase.id}
                  </span>
                  <h3 className="font-display font-bold text-lg text-white">
                    {activeCase.currentDepartment} • Related Booking {activeCase.appointmentId}
                  </h3>
                </div>
                <StatusBadge status={activeCase.status} />
              </div>

              {activeAction === 'reschedule' && (
                <form onSubmit={handleReschedule} className="space-y-4">
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#9ec5d1] mb-1.5">
                        Select New Date
                      </label>
                      <input
                        type="date"
                        min={new Date().toISOString().slice(0, 10)}
                        required
                        value={newDate}
                        onChange={(e) => setNewDate(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-white/20 bg-[#002633] text-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#9ec5d1] mb-1.5">
                        Session Mode
                      </label>
                      <select
                        value={newType}
                        onChange={(e) => setNewType(e.target.value as AppointmentType)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-white/20 bg-[#002633] text-white text-sm"
                      >
                        {(data.departments.find((department) => department.name === activeCase.currentDepartment)?.modes ?? APPOINTMENT_TYPES).map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#9ec5d1] mb-1.5">
                      Preferred Time Slot ({activeCase.currentDepartment})
                    </label>
                    <p className="mb-2 text-[10px] text-[#9ec5d1]">
                      The backend checks slot conflicts when you submit; these choices are not a live availability feed.
                    </p>
                    <div className="grid sm:grid-cols-2 gap-2.5">
                      {TIME_SLOTS.map((slot) => {
                        const avail = isSlotAvailable(activeCase.currentDepartment, newDate, slot);
                        const selected = newSlot === slot && avail;
                        return (
                          <button
                            key={slot}
                            type="button"
                            disabled={!avail}
                            onClick={() => setNewSlot(slot)}
                            className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold text-left flex items-center justify-between transition ${
                              selected
                                ? 'bg-[#62D84E] border-[#62D84E] text-[#002B3A] font-bold cursor-pointer'
                                : avail
                                  ? 'bg-[#002633] border-white/20 text-white hover:border-[#62D84E] cursor-pointer'
                                  : 'bg-[#001d27] border-white/10 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            <span>{slot}</span>
                            {!avail && <span className="text-[10px]">Booked</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-[#62D84E] hover:bg-[#53c740] text-[#002B3A] font-bold text-sm transition cursor-pointer"
                  >
                    Confirm Rescheduled Appointment →
                  </button>
                </form>
              )}

              {activeAction === 'callback' && (
                <form onSubmit={handleCallback} className="space-y-4">
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#9ec5d1] mb-1.5">
                        Preferred Time Window
                      </label>
                      <select
                        value={preferredTime}
                        onChange={(e) => setPreferredTime(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-white/20 bg-[#002633] text-white text-sm"
                      >
                        <option>Morning (09:00 AM – 12:00 PM)</option>
                        <option>Afternoon (02:00 PM – 04:00 PM)</option>
                        <option>Late Afternoon (04:00 PM – 06:00 PM)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#9ec5d1] mb-1.5">
                        Preferred Contact Method
                      </label>
                      <select
                        value={contactMethod}
                        onChange={(e) => setContactMethod(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-white/20 bg-[#002633] text-white text-sm"
                      >
                        <option>Phone Call</option>
                        <option>Video Check-in Link</option>
                        <option>Campus SMS / Portal Message</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#9ec5d1] mb-1.5">
                      Optional Note (Completely Optional — Never Required)
                    </label>
                    <textarea
                      rows={3}
                      value={callbackNote}
                      onChange={(e) => setCallbackNote(e.target.value)}
                      placeholder="Share anything helpful for our next chat (optional)..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-white/20 bg-[#002633] text-white placeholder-slate-400 text-sm"
                    />
                  </div>

                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-[#62D84E] hover:bg-[#53c740] text-[#002B3A] font-bold text-sm transition cursor-pointer"
                  >
                    Submit Callback Request →
                  </button>
                </form>
              )}

              {activeAction === 'alt' && (
                <form onSubmit={handleAltSupport} className="space-y-4">
                  <label className="block text-xs font-bold text-[#9ec5d1]">
                    Choose an Alternative Support Format
                  </label>
                  <div className="space-y-2.5">
                    {[
                      '20-Minute Drop-in Wellbeing Check-in',
                      'Asynchronous Advisor Messaging Support',
                      'Academic Stress & Study Planning Workshop',
                      'Joined-Up Financial & Wellbeing Liaison',
                    ].map((opt) => (
                      <label
                        key={opt}
                        className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                          altOption === opt
                            ? 'border-[#62D84E] bg-[#62D84E]/15'
                            : 'border-white/15 bg-[#002633] hover:bg-white/5'
                        }`}
                      >
                        <input
                          type="radio"
                          name="altSupport"
                          value={opt}
                          checked={altOption === opt}
                          onChange={() => setAltOption(opt)}
                          className="accent-[#62D84E]"
                        />
                        <span className="text-sm font-medium text-white">{opt}</span>
                      </label>
                    ))}
                  </div>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-[#62D84E] hover:bg-[#53c740] text-[#002B3A] font-bold text-sm transition cursor-pointer"
                  >
                    Select Alternative Support →
                  </button>
                </form>
              )}

              {/* Student-Visible Case Updates */}
              <div className="pt-4 border-t border-white/10 space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#9ec5d1] flex items-center gap-1.5">
                  <MessageSquareHeart className="w-4 h-4 text-[#62D84E]" />
                  Supportive Case Updates
                </h4>
                <div className="space-y-2">
                  {activeCase.studentVisibleUpdates.map((upd) => (
                    <div key={upd.id} className="rounded-xl bg-[#002633] p-3 border border-white/10">
                      <div className="flex items-center justify-between text-[11px] text-[#9ec5d1] mb-1">
                        <span className="font-semibold text-[#62D84E]">{upd.author}</span>
                        <span>{upd.date}</span>
                      </div>
                      <p className="text-xs sm:text-sm text-white">{upd.message}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Right: Case Progress Timeline + My Recovery Cases Switcher */}
            <aside className="lg:col-span-5 space-y-5">
              <div className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-display font-bold text-base text-white flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-[#62D84E]" />
                    Recovery Progress Timeline
                  </h3>
                  <span className="text-xs text-[#9ec5d1]">
                    Coordinator:{' '}
                    <strong className="text-white">
                      {activeCase.assignedCoordinatorName ?? 'Not assigned'}
                    </strong>
                  </span>
                </div>
                <CaseTimeline steps={activeCase.timeline} compact />
              </div>

              {myCases.length > 0 && (
                <div className="bg-[#043344]/95 rounded-2xl border border-white/15 p-5 sn-card-shadow">
                  <h3 className="font-display font-bold text-sm text-white mb-3 flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#7cc4ff]" />
                    My Recovery Cases ({myCases.length})
                  </h3>
                  <div className="space-y-2">
                    {myCases.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCaseId(c.id)}
                        className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                          c.id === activeCase.id
                            ? 'border-[#62D84E] bg-[#62D84E]/15'
                            : 'border-white/15 bg-[#002633] hover:bg-white/5'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">{c.id}</span>
                          <StatusBadge status={c.status} />
                        </div>
                        <p className="text-xs text-[#9ec5d1] mt-1">
                          {c.currentDepartment} • Updated {c.lastUpdated}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </aside>
          </div>
        )}
      </main>
    </div>
  );
};
