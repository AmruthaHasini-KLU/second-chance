import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { Logo } from './Logo';
import { usePlatform } from '../context/PlatformContext';

interface AppShellHeaderProps {
  showCampusBanner?: boolean;
  onSearch?: (query: string) => void;
}

interface NavItem {
  label: string;
  to: string;
  match: (pathname: string, search: string) => boolean;
}

export const AppShellHeader: React.FC<AppShellHeaderProps> = ({ showCampusBanner = false, onSearch }) => {
  const {
    currentUser,
    data,
    logout,
    markNotificationRead,
    markAllNotificationsRead,
  } = usePlatform();
  const location = useLocation();
  const navigate = useNavigate();

  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [mobileMenu, setMobileMenu] = useState(false);

  const visibleNotifs = data.notifications;
  const unreadCount = visibleNotifs.filter((n) => !n.read).length;

  const currentTab = new URLSearchParams(location.search).get('tab') ?? '';

  const getRoleNavItems = (): NavItem[] => {
    if (!currentUser) {
      return [
        {
          label: 'Home',
          to: '/app',
          match: (p) => p === '/app',
        },
        {
          label: 'Appointments',
          to: '/app/appointments',
          match: (p) => p.startsWith('/app/appointments'),
        },
        {
          label: 'Support Services',
          to: '/app/services',
          match: (p) => p.startsWith('/app/services'),
        },
        {
          label: 'About',
          to: '/app/about',
          match: (p) => p.startsWith('/app/about'),
        },
      ];
    }

    if (currentUser.role === 'student') {
      return [
        {
          label: 'Home',
          to: '/dashboard/student',
          match: (p, s) => p === '/dashboard/student' && !new URLSearchParams(s).get('tab'),
        },
        {
          label: 'Appointments',
          to: '/app/appointments',
          match: (p) => p.startsWith('/app/appointments'),
        },
        {
          label: 'Recovery',
          to: '/app/recovery',
          match: (p) => p.startsWith('/app/recovery'),
        },
        {
          label: 'Support Services',
          to: '/app/services',
          match: (p) => p.startsWith('/app/services'),
        },
        {
          label: 'My Profile',
          to: '/dashboard/student?tab=profile',
          match: (p, s) => p === '/dashboard/student' && new URLSearchParams(s).get('tab') === 'profile',
        },
      ];
    }

    if (currentUser.role === 'staff') {
      return [
        {
          label: 'Home',
          to: '/dashboard/staff',
          match: (p, s) => p === '/dashboard/staff' && !new URLSearchParams(s).get('tab'),
        },
        {
          label: 'My Cases',
          to: '/dashboard/staff?tab=cases',
          match: (p, s) => p === '/dashboard/staff' && new URLSearchParams(s).get('tab') === 'cases',
        },
        {
          label: 'Appointments',
          to: '/dashboard/staff?tab=appointments',
          match: (p, s) => p === '/dashboard/staff' && new URLSearchParams(s).get('tab') === 'appointments',
        },
        {
          label: 'Follow-ups',
          to: '/dashboard/staff?tab=followups',
          match: (p, s) => p === '/dashboard/staff' && new URLSearchParams(s).get('tab') === 'followups',
        },
        {
          label: 'Referrals',
          to: '/dashboard/staff?tab=referrals',
          match: (p, s) => p === '/dashboard/staff' && new URLSearchParams(s).get('tab') === 'referrals',
        },
        {
          label: 'Student Support',
          to: '/dashboard/staff?tab=support',
          match: (p, s) => p === '/dashboard/staff' && new URLSearchParams(s).get('tab') === 'support',
        },
      ];
    }

    if (currentUser.role === 'coordinator') {
      return [
        {
          label: 'Home',
          to: '/dashboard/coordinator',
          match: (p, s) => p === '/dashboard/coordinator' && !new URLSearchParams(s).get('tab'),
        },
        {
          label: 'Shared Cases',
          to: '/dashboard/coordinator?tab=cases',
          match: (p, s) => p === '/dashboard/coordinator' && new URLSearchParams(s).get('tab') === 'cases',
        },
        {
          label: 'Department Referrals',
          to: '/dashboard/coordinator?tab=referrals',
          match: (p, s) => p === '/dashboard/coordinator' && new URLSearchParams(s).get('tab') === 'referrals',
        },
        {
          label: 'Follow-ups',
          to: '/dashboard/coordinator?tab=followups',
          match: (p, s) => p === '/dashboard/coordinator' && new URLSearchParams(s).get('tab') === 'followups',
        },
        {
          label: 'Escalations',
          to: '/dashboard/coordinator?tab=escalations',
          match: (p, s) => p === '/dashboard/coordinator' && new URLSearchParams(s).get('tab') === 'escalations',
        },
        {
          label: 'Analytics',
          to: '/dashboard/coordinator?tab=analytics',
          match: (p, s) => p === '/dashboard/coordinator' && new URLSearchParams(s).get('tab') === 'analytics',
        },
      ];
    }

    // Administrator
    return [
      {
        label: 'Home',
        to: '/dashboard/admin',
        match: (p, s) => p === '/dashboard/admin' && !new URLSearchParams(s).get('tab'),
      },
      {
        label: 'Organization Dashboard',
        to: '/dashboard/admin?tab=overview',
        match: (p, s) => p === '/dashboard/admin' && new URLSearchParams(s).get('tab') === 'overview',
      },
      {
        label: 'Users',
        to: '/dashboard/admin?tab=users',
        match: (p, s) => p === '/dashboard/admin' && new URLSearchParams(s).get('tab') === 'users',
      },
      {
        label: 'Departments',
        to: '/dashboard/admin?tab=departments',
        match: (p, s) => p === '/dashboard/admin' && new URLSearchParams(s).get('tab') === 'departments',
      },
      {
        label: 'Reports',
        to: '/dashboard/admin?tab=reports',
        match: (p, s) => p === '/dashboard/admin' && new URLSearchParams(s).get('tab') === 'reports',
      },
      {
        label: 'Permissions',
        to: '/dashboard/admin?tab=permissions',
        match: (p, s) => p === '/dashboard/admin' && new URLSearchParams(s).get('tab') === 'permissions',
      },
      {
        label: 'Settings',
        to: '/dashboard/admin?tab=settings',
        match: (p, s) => p === '/dashboard/admin' && new URLSearchParams(s).get('tab') === 'settings',
      },
    ];
  };

  const navItems = getRoleNavItems();

  const homeRoute = currentUser
    ? currentUser.role === 'staff'
      ? '/dashboard/staff'
      : currentUser.role === 'coordinator'
        ? '/dashboard/coordinator'
        : currentUser.role === 'admin'
          ? '/dashboard/admin'
          : '/dashboard/student'
    : '/';

  const profileRoute =
    currentUser?.role === 'student'
      ? '/dashboard/student?tab=profile'
      : currentUser?.role === 'admin'
        ? '/dashboard/admin?tab=settings'
        : homeRoute;

  const settingsRoute =
    currentUser?.role === 'admin'
      ? '/dashboard/admin?tab=settings'
      : currentUser?.role === 'student'
        ? '/dashboard/student?tab=profile'
        : homeRoute;

  return (
    <header className="w-full" data-active-tab={currentTab}>
      {/* Top Dark Teal Navigation Bar */}
      <nav className="bg-[#002B3A] border-b border-white/10 sticky top-0 z-40">
        <div className="w-full px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Brand */}
          <div className="flex items-center gap-5 min-w-0">
            <div className="flex items-center gap-3 shrink-0">
              <Link to="/" className="hidden sm:inline-flex items-center" title="Go to Main Website">
                <img
                  src="/servicenow-logo.png"
                  alt="ServiceNow"
                  className="h-[17px] w-auto object-contain hover:opacity-85 transition"
                />
              </Link>
              <span className="text-white/25 hidden sm:inline">|</span>
              <Link to={homeRoute} className="inline-flex items-center" title="SECOND CHANCE Home">
                <Logo size="sm" />
              </Link>
            </div>

            {/* Role-Specific Navigation Links */}
            <div className="hidden lg:flex items-center gap-1 ml-1 overflow-x-auto">
              {navItems.map((item) => {
                const active = item.match(location.pathname, location.search);
                return (
                  <Link
                    key={item.label}
                    to={item.to}
                    className={`relative px-3 py-5 text-xs xl:text-sm font-medium whitespace-nowrap transition-colors ${
                      active ? 'text-white font-semibold' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {item.label}
                    {active && (
                      <span className="absolute left-2.5 right-2.5 bottom-0 h-[3px] bg-[#62D84E] rounded-t-full" />
                    )}
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Right Utilities */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Search toggle */}
            {searchOpen ? (
              <div className="hidden sm:flex items-center bg-white/10 border border-white/20 rounded-full px-3 py-1">
                <Search className="w-4 h-4 text-slate-300 mr-2" />
                <input
                  type="text"
                  value={searchValue}
                  onChange={(e) => {
                    setSearchValue(e.target.value);
                    onSearch?.(e.target.value);
                  }}
                  placeholder="Search..."
                  className="bg-transparent text-xs text-white placeholder-slate-300 focus:outline-none w-36"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    setSearchValue('');
                    onSearch?.('');
                  }}
                  className="text-slate-300 hover:text-white ml-1"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Search"
                className="p-2 text-slate-200 hover:text-white hover:bg-white/10 rounded-full transition"
              >
                <Search className="w-4 h-4" />
              </button>
            )}

            {/* Notifications Bell */}
            {currentUser && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((v) => !v);
                    setProfileOpen(false);
                  }}
                  aria-label="Notifications"
                  className="relative p-2 text-slate-200 hover:text-white hover:bg-white/10 rounded-full transition"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#D9534F] text-white text-[10px] font-bold flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl bg-[#032D3D] shadow-2xl border border-white/15 z-50 overflow-hidden">
                    <div className="px-4 py-3 bg-[#00222e] text-white flex items-center justify-between border-b border-white/10">
                      <span className="text-sm font-semibold">Notifications ({unreadCount} unread)</span>
                      <button
                        type="button"
                        onClick={() => markAllNotificationsRead(currentUser.role)}
                        className="text-xs text-[#62D84E] hover:underline"
                      >
                        Mark all read
                      </button>
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-white/10">
                      {visibleNotifs.length === 0 ? (
                        <p className="p-4 text-xs text-[#9ec5d1] text-center">No notifications yet.</p>
                      ) : (
                        visibleNotifs.slice(0, 8).map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              markNotificationRead(n.id);
                              setNotifOpen(false);
                              if (currentUser.role === 'student' && n.relatedCaseId) {
                                navigate('/app/recovery');
                              } else {
                                navigate(homeRoute);
                              }
                            }}
                            className={`w-full text-left px-4 py-3 hover:bg-white/5 transition ${
                              !n.read ? 'bg-[#62D84E]/10' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-semibold text-white">{n.title}</p>
                              {!n.read && <span className="w-2 h-2 rounded-full bg-[#62D84E] mt-1 shrink-0" />}
                            </div>
                            <p className="text-xs text-[#b6d0da] mt-1 leading-relaxed">{n.message}</p>
                            <p className="text-[10px] text-[#7ea6b5] mt-1">{n.createdAt}</p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* User Profile / Login */}
            {currentUser ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen((v) => !v);
                    setNotifOpen(false);
                  }}
                  className="flex items-center gap-2 pl-2 pr-3 py-1 rounded-full hover:bg-white/10 transition"
                >
                  <span className="w-8 h-8 rounded-full bg-[#62D84E] text-[#002B3A] font-bold text-xs flex items-center justify-center">
                    {currentUser.initials}
                  </span>
                  <div className="hidden sm:block text-left">
                    <p className="text-xs font-semibold text-white leading-tight">{currentUser.name}</p>
                    <p className="text-[10px] text-[#9ec5d1] capitalize leading-tight">
                      {currentUser.role === 'staff' ? 'Support Staff' : currentUser.role}
                    </p>
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-300" />
                </button>

                {profileOpen && (
                  <div className="absolute right-0 mt-2 w-64 rounded-xl bg-[#032D3D] shadow-2xl border border-white/15 py-2 z-50 text-white">
                    <div className="px-4 py-2.5 border-b border-white/10">
                      <p className="text-sm font-bold text-white">{currentUser.name}</p>
                      <p className="text-xs text-[#9ec5d1]">{currentUser.email}</p>
                      <span className="inline-block mt-1 px-2 py-0.5 rounded bg-[#00222e] text-[#62D84E] text-[10px] font-semibold uppercase border border-[#62D84E]/30">
                        {currentUser.role} • {currentUser.studentOrStaffId}
                      </span>
                    </div>

                    <Link
                      to={profileRoute}
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-100 hover:bg-white/10"
                    >
                      <User className="w-4 h-4 text-[#7cc4ff]" /> Profile Details
                    </Link>
                    <Link
                      to={homeRoute}
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-100 hover:bg-white/10"
                    >
                      <LayoutDashboard className="w-4 h-4 text-[#62D84E]" /> My Workspace
                    </Link>
                    <Link
                      to={settingsRoute}
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-100 hover:bg-white/10"
                    >
                      <Settings className="w-4 h-4 text-[#9ec5d1]" /> Account Settings
                    </Link>

                    <div className="my-1 border-t border-white/10" />
                    <button
                      type="button"
                      onClick={() => {
                        logout();
                        setProfileOpen(false);
                        navigate('/login');
                      }}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-[#ff8f8c] hover:bg-[#D9534F]/15 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" /> Logout
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  to="/login"
                  className="px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold text-white border border-white/25 hover:bg-white/10 transition"
                >
                  Sign In
                </Link>
                <Link
                  to="/app/appointments"
                  className="hidden sm:inline-flex px-4 py-1.5 rounded-full text-xs sm:text-sm font-bold bg-[#62D84E] text-[#002B3A] hover:bg-[#54c441] transition"
                >
                  Get Started
                </Link>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileMenu((v) => !v)}
              className="lg:hidden p-2 text-white hover:bg-white/10 rounded-lg"
              aria-label="Toggle menu"
            >
              {mobileMenu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Nav (Strictly Role-Scoped) */}
        {mobileMenu && (
          <div className="lg:hidden bg-[#003B4D] border-t border-white/10 px-4 py-3 space-y-1">
            {navItems.map((item) => (
              <Link
                key={item.label}
                to={item.to}
                onClick={() => setMobileMenu(false)}
                className="block px-3 py-2 rounded-lg text-sm font-medium text-white hover:bg-white/10"
              >
                {item.label}
              </Link>
            ))}
            {!currentUser && (
              <Link
                to="/login"
                onClick={() => setMobileMenu(false)}
                className="block px-3 py-2 rounded-lg text-sm font-semibold text-[#62D84E] hover:bg-white/10"
              >
                Sign In
              </Link>
            )}
          </div>
        )}
      </nav>

      {/* University Campus Hero Banner */}
      {showCampusBanner && (
        <div className="relative overflow-hidden bg-[#002B3A] border-b border-slate-200">
          <div className="max-w-[1380px] mx-auto relative min-h-[126px] sm:min-h-[144px] flex items-center">
            <div
              className="absolute inset-y-0 right-0 w-full md:w-[58%] bg-cover bg-center"
              style={{ backgroundImage: `url('/campus-banner.jpg')` }}
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(105deg, #002B3A 0%, #003B4D 42%, rgba(0, 184, 169, 0.78) 54%, rgba(0, 59, 77, 0.2) 66%, rgba(0, 43, 58, 0.05) 100%)',
              }}
            />
            <div
              className="hidden md:block absolute top-0 bottom-0 left-[44%] w-24 pointer-events-none opacity-80"
              style={{
                background:
                  'radial-gradient(ellipse at left, rgba(98, 216, 78, 0.45) 0%, transparent 72%)',
              }}
            />

            <div className="relative z-10 px-4 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6">
              <Logo size="lg" />
              <div className="hidden sm:block h-10 w-px bg-white/30" />
              <div className="max-w-md">
                <p className="text-white/95 text-sm sm:text-base italic font-medium leading-snug">
                  “Never let a missed appointment become a missed opportunity for support.”
                </p>
                <div className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#62D84E]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Track 03 • Joined-Up Case Management
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
