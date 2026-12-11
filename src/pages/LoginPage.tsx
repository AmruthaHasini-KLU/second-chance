import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Mail, ShieldCheck } from 'lucide-react';
import { Logo } from '../components/Logo';
import { usePlatform } from '../context/PlatformContext';
import { DEMO_ACCOUNTS } from '../data/mockData';
import { UserRole } from '../types';

export const LoginPage: React.FC = () => {
  const { login } = usePlatform();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('rahul.sharma@university.edu');
  const [password, setPassword] = useState('••••••••••••');
  const [selectedRole, setSelectedRole] = useState<UserRole>('student');
  const [forgotNotice, setForgotNotice] = useState(false);
  const [authError, setAuthError] = useState('');

  const routeForRole = (role: UserRole) => {
    if (role === 'staff') return '/dashboard/staff';
    if (role === 'coordinator') return '/dashboard/coordinator';
    if (role === 'admin') return '/dashboard/admin';
    return '/dashboard/student';
  };

  const handleIdentifierChange = (val: string) => {
    setIdentifier(val);
    const normalized = val.trim().toLowerCase();
    const known = DEMO_ACCOUNTS.find(
      (a) => a.email.toLowerCase() === normalized || a.studentOrStaffId.toLowerCase() === normalized
    );
    if (known) {
      setSelectedRole(known.role);
    }
  };

  const handleRoleChange = (role: UserRole) => {
    setSelectedRole(role);
    const isDefaultEmail =
      !identifier.trim() ||
      DEMO_ACCOUNTS.some((a) => a.email.toLowerCase() === identifier.trim().toLowerCase());
    if (isDefaultEmail) {
      const matched = DEMO_ACCOUNTS.find((a) => a.role === role);
      if (matched) setIdentifier(matched.email);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const account = login(identifier, selectedRole);
      navigate(routeForRole(account.role));
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col sn-hero-gradient text-white">
      {/* Dark Teal Top Header */}
      <header className="bg-[#002B3A]/95 border-b border-white/10">
        <div className="w-full px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 shrink-0">
            <Link to="/" className="inline-flex items-center" title="Go to Main Website">
              <img
                src="/servicenow-logo.png"
                alt="ServiceNow"
                className="h-[18px] sm:h-[20px] w-auto object-contain hover:opacity-85 transition"
              />
            </Link>
            <span className="h-5 w-px bg-white/25" />
            <Link to="/app" className="inline-flex items-center">
              <Logo size="md" />
            </Link>
          </div>
          <div className="flex items-center gap-4 text-xs sm:text-sm font-semibold">
            <Link to="/app" className="text-slate-200 hover:text-white">
              SECOND CHANCE Home
            </Link>
            <Link
              to="/app/appointments"
              className="px-4 py-1.5 rounded-full bg-[#62D84E] text-[#002B3A] font-bold hover:bg-[#53c740]"
            >
              Book Appointment
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-lg mx-auto px-4 sm:px-6 py-12 flex items-center">
        {/* Centered Dark-Teal Login Card */}
        <div className="w-full bg-[#043344]/95 rounded-2xl border border-white/15 p-6 sm:p-8 sn-card-shadow">
          <div className="mb-6">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#62D84E]/15 text-[#62D84E] border border-[#62D84E]/30 text-xs font-bold">
              <ShieldCheck className="w-3.5 h-3.5" />
              Role-Based Access Control
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-2">
              Sign in to SECOND CHANCE
            </h1>
            <p className="text-sm text-[#b6d0da] mt-1">
              Access your university support portal using your Student ID or Staff credentials.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#9ec5d1] mb-1.5">
                Email or Student / Staff ID
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#9ec5d1] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => handleIdentifierChange(e.target.value)}
                  placeholder="Enter your email or Student / Staff ID"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-white/20 bg-[#002633] text-white placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-[#62D84E]/50 focus:border-[#62D84E]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-[#9ec5d1]">Password</label>
                <button
                  type="button"
                  onClick={() => setForgotNotice(true)}
                  className="text-xs font-semibold text-[#62D84E] hover:underline cursor-pointer"
                >
                  Forgot Password?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#9ec5d1] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-white/20 bg-[#002633] text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#62D84E]/50 focus:border-[#62D84E]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#9ec5d1] mb-1.5">
                Select Portal Role
              </label>
              <select
                value={selectedRole}
                onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-white/20 bg-[#002633] text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#62D84E]/50 focus:border-[#62D84E]"
              >
                <option value="student">Student</option>
                <option value="staff">Support Staff</option>
                <option value="coordinator">Coordinator</option>
                <option value="admin">Administrator</option>
              </select>
            </div>

            {authError && (
              <div className="rounded-xl bg-[#D9534F]/20 border border-[#D9534F]/40 text-[#ff8f8c] px-3.5 py-2.5 text-xs font-semibold">
                {authError}
              </div>
            )}

            {forgotNotice && (
              <div className="rounded-xl bg-[#1769AA]/30 border border-[#7cc4ff]/30 text-[#bde2ff] px-3.5 py-2.5 text-xs font-medium">
                Password reset instructions have been sent to your registered university email address.
              </div>
            )}

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-[#62D84E] hover:bg-[#53c740] text-[#002B3A] font-bold text-sm flex items-center justify-center gap-2 transition shadow-sm cursor-pointer"
            >
              Sign In
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};
