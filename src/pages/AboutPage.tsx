import React from 'react';
import { Link } from 'react-router-dom';
import { Database, Lock, Server, ShieldCheck, CheckCircle2, ArrowRight } from 'lucide-react';
import { AppShellHeader } from '../components/AppShellHeader';

export const AboutPage: React.FC = () => {
  return (
    <div className="min-h-screen flex flex-col sn-hero-gradient text-white">
      <AppShellHeader showCampusBanner />

      <main className="flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sm:p-8 sn-card-shadow space-y-4">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#002B3A] text-[#62D84E] border border-[#62D84E]/30 text-xs font-bold">
            Track 03 – Joined-Up Case Management
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
            About SECOND CHANCE
          </h1>
          <p className="text-sm sm:text-base text-[#b6d0da] leading-relaxed">
            SECOND CHANCE is an enterprise university support recovery platform designed to prevent silent
            case closures when students miss scheduled support appointments. Built with a ServiceNow-inspired
            visual language, it connects students and university departments through compassionate, accountable workflows.
          </p>
        </section>

        <div className="grid md:grid-cols-2 gap-6">
          <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-3">
            <div className="flex items-center gap-2 text-[#62D84E] font-bold text-sm">
              <ShieldCheck className="w-5 h-5" />
              Privacy &amp; Ethical Support Principles
            </div>
            <ul className="space-y-2.5 text-sm text-[#b6d0da]">
              {[
                'Never diagnoses students or assigns mental-health risk scores.',
                'Never secretly monitors students or forces explanations for missed sessions.',
                'Collects only the minimum information required to coordinate support recovery.',
                'Strictly separates internal staff coordination notes from student-visible updates.',
                'Never closes a case solely due to lack of response.',
              ].map((rule) => (
                <li key={rule} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#62D84E] shrink-0 mt-0.5" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sn-card-shadow space-y-3">
            <div className="flex items-center gap-2 text-[#7cc4ff] font-bold text-sm">
              <Server className="w-5 h-5" />
              Production Integration Architecture
            </div>
            <div className="space-y-3 text-sm text-[#b6d0da]">
              <div className="flex items-start gap-3">
                <Database className="w-4 h-4 text-[#62D84E] shrink-0 mt-1" />
                <div>
                  <p className="font-bold text-white">Spring Boot + PostgreSQL Ready</p>
                  <p className="text-xs">Clean REST API service abstractions ready for transactional database persistence.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Lock className="w-4 h-4 text-[#62D84E] shrink-0 mt-1" />
                <div>
                  <p className="font-bold text-white">Server-Side RBAC &amp; ServiceNow Adapters</p>
                  <p className="text-xs">
                    Role-based access control and ServiceNow Case Management connectors are structured for server enforcement.
                  </p>
                </div>
              </div>
            </div>
            <div className="pt-2">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#62D84E] hover:underline"
              >
                Sign In to Role Workspace <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
