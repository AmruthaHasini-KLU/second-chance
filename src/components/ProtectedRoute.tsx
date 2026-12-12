import React from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { UserRole } from '../types';
import { AppShellHeader } from './AppShellHeader';

interface ProtectedRouteProps {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ allowedRoles, children }) => {
  const { currentUser, isLoading } = usePlatform();

  if (isLoading) {
    return (
      <div role="status" className="min-h-screen flex items-center justify-center sn-hero-gradient text-sm font-semibold text-[#b6d0da]">
        Loading your secure workspace…
      </div>
    );
  }

  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }

  if (!allowedRoles.includes(currentUser.role)) {
    const homeForRole =
      currentUser.role === 'staff'
        ? '/dashboard/staff'
        : currentUser.role === 'coordinator'
          ? '/dashboard/coordinator'
          : currentUser.role === 'admin'
            ? '/dashboard/admin'
            : '/dashboard/student';

    return (
      <div className="min-h-screen flex flex-col sn-hero-gradient text-white">
        <AppShellHeader />
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#043344] rounded-2xl border border-white/15 p-8 text-center sn-card-shadow space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#D9534F]/20 text-[#ff8f8c] flex items-center justify-center mx-auto">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h1 className="font-display text-2xl font-extrabold text-white">
              403 • Access Restricted
            </h1>
            <p className="text-sm text-[#b6d0da] leading-relaxed">
              Your signed-in role (<strong className="text-[#62D84E] uppercase">{currentUser.role}</strong>) is not authorized to view this workspace. Permissions are enforced per role.
            </p>
            <Link
              to={homeForRole}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#62D84E] text-[#002B3A] text-sm font-bold hover:bg-[#53c740] transition"
            >
              <ArrowLeft className="w-4 h-4" />
              Return to My {currentUser.role.toUpperCase()} Dashboard
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return <>{children}</>;
};
