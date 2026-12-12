import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  Globe,
  HeartHandshake,
  Layers,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
  Menu,
  GitBranch,
  FileCheck2,
} from 'lucide-react';
import { Logo } from '../components/Logo';

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const workflowSteps = [
    { step: '01', label: 'Appointment Booked', icon: CalendarCheck },
    { step: '02', label: 'Appointment Missed', icon: Bell },
    { step: '03', label: 'Recovery Case Created', icon: Layers },
    { step: '04', label: 'Student Notified', icon: Sparkles },
    { step: '05', label: 'Student Reconnects', icon: HeartHandshake },
    { step: '06', label: 'Department Follow-up', icon: GitBranch },
    { step: '07', label: 'Support Confirmed', icon: FileCheck2 },
  ];

  const benefits = [
    {
      title: 'Recovery Without Blame',
      desc: 'Supportive, stigma-free outreach invites students back into care without forcing them to justify why they missed a session.',
      icon: HeartHandshake,
      accent: 'bg-[#62D84E]/15 text-[#62D84E]',
    },
    {
      title: 'No Silent Closure',
      desc: 'Missed appointments never vanish into closed logs. Every missed booking automatically initiates an active recovery workflow.',
      icon: ShieldCheck,
      accent: 'bg-[#1769AA]/35 text-[#7cc4ff]',
    },
    {
      title: 'Connected Department Support',
      desc: 'Counselling, Academic Support, Career Guidance, Financial Support, and Wellbeing teams collaborate through Track 03 referrals.',
      icon: Users,
      accent: 'bg-[#00B8A9]/25 text-[#5ce8dc]',
    },
    {
      title: 'Verified Support Recovery',
      desc: 'Coordinators track every task, handoff acknowledgment, and confirmed outcome until the student truly receives support.',
      icon: CheckCircle2,
      accent: 'bg-[#62D84E]/15 text-[#62D84E]',
    },
  ];

  const scrollToSection = (id: string) => {
    setMobileOpen(false);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col sn-hero-gradient text-white">
      {/* Dark Teal Enterprise Navigation Bar */}
      <header className="bg-[#002B3A] text-white sticky top-0 z-50 border-b border-white/10">
        <div className="w-full px-4 sm:px-6 lg:px-8 h-[68px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-5">
            <Link to="/" className="shrink-0 flex items-center gap-3">
              <img
                src="/servicenow-logo.png"
                alt="ServiceNow"
                className="h-[18px] sm:h-[20px] w-auto object-contain"
              />
              <span className="h-5 w-px bg-white/25" />
              <Logo size="md" />
            </Link>

            <nav className="hidden xl:flex items-center gap-1 text-sm font-medium text-slate-200">
              <button
                type="button"
                onClick={() => scrollToSection('hero')}
                className="px-3 py-2 rounded-lg hover:text-white hover:bg-white/5 transition"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('overview')}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg hover:text-white hover:bg-white/5 transition"
              >
                Products <ChevronDown className="w-3.5 h-3.5 opacity-75" />
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('benefits')}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg hover:text-white hover:bg-white/5 transition"
              >
                Solutions <ChevronDown className="w-3.5 h-3.5 opacity-75" />
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('workflow')}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg hover:text-white hover:bg-white/5 transition"
              >
                Support <ChevronDown className="w-3.5 h-3.5 opacity-75" />
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('impact')}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg hover:text-white hover:bg-white/5 transition"
              >
                Resources <ChevronDown className="w-3.5 h-3.5 opacity-75" />
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('cta')}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg hover:text-white hover:bg-white/5 transition"
              >
                Company <ChevronDown className="w-3.5 h-3.5 opacity-75" />
              </button>

              {/* Highlighted SECOND CHANCE Nav Item beside Company */}
              <Link
                to="/app"
                className="ml-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#003B4D] border border-[#62D84E]/60 text-[#62D84E] font-bold text-xs tracking-wide hover:bg-[#62D84E] hover:text-[#002B3A] transition"
              >
                <Sparkles className="w-3.5 h-3.5" />
                SECOND CHANCE
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => scrollToSection('overview')}
              aria-label="Search platform"
              className="hidden sm:inline-flex p-2 rounded-full text-slate-300 hover:text-white hover:bg-white/10 transition"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/app/about')}
              aria-label="Campus Region"
              className="hidden sm:inline-flex p-2 rounded-full text-slate-300 hover:text-white hover:bg-white/10 transition"
            >
              <Globe className="w-4 h-4" />
            </button>
            <Link
              to="/login"
              className="hidden sm:inline-flex px-3.5 py-2 text-sm font-semibold text-white hover:text-[#62D84E] transition"
            >
              Login
            </Link>
            {/* Get Started -> directly navigates to the Appointment Booking UI (Image 2) */}
            <button
              type="button"
              onClick={() => navigate('/app/appointments')}
              className="px-4 sm:px-5 py-2 rounded-full bg-[#62D84E] text-[#002B3A] text-xs sm:text-sm font-bold hover:bg-[#53c740] transition shadow-sm cursor-pointer"
            >
              Get Started
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="xl:hidden p-2 rounded-lg text-slate-200 hover:bg-white/10"
              aria-label="Menu"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        {mobileOpen && (
          <div className="xl:hidden bg-[#003B4D] border-t border-white/10 px-4 py-4 space-y-2 text-sm">
            <button type="button" onClick={() => scrollToSection('overview')} className="block w-full text-left py-2 text-slate-100">
              Products & Overview
            </button>
            <button type="button" onClick={() => scrollToSection('benefits')} className="block w-full text-left py-2 text-slate-100">
              Solutions
            </button>
            <button type="button" onClick={() => scrollToSection('workflow')} className="block w-full text-left py-2 text-slate-100">
              How It Works
            </button>
            <Link to="/app" className="block py-2 font-bold text-[#62D84E]">
              Open SECOND CHANCE App →
            </Link>
            <Link to="/login" className="block py-2 text-white">
              Sign In
            </Link>
          </div>
        )}

        {/* ServiceNow-inspired Bright Green Announcement Strip */}
        <div className="bg-[#62D84E] text-[#002B3A] py-2 px-4">
          <div className="max-w-[1360px] mx-auto flex flex-wrap items-center justify-center gap-3 text-xs sm:text-sm font-semibold">
            <span>
              <strong>SECOND CHANCE</strong> — Track 03: Joined-Up Case Management Innovation Platform
            </span>
            <Link
              to="/app"
              className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#002B3A] text-white text-xs font-bold hover:bg-[#003B4D] transition"
            >
              Explore Live Platform
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* HERO SECTION (Inspired by Image 1 with SECOND CHANCE Bold Branding) */}
      <section id="hero" className="sn-hero-gradient text-white pt-14 pb-16 lg:pt-20 lg:pb-24 overflow-hidden">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Copy */}
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-[#62D84E]">
                <Sparkles className="w-3.5 h-3.5" />
                SECOND CHANCE • Missed Support Recovery System
              </div>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-[56px] font-extrabold leading-[1.08] tracking-tight">
                Every Missed Appointment Deserves a{' '}
                <span className="text-[#62D84E]">Second Chance.</span>
              </h1>

              <p className="text-base sm:text-lg text-slate-200 leading-relaxed max-w-xl">
                Reconnect students with the support they need.{' '}
                <strong className="text-white">SECOND CHANCE</strong> transforms missed appointments
                into meaningful recovery journeys through automated follow-ups and connected university
                support teams.
              </p>

              <p className="text-xs sm:text-sm italic text-[#9ec5d1] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#62D84E]" />
                “Never let a missed appointment become a missed opportunity for support.”
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('/app')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#62D84E] text-[#002B3A] font-bold text-sm sm:text-base hover:bg-[#53c740] transition shadow-lg cursor-pointer"
                >
                  Explore SECOND CHANCE
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Right Visual: Campus + Enterprise SECOND CHANCE Dashboard Preview (replaces ServiceNow card in Image 1) */}
            <div className="lg:col-span-6 relative">
              <div className="relative rounded-2xl bg-gradient-to-br from-[#0e4d64] to-[#002B3A] p-3 sm:p-4 border border-white/15 shadow-2xl">
                {/* Campus banner strip at top of preview */}
                <div className="relative h-36 sm:h-44 rounded-xl overflow-hidden mb-3">
                  <img
                    src="/campus-banner.jpg"
                    alt="University campus support center"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#002B3A]/90 via-[#003B4D]/55 to-transparent flex items-end p-4">
                    <div>
                      <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#62D84E] text-[#002B3A] text-[10px] font-extrabold uppercase tracking-wider mb-1">
                        SECOND CHANCE
                      </span>
                      <h3 className="text-white font-display font-extrabold text-lg sm:text-xl leading-tight">
                        Joined-Up Student Support Hub
                      </h3>
                    </div>
                  </div>
                </div>

                {/* Clean Enterprise Dashboard Window Card */}
                <div className="rounded-xl bg-[#032937] text-white p-4 sm:p-5 border border-white/15 shadow-lg">
                  <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-3">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#62D84E]" />
                      <span className="font-display font-extrabold text-sm text-white tracking-tight">
                        SECOND CHANCE <span className="font-semibold text-[#7cc4ff]">Case Engine</span>
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#62D84E]/15 text-[#62D84E] border border-[#62D84E]/30">
                      Track 03 Live Workflow
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 mb-3">
                    <div className="rounded-lg bg-[#003B4D] p-2.5 border border-white/10">
                      <p className="text-[10px] font-semibold text-[#9ec5d1] uppercase">Auto-Recovery</p>
                      <p className="text-base font-extrabold text-white mt-0.5">Active</p>
                    </div>
                    <div className="rounded-lg bg-[#003B4D] p-2.5 border border-white/10">
                      <p className="text-[10px] font-semibold text-[#9ec5d1] uppercase">Departments</p>
                      <p className="text-base font-extrabold text-[#7cc4ff] mt-0.5">5 Connected</p>
                    </div>
                    <div className="rounded-lg bg-[#003B4D] p-2.5 border border-white/10">
                      <p className="text-[10px] font-semibold text-[#9ec5d1] uppercase">Silent Closure</p>
                      <p className="text-base font-extrabold text-[#62D84E] mt-0.5">0% Allowed</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-lg bg-[#002B3A] text-white px-3.5 py-2.5">
                    <div className="text-xs">
                      <span className="text-[#62D84E] font-bold">Ready to test?</span>{' '}
                      <span className="text-slate-200">Book or recover an appointment live</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/app/appointments')}
                      className="px-3 py-1 rounded-full bg-[#62D84E] text-[#002B3A] text-xs font-bold hover:bg-[#53c740] transition cursor-pointer"
                    >
                      Open Booking →
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* PROJECT INTRODUCTION */}
      <section id="overview" className="py-16 lg:py-20 bg-[#022633]/75 border-t border-white/10">
        <div className="max-w-[1180px] mx-auto px-4 sm:px-6">
          <div className="grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-4">
              <span className="inline-block text-xs font-bold uppercase tracking-widest text-[#62D84E]">
                The Challenge & Our Solution
              </span>
              <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white leading-tight">
                Support Should Never Stop at a Missed Appointment.
              </h2>
              <p className="text-[#b6d0da] text-base leading-relaxed">
                Across universities, thousands of support appointments are missed every semester due to
                scheduling conflicts, overwhelm, or unexpected emergencies. Traditional systems simply
                mark the slot as <span className="font-semibold text-white">“No-Show”</span> and
                close the record—leaving vulnerable students disconnected.
              </p>
              <p className="text-[#b6d0da] text-base leading-relaxed">
                <strong className="text-[#62D84E]">SECOND CHANCE</strong> replaces silent closure with
                automated, compassionate recovery workflows. One missed appointment triggers an instant
                recovery case, easy student reconnection options, and joined-up coordination across
                Counselling, Academic, Career, Financial, and Wellbeing teams.
              </p>
            </div>

            <div className="lg:col-span-6 grid sm:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-[#043344] p-6 border border-white/15">
                <p className="text-xs font-bold uppercase tracking-wider text-[#ff8f8c] mb-2">
                  Legacy Process
                </p>
                <h3 className="font-bold text-lg text-white mb-2">Disconnected & Silent</h3>
                <ul className="space-y-2 text-sm text-[#b6d0da]">
                  <li>• Appointment marked missed & closed</li>
                  <li>• Student left to re-navigate intake alone</li>
                  <li>• Siloed department notes & zero handoffs</li>
                </ul>
              </div>
              <div className="rounded-2xl bg-[#003B4D] text-white p-6 border border-[#62D84E]/40 shadow-lg">
                <p className="text-xs font-bold uppercase tracking-wider text-[#62D84E] mb-2">
                  SECOND CHANCE (Track 03)
                </p>
                <h3 className="font-bold text-lg text-white mb-2">Joined-Up Recovery</h3>
                <ul className="space-y-2 text-sm text-slate-200">
                  <li>• Automatic recovery case & gentle outreach</li>
                  <li>• 1-click reschedule, callback, or alt support</li>
                  <li>• Coordinated referrals & verified outcomes</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* KEY BENEFITS */}
      <section id="benefits" className="py-16 lg:py-20 bg-[#002B3A]/70 border-t border-white/10">
        <div className="max-w-[1260px] mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs font-bold uppercase tracking-widest text-[#62D84E]">
              Platform Capabilities
            </span>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white mt-2">
              Designed for Student Trust & Enterprise Coordination
            </h2>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {benefits.map((b) => {
              const Icon = b.icon;
              return (
                <div
                  key={b.title}
                  className="bg-[#043344] rounded-2xl p-6 border border-white/15 sn-card-shadow sn-card-shadow-hover"
                >
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center mb-4 ${b.accent}`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <h3 className="font-display font-bold text-lg text-white mb-2">{b.title}</h3>
                  <p className="text-sm text-[#b6d0da] leading-relaxed">{b.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="workflow" className="py-16 lg:py-20 bg-[#022633]/75 border-t border-white/10">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs font-bold uppercase tracking-widest text-[#62D84E]">
              End-to-End Recovery Journey
            </span>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white mt-2">
              How SECOND CHANCE Works
            </h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {workflowSteps.map((item, idx) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="relative rounded-2xl bg-[#043344] border border-white/15 p-4 flex flex-col items-center text-center"
                >
                  <span className="text-[11px] font-bold text-[#62D84E] mb-2">STEP {item.step}</span>
                  <div className="w-11 h-11 rounded-full bg-[#002B3A] text-[#62D84E] border border-[#62D84E]/40 flex items-center justify-center mb-3">
                    <Icon className="w-5 h-5" />
                  </div>
                  <p className="text-xs sm:text-sm font-bold text-white leading-snug">{item.label}</p>
                  {idx < workflowSteps.length - 1 && (
                    <ArrowRight className="hidden lg:block w-4 h-4 text-[#62D84E] absolute -right-2.5 top-1/2 -translate-y-1/2 bg-[#002B3A] rounded-full z-10" />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* IMPACT SECTION */}
      <section id="impact" className="py-16 bg-[#002B3A] text-white border-t border-white/10">
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <span className="inline-block px-3 py-1 rounded-full bg-white/10 text-[#62D84E] text-xs font-bold uppercase tracking-wider">
                Sample Impact Data
              </span>
              <h2 className="font-display text-3xl font-extrabold mt-3">
                Measurable Student Reconnection Impact
              </h2>
            </div>
            <p className="text-xs text-[#9ec5d1] max-w-sm">
              * Figures below represent sample platform metrics.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              { value: '78.4%', label: 'Sample Recovery Rate', sub: 'Within 72 hours of missed slot' },
              { value: '5 Teams', label: 'Connected Departments', sub: 'Unified Track 03 referrals' },
              { value: '14.2 hrs', label: 'Avg. Time to Reconnect', sub: 'Sample baseline' },
              { value: '100%', label: 'Zero Silent Closures', sub: 'Every missed slot tracked' },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl bg-[#043344] border border-white/15 p-6"
              >
                <p className="font-display text-3xl sm:text-4xl font-extrabold text-[#62D84E]">
                  {stat.value}
                </p>
                <p className="text-sm font-bold text-white mt-2">{stat.label}</p>
                <p className="text-xs text-[#9ec5d1] mt-1">{stat.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FINAL CALL TO ACTION */}
      <section id="cta" className="py-16 lg:py-20 bg-[#003B4D]/60 border-t border-white/10">
        <div className="max-w-[960px] mx-auto px-4 sm:px-6 text-center">
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
            Give Every Student Another Opportunity to Connect.
          </h2>
          <p className="text-[#b6d0da] mt-3 max-w-xl mx-auto">
            Experience the complete Student, Support Staff, Track 03 Coordinator, and Administrator workflows in our interactive platform.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-4">
            <button
              type="button"
              onClick={() => navigate('/app')}
              className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-[#62D84E] text-[#002B3A] font-bold text-base hover:bg-[#53c740] transition shadow-md cursor-pointer"
            >
              Explore SECOND CHANCE
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/app/appointments')}
              className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-[#043344] border border-white/25 text-white font-semibold text-base hover:bg-white/10 transition cursor-pointer"
            >
              Book an Appointment
            </button>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="bg-[#002B3A] text-slate-300 py-10 border-t border-white/10 mt-auto">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <Logo size="sm" subtext="The Missed Support Recovery System" />
            <p className="text-xs text-slate-400 mt-2 max-w-md">
              Built for Track 03 – Joined-Up Case Management. Design language inspired by ServiceNow enterprise experiences (independent prototype; not an official ServiceNow product).
            </p>
          </div>
          <div className="flex flex-wrap gap-5 text-xs font-medium">
            <Link to="/app" className="hover:text-[#62D84E]">SECOND CHANCE App</Link>
            <Link to="/app/appointments" className="hover:text-[#62D84E]">Book Appointment</Link>
            <Link to="/app/recovery" className="hover:text-[#62D84E]">Recovery Portal</Link>
            <Link to="/login" className="hover:text-[#62D84E]">Role Login</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
