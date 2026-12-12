import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CalendarPlus,
  HeartHandshake,
  LayoutDashboard,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Users,
  CheckCircle2,
} from 'lucide-react';
import { AppShellHeader } from '../components/AppShellHeader';
import { usePlatform } from '../context/PlatformContext';

export const SecondChanceAppHome: React.FC = () => {
  const { currentUser } = usePlatform();
  const navigate = useNavigate();

  const roleDestination =
    currentUser?.role === 'staff'
      ? '/dashboard/staff'
      : currentUser?.role === 'coordinator'
        ? '/dashboard/coordinator'
        : currentUser?.role === 'admin'
          ? '/dashboard/admin'
          : '/dashboard/student';

  return (
    <div className="min-h-screen flex flex-col sn-hero-gradient text-white">
      <AppShellHeader showCampusBanner />

      <main className="flex-1 max-w-[1380px] w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Welcome / Role Action Banner */}
        <section className="rounded-2xl bg-[#043344]/95 border border-white/15 p-6 sm:p-8 sn-card-shadow">
          <div className="grid lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-4">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#62D84E]/15 text-[#62D84E] border border-[#62D84E]/30 text-xs font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                University Student Support &amp; Recovery Portal
              </span>
              <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white leading-tight">
                Welcome to <span className="text-[#62D84E]">SECOND CHANCE</span>
              </h1>
              <p className="text-[#b6d0da] text-sm sm:text-base leading-relaxed">
                Whether you are scheduling a new support session, reconnecting after a missed appointment,
                or coordinating cross-department student care, SECOND CHANCE keeps every pathway open.
              </p>

              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('/app/appointments')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#62D84E] text-[#002B3A] font-bold text-sm hover:bg-[#53c740] transition cursor-pointer"
                >
                  <CalendarPlus className="w-4 h-4" />
                  Book an Appointment
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/app/recovery')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#002B3A] border border-white/20 text-white font-semibold text-sm hover:bg-white/10 transition cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4 text-[#62D84E]" />
                  Recover Missed Appointment
                </button>
                {currentUser ? (
                  <Link
                    to={roleDestination}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-[#62D84E]/50 text-[#62D84E] font-semibold text-sm hover:bg-[#62D84E]/10 transition"
                  >
                    <LayoutDashboard className="w-4 h-4" />
                    Open My {currentUser.role.toUpperCase()} Dashboard
                  </Link>
                ) : (
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-white/25 text-white font-semibold text-sm hover:bg-white/10 transition"
                  >
                    Sign In to Portal →
                  </Link>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 grid grid-cols-2 gap-3.5">
              <div className="rounded-xl bg-[#002B3A]/85 p-4 border border-white/12">
                <CalendarPlus className="w-6 h-6 text-[#7cc4ff] mb-2" />
                <h3 className="font-bold text-sm text-white">5 Support Units</h3>
                <p className="text-xs text-[#9ec5d1] mt-1">
                  Counselling, Academic, Career, Financial &amp; Wellbeing.
                </p>
              </div>
              <div className="rounded-xl bg-[#002B3A]/85 p-4 border border-white/12">
                <RefreshCw className="w-6 h-6 text-[#62D84E] mb-2" />
                <h3 className="font-bold text-sm text-white">Instant Recovery</h3>
                <p className="text-xs text-[#9ec5d1] mt-1">
                  Reschedule, request callback, or pick alternative support.
                </p>
              </div>
              <div className="rounded-xl bg-[#002B3A]/85 p-4 border border-white/12">
                <Users className="w-6 h-6 text-[#5ce8dc] mb-2" />
                <h3 className="font-bold text-sm text-white">Joined-Up Care</h3>
                <p className="text-xs text-[#9ec5d1] mt-1">
                  Track 03 cross-department referrals with acknowledgments.
                </p>
              </div>
              <div className="rounded-xl bg-[#002B3A]/85 p-4 border border-white/12">
                <HeartHandshake className="w-6 h-6 text-[#62D84E] mb-2" />
                <h3 className="font-bold text-sm text-white">Privacy First</h3>
                <p className="text-xs text-[#9ec5d1] mt-1">
                  No diagnostic labels, no risk scores, no blame.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Three Clear Pathways */}
        <section className="grid md:grid-cols-3 gap-6">
          <div className="bg-[#043344]/95 rounded-2xl p-6 border border-white/15 sn-card-shadow flex flex-col justify-between">
            <div>
              <div className="w-11 h-11 rounded-xl bg-[#62D84E]/15 text-[#62D84E] flex items-center justify-center mb-4">
                <CalendarPlus className="w-5 h-5" />
              </div>
              <h2 className="font-display font-bold text-lg text-white">
                1. Schedule Support Session
              </h2>
              <p className="text-sm text-[#b6d0da] mt-2 leading-relaxed">
                Choose your university department, support category, preferred mode (In-Person, Online, or Phone), and live calendar slot.
              </p>
            </div>
            <Link
              to="/app/appointments"
              className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-[#62D84E] hover:underline"
            >
              Go to Appointment Booking <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="bg-[#043344]/95 rounded-2xl p-6 border border-white/15 sn-card-shadow flex flex-col justify-between">
            <div>
              <div className="w-11 h-11 rounded-xl bg-[#1769AA]/35 text-[#7cc4ff] flex items-center justify-center mb-4">
                <PhoneCall className="w-5 h-5" />
              </div>
              <h2 className="font-display font-bold text-lg text-white">
                2. Reconnect After a Missed Slot
              </h2>
              <p className="text-sm text-[#b6d0da] mt-2 leading-relaxed">
                Missed an appointment? No explanation needed. Reschedule in one click, request a friendly callback, or switch support format.
              </p>
            </div>
            <Link
              to="/app/recovery"
              className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-[#7cc4ff] hover:underline"
            >
              Open Recovery Options <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="bg-[#043344]/95 rounded-2xl p-6 border border-white/15 sn-card-shadow flex flex-col justify-between">
            <div>
              <div className="w-11 h-11 rounded-xl bg-[#00B8A9]/20 text-[#5ce8dc] flex items-center justify-center mb-4">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <h2 className="font-display font-bold text-lg text-white">
                3. Role-Based Case Management
              </h2>
              <p className="text-sm text-[#b6d0da] mt-2 leading-relaxed">
                Sign in as Student, Support Staff, Coordinator, or Administrator to access your role-specific workspace.
              </p>
            </div>
            <Link
              to="/login"
              className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-[#5ce8dc] hover:underline"
            >
              Select Role &amp; Sign In <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
};
