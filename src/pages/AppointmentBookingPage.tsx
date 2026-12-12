import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BarChart2,
  Calendar as CalendarIcon,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Heart,
  MapPin,
  Phone,
  ShieldCheck,
  Users,
  Video,
  X,
  AlertTriangle,
} from 'lucide-react';
import { AppShellHeader } from '../components/AppShellHeader';
import { StatusBadge } from '../components/StatusBadge';
import { usePlatform } from '../context/PlatformContext';
import {
  APPOINTMENT_TYPES,
  SUPPORT_CATEGORIES,
  TIME_SLOTS,
} from '../data/options';
import { Appointment, AppointmentType, Department, SupportCategory } from '../types';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function formatYmd(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatReadableDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export const AppointmentBookingPage: React.FC = () => {
  const {
    data,
    currentUser,
    bookAppointment,
    isSlotAvailable,
    simulateMissedAppointment,
  } = usePlatform();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [department, setDepartment] = useState<Department>('Student Counselling');
  const [category, setCategory] = useState<SupportCategory>('Academic Stress');
  const [appointmentType, setAppointmentType] = useState<AppointmentType>('In-Person');

  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());
  const [selectedDate, setSelectedDate] = useState(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return formatYmd(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate());
  });
  const [selectedSlot, setSelectedSlot] = useState<string>('09:00 AM – 10:00 AM');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [confirmedApt, setConfirmedApt] = useState<Appointment | null>(null);

  const [detailModalApt, setDetailModalApt] = useState<Appointment | null>(null);
  const [helpModalOpen, setHelpModalOpen] = useState(false);

  useEffect(() => {
    const activeDepartments = data.departments.filter((item) => item.active);
    if (activeDepartments.length > 0 && !activeDepartments.some((item) => item.name === department)) {
      setDepartment(activeDepartments[0].name);
    }
  }, [data.departments, department]);

  useEffect(() => {
    const modes = data.departments.find((item) => item.name === department)?.modes;
    if (modes?.length && !modes.includes(appointmentType)) setAppointmentType(modes[0]);
  }, [data.departments, department, appointmentType]);

  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null; ymd?: string; available: boolean }> = [];

    for (let i = 0; i < firstDayOfMonth; i++) {
      cells.push({ day: null, available: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = formatYmd(viewYear, viewMonth, d);
      const dayOfWeek = new Date(viewYear, viewMonth, d).getDay();
      const isPast = ymd < new Date().toISOString().slice(0, 10);
      const hasOpenSlot = TIME_SLOTS.some((slot) => isSlotAvailable(department, ymd, slot));
      cells.push({
        day: d,
        ymd,
        available: !isPast && dayOfWeek !== 0 && hasOpenSlot,
      });
    }
    return cells;
  }, [viewYear, viewMonth, department, data.appointments]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleProceedToConfirm = () => {
    setErrorMsg('');
    if (!department || !category || !appointmentType || !selectedDate || !selectedSlot) {
      setErrorMsg('Please select a department, category, appointment type, date, and time slot.');
      return;
    }
    if (!isSlotAvailable(department, selectedDate, selectedSlot)) {
      setErrorMsg('This time slot is no longer available. Please choose another slot.');
      return;
    }
    setStep(2);
  };

  const handleFinalizeBooking = async () => {
    setErrorMsg('');
    if (currentUser?.role !== 'student') {
      setErrorMsg('Sign in with a student account to book an appointment.');
      navigate('/login');
      return;
    }
    try {
      const created = await bookAppointment({
        department,
        category,
        type: appointmentType,
        date: selectedDate,
        timeSlot: selectedSlot,
      });
      if (!created) {
        setErrorMsg('The appointment was not confirmed. Check the API error message and try again.');
        return;
      }
      setConfirmedApt(created);
      setStep(3);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to book appointment.');
      setStep(1);
    }
  };

  const resetForm = () => {
    setStep(1);
    setConfirmedApt(null);
    setErrorMsg('');
  };

  const studentAppointments = useMemo(() => {
    if (currentUser?.role !== 'student') return [];
    return data.appointments.filter((a) => a.studentId === currentUser.studentOrStaffId);
  }, [data.appointments, currentUser]);

  const renderTypeIcon = (type: AppointmentType) => {
    if (type === 'In-Person') return <Users className="w-3.5 h-3.5" />;
    if (type === 'Online') return <Video className="w-3.5 h-3.5" />;
    return <Phone className="w-3.5 h-3.5" />;
  };

  return (
    <div className="min-h-screen flex flex-col sn-hero-gradient text-white relative overflow-x-hidden">
      <AppShellHeader showCampusBanner />

      <main className="relative z-10 flex-1 max-w-[1380px] w-full mx-auto px-4 sm:px-6 py-7 space-y-6">
        {/* THREE-COLUMN BOOKING INTERFACE */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* LEFT COLUMN – BOOKING PROGRESS & HELP CARD */}
          <aside className="lg:col-span-2 flex flex-col justify-between gap-4">
            <div className="bg-[#043344]/95 rounded-2xl border border-white/15 p-5 sn-card-shadow">
              <div className="space-y-6 relative">
                {[
                  { num: 1, label: 'Book Appointment' },
                  { num: 2, label: 'Confirm Details' },
                  { num: 3, label: 'Appointment Confirmed' },
                ].map((item, idx) => {
                  const isActive = step === item.num;
                  const isCompleted = step > item.num || (step === 3 && item.num === 3);

                  return (
                    <div key={item.num} className="relative flex items-center gap-3">
                      {idx < 2 && (
                        <div
                          className={`absolute left-[13px] top-7 h-7 w-0.5 ${
                            step > item.num ? 'bg-[#62D84E]' : 'bg-white/15'
                          }`}
                        />
                      )}
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 transition ${
                          isActive || isCompleted
                            ? 'bg-[#62D84E] text-[#002B3A] shadow-xs'
                            : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        {isCompleted || item.num > 1 ? (
                          isActive && item.num === 1 ? (
                            '1'
                          ) : (
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                          )
                        ) : (
                          item.num
                        )}
                      </div>
                      <span
                        className={`text-xs sm:text-[13px] leading-tight ${
                          isActive || isCompleted
                            ? 'font-bold text-[#62D84E]'
                            : 'font-medium text-[#9ec5d1]'
                        }`}
                      >
                        {item.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Need Help / Contact Support Card */}
            <button
              type="button"
              onClick={() => setHelpModalOpen(true)}
              className="w-full text-left bg-[#043344]/95 hover:bg-[#064156] transition rounded-2xl border border-white/15 p-4 sn-card-shadow flex items-center gap-3 cursor-pointer"
            >
              <div className="w-10 h-10 rounded-full bg-[#002633] text-[#62D84E] border border-[#62D84E]/30 flex items-center justify-center shrink-0">
                <Headphones className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">Need Help?</p>
                <p className="text-xs font-medium text-[#62D84E] flex items-center gap-1 mt-0.5">
                  Contact Support <ArrowRight className="w-3 h-3" />
                </p>
              </div>
            </button>
          </aside>

          {/* MIDDLE COLUMN – APPOINTMENT DETAILS / CONFIRMATION */}
          <section className="lg:col-span-7 bg-[#043344]/95 rounded-2xl border border-white/15 p-5 sm:p-6 sn-card-shadow flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4 mb-5">
                <div>
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[#62D84E]/15 text-[#62D84E] flex items-center justify-center">
                      <CalendarIcon className="w-4 h-4" />
                    </div>
                    <h1 className="font-display text-xl font-extrabold text-white">
                      Book an Appointment
                    </h1>
                  </div>
                  <p className="text-xs sm:text-sm text-[#b6d0da] mt-1">
                    Select the department and preferred time to schedule your support appointment.
                  </p>
                </div>
                {currentUser && (
                  <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full bg-[#002633] text-xs font-semibold text-[#62D84E] border border-white/15">
                    Booking for: {currentUser.name}
                  </span>
                )}
              </div>

              {errorMsg && (
                <div className="mb-4 rounded-xl bg-[#D9534F]/20 border border-[#D9534F]/40 px-4 py-3 text-xs sm:text-sm text-[#ff8f8c] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {errorMsg}
                </div>
              )}

              {/* STEP 1 */}
              {step === 1 && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                  {/* Left Sub-column: Dropdowns */}
                  <div className="md:col-span-4 space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-[#9ec5d1] mb-1.5">
                        Department
                      </label>
                      {!currentUser && (
                        <p className="mb-2 text-[10px] text-[#9ec5d1]">
                          Sign in to load active departments and book an appointment.{' '}
                          <Link to="/login" className="font-bold text-[#62D84E] hover:underline">
                            Sign in
                          </Link>
                        </p>
                      )}
                      {currentUser && data.departments.filter((item) => item.active).length === 0 && (
                        <p className="mb-2 text-[10px] text-[#9ec5d1]">
                          No active support departments are available from the backend.
                        </p>
                      )}
                      <div className="relative">
                        <Users className="w-4 h-4 text-[#7cc4ff] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <select
                          value={department}
                          onChange={(e) => setDepartment(e.target.value as Department)}
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-white/20 bg-[#002633] text-xs sm:text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-[#62D84E]/50 focus:border-[#62D84E]"
                        >
                          {data.departments.filter((item) => item.active).map((item) => (
                            <option key={item.id} value={item.name}>
                              {item.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#9ec5d1] mb-1.5">
                        Support Category
                      </label>
                      <div className="relative">
                        <Heart className="w-4 h-4 text-[#5ce8dc] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <select
                          value={category}
                          onChange={(e) => setCategory(e.target.value as SupportCategory)}
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-white/20 bg-[#002633] text-xs sm:text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-[#62D84E]/50 focus:border-[#62D84E]"
                        >
                          {SUPPORT_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#9ec5d1] mb-1.5">
                        Appointment Type
                      </label>
                      <div className="relative">
                        <Video className="w-4 h-4 text-[#62D84E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <select
                          value={appointmentType}
                          onChange={(e) => setAppointmentType(e.target.value as AppointmentType)}
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-white/20 bg-[#002633] text-xs sm:text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-[#62D84E]/50 focus:border-[#62D84E]"
                        >
                          {(data.departments.find((item) => item.name === department)?.modes ?? APPOINTMENT_TYPES).map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Middle Sub-column: Interactive Calendar */}
                  <div className="md:col-span-4">
                    <label className="block text-xs font-bold text-[#9ec5d1] mb-1.5">
                      Select Date
                    </label>
                    <div className="rounded-xl border border-white/15 p-3 bg-[#002633]">
                      <div className="flex items-center justify-between mb-3">
                        <button
                          type="button"
                          onClick={handlePrevMonth}
                          aria-label="Previous month"
                          className="p-1 rounded-lg hover:bg-white/10 text-white"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <span className="text-xs sm:text-sm font-bold text-white">
                          {MONTH_NAMES[viewMonth]} {viewYear}
                        </span>
                        <button
                          type="button"
                          onClick={handleNextMonth}
                          aria-label="Next month"
                          className="p-1 rounded-lg hover:bg-white/10 text-white"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-[#9ec5d1] mb-1.5">
                        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                          <div key={d}>{d}</div>
                        ))}
                      </div>

                      <div className="grid grid-cols-7 gap-1 text-center">
                        {calendarDays.map((cell, idx) => {
                          if (!cell.day || !cell.ymd) {
                            return <div key={`empty-${idx}`} className="h-7" />;
                          }
                          const isSelected = selectedDate === cell.ymd;
                          return (
                            <button
                              key={cell.ymd}
                              type="button"
                              disabled={!cell.available}
                              onClick={() => setSelectedDate(cell.ymd!)}
                              className={`h-7 w-7 mx-auto rounded-full text-xs font-semibold flex items-center justify-center transition ${
                                isSelected
                                  ? 'bg-[#62D84E] text-[#002B3A] font-bold shadow-xs'
                                  : cell.available
                                    ? 'text-white hover:bg-[#62D84E]/20 cursor-pointer'
                                    : 'text-slate-600 cursor-not-allowed'
                              }`}
                            >
                              {cell.day}
                            </button>
                          );
                        })}
                      </div>
                      <p className="mt-2.5 pt-2 border-t border-white/10 text-[10px] text-[#9ec5d1] flex items-center justify-between">
                        <span>Selected:</span>
                        <strong className="text-[#62D84E]">{formatReadableDate(selectedDate)}</strong>
                      </p>
                    </div>
                  </div>

                  {/* Right Sub-column: Available Time Slots */}
                  <div className="md:col-span-4 space-y-2.5">
                    <label className="block text-xs font-bold text-[#9ec5d1] mb-1.5">
                      Preferred Time Slot
                    </label>
                    <p className="text-[10px] text-[#9ec5d1]">
                      The backend confirms availability when you submit. Conflicts outside your visible appointments may still be rejected.
                    </p>
                    <div className="space-y-2">
                      {TIME_SLOTS.map((slot) => {
                        const available = isSlotAvailable(department, selectedDate, slot);
                        const isSelected = selectedSlot === slot && available;

                        return (
                          <button
                            key={slot}
                            type="button"
                            disabled={!available}
                            onClick={() => setSelectedSlot(slot)}
                            className={`w-full px-3.5 py-2.5 rounded-full border text-xs font-semibold flex items-center justify-between transition ${
                              isSelected
                                ? 'bg-[#62D84E] border-[#62D84E] text-[#002B3A] font-bold shadow-sm cursor-pointer'
                                : available
                                  ? 'bg-[#002633] border-white/20 text-white hover:border-[#62D84E] hover:bg-[#62D84E]/10 cursor-pointer'
                                  : 'bg-[#001d27] border-white/10 text-slate-500 cursor-not-allowed line-through'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              {isSelected && (
                                <span className="w-4 h-4 rounded-full bg-[#002B3A] text-[#62D84E] flex items-center justify-center">
                                  <Check className="w-3 h-3 stroke-[3]" />
                                </span>
                              )}
                              {slot}
                            </span>
                            {!available && <span className="text-[10px] no-underline">Booked</span>}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={handleProceedToConfirm}
                      className="w-full mt-3 py-3 px-4 rounded-xl bg-[#62D84E] hover:bg-[#53c740] text-[#002B3A] font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition shadow-sm cursor-pointer"
                    >
                      <CalendarCheck className="w-4 h-4" />
                      Confirm Appointment
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 2 */}
              {step === 2 && (
                <div className="rounded-2xl bg-[#002633] border border-white/15 p-5 sm:p-6 space-y-5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display font-bold text-lg text-white">
                      Confirm Your Appointment Details
                    </h2>
                    <span className="px-2.5 py-1 rounded-full bg-[#62D84E]/15 text-[#62D84E] text-xs font-bold">
                      Step 2 of 3
                    </span>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4 bg-[#043344] rounded-xl p-4 border border-white/10 text-sm">
                    <div>
                      <p className="text-xs text-[#9ec5d1]">Department</p>
                      <p className="font-bold text-white">{department}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#9ec5d1]">Support Category</p>
                      <p className="font-bold text-white">{category}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#9ec5d1]">Appointment Type</p>
                      <p className="font-bold text-white">{appointmentType}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#9ec5d1]">Date &amp; Time Slot</p>
                      <p className="font-bold text-[#62D84E]">
                        {formatReadableDate(selectedDate)} • {selectedSlot}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-[#b6d0da]">
                    Your privacy is respected. Only the details needed to coordinate your support session are stored.
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="px-4 py-2.5 rounded-xl border border-white/25 text-xs sm:text-sm font-semibold text-white hover:bg-white/10 cursor-pointer"
                    >
                      ← Back to Edit
                    </button>
                    <button
                      type="button"
                      onClick={handleFinalizeBooking}
                      className="px-6 py-2.5 rounded-xl bg-[#62D84E] hover:bg-[#53c740] text-[#002B3A] text-xs sm:text-sm font-bold flex items-center gap-2 shadow-sm cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Confirm &amp; Save Appointment
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 3 */}
              {step === 3 && confirmedApt && (
                <div className="rounded-2xl bg-[#62D84E]/10 border border-[#62D84E]/40 p-6 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-full bg-[#62D84E] text-[#002B3A] flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-[#62D84E]">
                        Appointment Confirmed
                      </span>
                      <h2 className="font-display text-xl font-extrabold text-white">
                        Booking Reference: {confirmedApt.id}
                      </h2>
                      <p className="text-sm text-[#b6d0da] mt-1">
                        Your {confirmedApt.department} ({confirmedApt.type}) session is scheduled for{' '}
                        <strong className="text-white">
                          {formatReadableDate(confirmedApt.date)} at {confirmedApt.timeSlot}
                        </strong>
                        .
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3 pt-2">
                    <button
                      type="button"
                      onClick={resetForm}
                      className="px-4 py-2 rounded-xl bg-[#002633] border border-white/20 text-xs sm:text-sm font-semibold text-white hover:bg-white/10 cursor-pointer"
                    >
                      Book Another Appointment
                    </button>
                    <Link
                      to="/dashboard/student"
                      className="px-5 py-2 rounded-xl bg-[#62D84E] text-[#002B3A] text-xs sm:text-sm font-bold hover:bg-[#53c740]"
                    >
                      Go to My Dashboard →
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* RIGHT COLUMN – YOUR WELLBEING MATTERS CARD */}
          <aside className="lg:col-span-3 relative overflow-hidden rounded-2xl border border-[#62D84E]/30 p-6 sn-card-shadow flex flex-col justify-between bg-gradient-to-br from-[#043b4d] via-[#033140] to-[#02232f]">
            <div className="relative z-10 space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#62D84E]/15 text-[#62D84E] border border-[#62D84E]/30 flex items-center justify-center mx-auto">
                <ShieldCheck className="w-7 h-7" />
              </div>

              <div className="text-center">
                <h2 className="font-display font-extrabold text-xl text-white leading-snug">
                  Your Wellbeing Matters
                </h2>
                <p className="text-xs sm:text-sm text-[#b6d0da] mt-2 leading-relaxed">
                  SECOND CHANCE ensures you always have another opportunity to get the support you need.
                </p>
              </div>

              <div className="space-y-3 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('/app/recovery')}
                  className="w-full flex items-center gap-2.5 text-left text-xs sm:text-sm font-semibold text-white hover:text-[#62D84E] transition cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#62D84E] shrink-0" />
                  Reschedule Easily
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/app/recovery?action=callback')}
                  className="w-full flex items-center gap-2.5 text-left text-xs sm:text-sm font-semibold text-white hover:text-[#62D84E] transition cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#62D84E] shrink-0" />
                  Request a Callback
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/app/services')}
                  className="w-full flex items-center gap-2.5 text-left text-xs sm:text-sm font-semibold text-white hover:text-[#62D84E] transition cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#62D84E] shrink-0" />
                  Explore Other Support Options
                </button>
              </div>
            </div>

            <div
              className="pointer-events-none absolute -bottom-10 -right-10 w-44 h-36 rounded-full opacity-35"
              style={{
                background: 'linear-gradient(135deg, #62D84E 0%, #15966A 45%, #002B3A 100%)',
              }}
            />
          </aside>
        </div>

        {/* UPCOMING APPOINTMENTS SECTION */}
        <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-5 sm:p-6 sn-card-shadow">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div className="flex items-center gap-2.5">
              <BarChart2 className="w-5 h-5 text-[#62D84E]" />
              <h2 className="font-display font-bold text-lg text-white">
                Your Upcoming Appointments
              </h2>
            </div>
            <Link
              to="/dashboard/student"
              className="text-xs sm:text-sm font-bold text-[#62D84E] hover:underline inline-flex items-center gap-1"
            >
              View All <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/15 text-xs font-bold text-[#9ec5d1]">
                  <th className="py-3 pr-4">Date &amp; Time</th>
                  <th className="py-3 pr-4">Department</th>
                  <th className="py-3 pr-4">Type</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-sm">
                {studentAppointments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#9ec5d1]">
                      {currentUser ? (
                        'No appointments scheduled yet. Use the form above to book your first session.'
                      ) : (
                        <>
                          Please{' '}
                          <Link to="/login" className="font-bold text-[#62D84E] hover:underline">
                            Sign In
                          </Link>{' '}
                          to view your personal upcoming appointments.
                        </>
                      )}
                    </td>
                  </tr>
                ) : (
                  studentAppointments.map((apt) => (
                    <tr key={apt.id} className="hover:bg-white/5 transition">
                      <td className="py-3.5 pr-4 font-semibold text-white whitespace-nowrap">
                        {formatReadableDate(apt.date)} • {apt.timeSlot.split(' – ')[0]}
                      </td>
                      <td className="py-3.5 pr-4 text-[#b6d0da]">{apt.department}</td>
                      <td className="py-3.5 pr-4">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#002633] border border-white/15 text-white">
                          {renderTypeIcon(apt.type)}
                          {apt.type}
                        </span>
                      </td>
                      <td className="py-3.5 pr-4">
                        <StatusBadge status={apt.status} />
                      </td>
                      <td className="py-3.5 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => setDetailModalApt(apt)}
                          className="px-3.5 py-1.5 rounded-lg border border-[#62D84E]/45 text-xs font-bold text-[#62D84E] hover:bg-[#62D84E]/15 transition cursor-pointer"
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* VIEW DETAILS MODAL */}
      {detailModalApt && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#043344] text-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-white/15 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <p className="text-xs font-bold text-[#62D84E]">{detailModalApt.id}</p>
                <h3 className="font-display font-bold text-lg text-white">Appointment Details</h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailModalApt(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm bg-[#002633] p-4 rounded-xl border border-white/10">
              <div>
                <p className="text-xs text-[#9ec5d1]">Student</p>
                <p className="font-semibold text-white">{detailModalApt.studentName}</p>
              </div>
              <div>
                <p className="text-xs text-[#9ec5d1]">Department</p>
                <p className="font-semibold text-white">{detailModalApt.department}</p>
              </div>
              <div>
                <p className="text-xs text-[#9ec5d1]">Category</p>
                <p className="font-semibold text-white">{detailModalApt.category}</p>
              </div>
              <div>
                <p className="text-xs text-[#9ec5d1]">Type</p>
                <p className="font-semibold text-white">{detailModalApt.type}</p>
              </div>
              <div>
                <p className="text-xs text-[#9ec5d1]">Date &amp; Time</p>
                <p className="font-semibold text-white">
                  {formatReadableDate(detailModalApt.date)} ({detailModalApt.timeSlot})
                </p>
              </div>
              <div>
                <p className="text-xs text-[#9ec5d1]">Status</p>
                <StatusBadge status={detailModalApt.status} />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              {detailModalApt.status === 'Confirmed' &&
              currentUser &&
              ['staff', 'coordinator', 'admin'].includes(currentUser.role) ? (
                <button
                  type="button"
                  onClick={async () => {
                    const recoveryCase = await simulateMissedAppointment(detailModalApt.id);
                    if (!recoveryCase) return;
                    setDetailModalApt(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#E89B32]/20 text-[#ffc368] border border-[#E89B32]/40 text-xs font-bold hover:bg-[#E89B32]/30 transition cursor-pointer"
                >
                  Mark Missed → Create Recovery Case
                </button>
              ) : detailModalApt.status === 'Confirmed' && currentUser?.role === 'student' ? (
                <span className="text-xs text-[#9ec5d1]">
                  Missed appointments are recorded by support staff.
                </span>
              ) : detailModalApt.recoveryCaseId && currentUser?.role === 'student' ? (
                <button
                  type="button"
                  onClick={() => {
                    setDetailModalApt(null);
                    navigate('/app/recovery');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#62D84E] text-[#002B3A] text-xs font-bold hover:bg-[#53c740] cursor-pointer"
                >
                  Open Recovery Case ({detailModalApt.recoveryCaseId}) →
                </button>
              ) : (
                <span />
              )}

              <button
                type="button"
                onClick={() => setDetailModalApt(null)}
                className="px-4 py-2 rounded-xl bg-white/10 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NEED HELP MODAL */}
      {helpModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#043344] text-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-white/15 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-white">
                University Support Help Desk
              </h3>
              <button
                type="button"
                onClick={() => setHelpModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10"
              >
                <X className="w-5 h-5 text-slate-300" />
              </button>
            </div>
            <p className="text-sm text-[#b6d0da]">
              Need immediate assistance scheduling or choosing the right department? Reach our Student Support Desk directly:
            </p>
            <div className="space-y-2.5 text-sm bg-[#002633] p-4 rounded-xl border border-white/10">
              <p className="flex items-center gap-2 font-medium text-white">
                <Phone className="w-4 h-4 text-[#62D84E]" /> Campus Support Line: +1 (800) 555-0194
              </p>
              <p className="flex items-center gap-2 font-medium text-white">
                <MapPin className="w-4 h-4 text-[#7cc4ff]" /> Student Wellbeing Hub, Building B, Room 204
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Link
                to="/app/services"
                onClick={() => setHelpModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#62D84E] text-[#002B3A] text-xs font-bold"
              >
                Browse Support Services
              </Link>
              <button
                type="button"
                onClick={() => setHelpModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-white/10 text-xs font-semibold text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
