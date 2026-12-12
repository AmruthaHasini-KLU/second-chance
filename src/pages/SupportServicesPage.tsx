import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  Coins,
  HeartHandshake,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { AppShellHeader } from '../components/AppShellHeader';
import { usePlatform } from '../context/PlatformContext';

export const SupportServicesPage: React.FC = () => {
  const { currentUser, data } = usePlatform();
  const serviceDescriptions = [
    {
      name: 'Student Counselling',
      desc: 'Confidential, supportive 1-on-1 conversations for personal stress, life transitions, and campus wellbeing.',
      modes: ['In-Person', 'Online', 'Phone Consultation'],
      icon: HeartHandshake,
    },
    {
      name: 'Academic Support',
      desc: 'Study coaching, exam preparation strategies, academic adjustment planning, and faculty liaison.',
      modes: ['In-Person', 'Online'],
      icon: BookOpen,
    },
    {
      name: 'Career Guidance',
      desc: 'CV reviews, internship matching, interview preparation, and post-graduation pathway planning.',
      modes: ['Online', 'In-Person'],
      icon: Briefcase,
    },
    {
      name: 'Financial Support',
      desc: 'Emergency bursary guidance, tuition installment advice, and cost-of-living support referrals.',
      modes: ['Phone Consultation', 'In-Person', 'Online'],
      icon: Coins,
    },
    {
      name: 'Student Wellbeing',
      desc: 'Holistic campus belonging, peer drop-in hubs, and joined-up multi-department care coordination.',
      modes: ['In-Person', 'Online', 'Phone Consultation'],
      icon: Users,
    },
  ];
  const services = currentUser
    ? data.departments
        .filter((department) => department.active)
        .map((department) => {
          const description = serviceDescriptions.find((item) => item.name === department.name);
          return {
            name: department.name,
            desc: description?.desc ?? 'University support service.',
            modes: department.modes,
            icon: description?.icon ?? Users,
          };
        })
    : serviceDescriptions;

  return (
    <div className="min-h-screen flex flex-col sn-hero-gradient text-white">
      <AppShellHeader showCampusBanner />

      <main className="flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-[#62D84E]">
              Connected University Departments
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-1">
              University Support Services Directory
            </h1>
            <p className="text-sm text-[#b6d0da] mt-1">
              Explore university support options and reconnect with the appropriate campus team.
            </p>
            {!currentUser && (
              <p className="mt-2 text-xs text-[#9ec5d1]">
                Service descriptions are informational. Sign in to view active departments and appointment modes from the backend.
              </p>
            )}
          </div>
          <Link
            to="/app/appointments"
            className="px-5 py-2.5 rounded-full bg-[#62D84E] text-[#002B3A] text-sm font-bold hover:bg-[#53c740] inline-flex items-center gap-2 self-start"
          >
            Book Any Service <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {services.length === 0 && currentUser && (
            <p className="rounded-xl border border-white/10 bg-[#043344]/95 p-5 text-sm text-[#9ec5d1]">
              No active support departments are available.
            </p>
          )}
          {services.map((s) => {
            const Icon = s.icon;
            return (
              <div
                key={s.name}
                className="bg-[#043344]/95 rounded-2xl p-6 border border-white/15 sn-card-shadow flex flex-col justify-between"
              >
                <div>
                  <div className="w-11 h-11 rounded-xl bg-[#002B3A] text-[#62D84E] border border-[#62D84E]/30 flex items-center justify-center mb-4">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h2 className="font-display font-bold text-lg text-white">{s.name}</h2>
                  <p className="text-sm text-[#b6d0da] mt-2 leading-relaxed">{s.desc}</p>
                  <div className="flex flex-wrap gap-1.5 mt-4">
                    {s.modes.map((m) => (
                      <span
                        key={m}
                        className="px-2.5 py-0.5 rounded-full bg-[#002B3A] border border-white/15 text-[11px] font-semibold text-[#9ec5d1]"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                </div>

                <Link
                  to="/app/appointments"
                  className="mt-5 pt-4 border-t border-white/10 text-xs font-bold text-[#62D84E] hover:underline inline-flex items-center gap-1"
                >
                  Schedule with {s.name} <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            );
          })}

          <div className="rounded-2xl bg-[#00222e] border border-[#62D84E]/35 text-white p-6 flex flex-col justify-between">
            <div>
              <ShieldCheck className="w-9 h-9 text-[#62D84E] mb-3" />
              <h2 className="font-display font-bold text-lg">Privacy &amp; Respect Charter</h2>
              <p className="text-xs sm:text-sm text-[#b6d0da] mt-2 leading-relaxed">
                SECOND CHANCE never assigns mental-health risk scores, never diagnoses students, and never forces explanations for missed sessions.
              </p>
            </div>
            <Link
              to="/app/about"
              className="mt-5 text-xs font-bold text-[#62D84E] hover:underline inline-flex items-center gap-1"
            >
              Read Privacy Principles <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
};
