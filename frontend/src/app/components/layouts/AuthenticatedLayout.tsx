import React, { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { useNotificationStore } from '@/store/notificationStore';
import { useWebSockets } from '@/utils/useWebSockets';
import { requestPwaPermissions } from '@/utils/pwaPermissions';
import NotificationCenter from '@/app/components/NotificationCenter';
import { useAlertAudio } from '@/utils/useAlertAudio';
import { useTheme } from '@/context/ThemeContext';
import { useDemoMode } from '@/context/DemoModeContext';

interface AuthenticatedLayoutProps {
  children: React.ReactNode;
}

export default function AuthenticatedLayout({ children }: AuthenticatedLayoutProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, logout, initializeAuth, accessToken } = useAuthStore();
  
  // Call useWebSockets hook to listen to real-time events
  useWebSockets();

  const { isAlarmActive, stopAllAlerts } = useAlertAudio();

  const {
    unreadCount,
    fetchNotifications,
  } = useNotificationStore();

  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [staffResults, setStaffResults] = useState<any[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const { toggleTheme, theme } = useTheme();
  const { isDemoMode, toggleDemoMode } = useDemoMode();

  // ESC key listener for search modal dismissal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isSearchOpen) {
        setIsSearchOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSearchOpen]);

  // Reset search state whenever the palette closes
  useEffect(() => {
    if (!isSearchOpen) {
      setSearchQuery('');
      setStaffResults([]);
      setSearchLoading(false);
    }
  }, [isSearchOpen]);

  // Live staff search (debounced) for users who can view staff
  useEffect(() => {
    const q = searchQuery.trim();
    const canSearchStaff = !!user?.permissions?.includes('staff.view');
    if (!isSearchOpen || !canSearchStaff || q.length < 2) {
      setStaffResults([]);
      setSearchLoading(false);
      return;
    }
    setSearchLoading(true);
    const handle = setTimeout(async () => {
      try {
        const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
        const res = await fetch(`${API_URL}/staff?search=${encodeURIComponent(q)}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res.ok) throw new Error('Staff search request failed');
        const raw = await res.json();
        const list = Array.isArray(raw) ? raw : (raw?.data ?? []);
        setStaffResults(Array.isArray(list) ? list.slice(0, 8) : []);
      } catch {
        setStaffResults([]);
      } finally {
        setSearchLoading(false);
      }
    }, 250);
    return () => clearTimeout(handle);
  }, [searchQuery, isSearchOpen, user, accessToken]);

  // Navigate helpers for search results
  const goToResult = (path: string) => {
    setIsSearchOpen(false);
    router.push(path);
  };

  // Authenticate user on load
  useEffect(() => {
    initializeAuth();
    if (typeof window !== 'undefined' && localStorage.getItem('access_token')) {
      requestPwaPermissions().catch((err) => console.warn('PWA Permissions request failed:', err));
    }
  }, [initializeAuth]);

  // Detect if active session is a stale mock token while backend is online
  useEffect(() => {
    const checkStaleMockSession = async () => {
      if (typeof window === 'undefined') return;
      const token = localStorage.getItem('access_token');
      if (token && token.startsWith('mock-')) {
        try {
          const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
          const healthUrl = `${API_URL}/health`;
          const res = await fetch(healthUrl);
          if (res.ok) {
            console.warn('[AuthenticatedLayout] Backend is online, but active session is a mock session. Logging out...');
            await logout();
            router.push('/login');
          }
        } catch {
          // Backend is offline, keep using mock session safely
        }
      }
    };
    if (user) {
      checkStaleMockSession();
    }
  }, [user, logout, router]);

  // Load user notifications
  useEffect(() => {
    if (user) {
      fetchNotifications();
    }
  }, [user, fetchNotifications]);

  // Handle redirect if not logged in
  useEffect(() => {
    if (!user && !localStorage.getItem('access_token')) {
      router.push('/login');
    }
  }, [user, router]);

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--background)] text-[var(--foreground)] font-sans">
        <div className="flex flex-col items-center gap-3">
          <svg className="animate-spin h-8 w-8 text-hospital-blue" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
          <span className="text-sm font-semibold text-[var(--foreground)] opacity-70">Loading Clinical Session...</span>
        </div>
      </div>
    );
  }

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };



  const role = user?.role || (user?.roles && user.roles[0]) || 'Staff';
  const isAdmin = Boolean(user && (role === 'Administrator' || (user.roles && user.roles.includes('Administrator'))));
  const isStaffOrRadiographer = ['Staff', 'Radiographer', 'Technologist'].includes(role) || 
    (user?.roles && user.roles.some((r: string) => ['staff', 'radiographer', 'technologist'].includes(r.toLowerCase())));
  const isTheatre = role === 'Theatre User' || 
    (user?.roles && user.roles.some((r: string) => r.toLowerCase().includes('theatre'))) ||
    Boolean(user?.username?.toLowerCase().includes('theatre'));

  const isRouteAllowed = (path: string): boolean => {
    if (role === 'Administrator') return true;

    const normalized = path === '/' ? '/' : path.replace(/\/$/, '');
    if (['/', '/profile', '/notifications'].includes(normalized)) return true;

    // Theatre User navigation limits
    if (isTheatre) {
      return ['/', '/theatre', '/scheduler', '/carm', '/notifications', '/profile'].includes(normalized);
    }

    // Staff navigation limits (Section 20 / Section 27)
    if (isStaffOrRadiographer) {
      return ['/', '/dashboard/radiographer', '/assignments/my', '/shifts/my', '/leave', '/notifications', '/profile'].includes(normalized);
    }

    // Department Administrator navigation limits
    if (role === 'Department Administrator') {
      return ['/', '/staff', '/shifts', '/leave', '/assignments', '/emergency', '/scheduler', '/theatre', '/carm', '/equipment', '/reports', '/analytics', '/profile', '/notifications', '/dashboard/dept-admin', '/dashboard/supervisor'].includes(normalized);
    }

    // Supervisor navigation limits (Section 19 / Section 23)
    if (role === 'Supervisor') {
      return ['/', '/staff', '/shifts', '/leave', '/assignments', '/emergency', '/scheduler', '/theatre', '/carm', '/equipment', '/reports', '/analytics', '/dashboard/supervisor', '/dashboard/radiographer'].includes(normalized);
    }

    const routePermissionMap: Record<string, string> = {
      '/staff': 'staff.view',
      '/users': 'user.edit',
      '/shifts': 'shift.view',
      '/leave': 'leave.view',
      '/assignments': 'assignment.view',
      '/emergency': 'emergency.view',
      '/theatre': 'theatre.view',
      '/scheduler': 'theatre.view',
      '/carm': 'carm.view',
      '/equipment': 'config.view',
      '/reports': 'report.view',
      '/analytics': 'analytics.view',
      '/audit': 'audit.view',
      '/config': 'config.view',
      '/backup': 'backup.view',
      '/dashboard/health': 'config.view',
      '/dashboard/dept-admin': 'staff.view',
      '/dashboard/radiographer': 'assignment.view'
    };

    const reqPerm = routePermissionMap[normalized];
    if (reqPerm) {
      return user.permissions?.includes(reqPerm) ?? false;
    }

    return false;
  };

  const getNavLinks = () => {
    const allLinks = [
      { name: 'Dept Admin Console', path: '/dashboard/dept-admin', icon: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5m0 0h4m-4 0V11m0 0h4m-4 0H7' },
      { name: 'Radiographer Console', path: '/dashboard/radiographer', icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 01-2-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' },
      { name: 'Dashboard', path: '/', icon: 'M4 6a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2H6a2 2 0 01-2-2v-4zM14 16a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2h-2a2 2 0 01-2-2v-4z' },
      { name: 'My Assignments', path: '/assignments/my', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4' },
      { name: 'My Schedule', path: '/shifts/my', icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' },
      { name: 'Staff Registry', path: '/staff', icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z' },
      { name: 'Users Control', path: '/users', icon: 'M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z' },
      { name: 'Shifts Planner', path: '/shifts', icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' },
      { name: 'Leaves Control', path: '/leave', icon: 'M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z' },
      { name: 'Assignments Grid', path: '/assignments', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4' },
      { name: 'OR Logistics', path: '/theatre', icon: 'M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10' },
      { name: 'Theatre Suite', path: '/scheduler', icon: 'M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10' },
      { name: 'C-Arm Logistics', path: '/carm', icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z' },
      { name: 'Equipment & Scanners', path: '/equipment', icon: 'M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10' },
      { name: 'Reports Console', path: '/reports', icon: 'M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' },
      { name: 'Analytics Board', path: '/analytics', icon: 'M16 8v8m-4-5v5m-4-2v2M2 4h20v16H2V4z' },
      { name: 'Audit Ledger', path: '/audit', icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' },
      { name: 'Configurations', path: '/config', icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z' },
      { name: 'Backups Lock', path: '/backup', icon: 'M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z' },
      { name: 'Infrastructure Panel', path: '/dashboard/health', icon: 'M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z' },
      { name: 'Notifications', path: '/notifications', icon: 'M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9' },
      { name: 'My Profile', path: '/profile', icon: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z' },
    ];

    if (role === 'Administrator') {
      return allLinks.filter(l => l.path !== '/assignments/my' && l.path !== '/shifts/my');
    }

    if (isTheatre) {
      const theatreAllowedPaths = ['/', '/theatre', '/scheduler', '/carm', '/notifications', '/profile'];
      return allLinks.filter(l => theatreAllowedPaths.includes(l.path));
    }

    if (role === 'Department Administrator') {
      const deptAdminAllowedPaths = ['/', '/staff', '/shifts', '/leave', '/assignments', '/scheduler', '/theatre', '/carm', '/equipment', '/reports', '/analytics', '/profile', '/notifications', '/dashboard/dept-admin', '/dashboard/supervisor'];
      return allLinks.filter(l => deptAdminAllowedPaths.includes(l.path));
    }

    if (role === 'Supervisor') {
      const supervisorAllowedPaths = ['/dashboard/radiographer', '/staff', '/shifts', '/leave', '/assignments', '/scheduler', '/theatre', '/carm', '/equipment', '/reports', '/analytics', '/profile', '/notifications', '/'];
      return allLinks.filter(l => supervisorAllowedPaths.includes(l.path));
    }

    if (isStaffOrRadiographer) {
      const staffAllowedPaths = ['/dashboard/radiographer', '/assignments/my', '/shifts/my', '/notifications', '/leave', '/profile'];
      return allLinks.filter(l => staffAllowedPaths.includes(l.path));
    }

    return allLinks.filter(link => isRouteAllowed(link.path));
  };

  const navLinks = getNavLinks();
  const bottomNavLinks = navLinks.slice(0, 5);
  const isAllowed = isRouteAllowed(pathname);

  // Command-palette search: filter accessible pages by the query
  const paletteQuery = searchQuery.trim().toLowerCase();
  const filteredPages = paletteQuery
    ? navLinks.filter((l) => l.name.toLowerCase().includes(paletteQuery))
    : navLinks;

  const handleSearchEnter = () => {
    if (staffResults.length > 0) {
      goToResult('/staff');
    } else if (filteredPages.length > 0) {
      goToResult(filteredPages[0].path);
    }
  };

  return (
    <div className="flex h-screen bg-[var(--background)] text-[var(--foreground)] font-sans overflow-hidden transition-colors duration-300">
      {/* Sidebar Navigation */}
      <aside className="hidden md:flex md:w-64 md:flex-col border-r border-[var(--glass-border)] bg-[var(--clay-bg)] backdrop-blur-md">
        {/* Brand Block */}
        <div className="flex h-16 items-center gap-3 px-6 border-b border-[var(--glass-border)] select-none">
          <div className="h-8 w-8 rounded-lg bg-hospital-blue flex items-center justify-center shadow-lg shadow-hospital-blue/20">
            <svg className="h-4 w-4 text-[var(--foreground)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <span className="font-extrabold tracking-tight text-[var(--foreground)]">RADFLOW</span>
        </div>

        {/* Links Navigation */}
        <nav className="flex-1 space-y-1.5 px-4 py-6 overflow-y-auto">
          {navLinks.map((link) => {
            const isActive = pathname === link.path;
            return (
              <button
                key={link.path}
                onClick={() => router.push(link.path)}
                className={`w-full flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all duration-200 cursor-pointer ${
                  isActive
                    ? 'clay-btn clay-btn-primary text-white shadow-lg shadow-hospital-blue/25 border border-hospital-blue/30 font-extrabold'
                    : 'text-[var(--foreground)] opacity-80 hover:bg-hospital-blue/10 hover:text-hospital-blue hover:opacity-100 hover:shadow-sm'
                }`}
              >
                <svg
                  className={`h-5 w-5 shrink-0 ${isActive ? 'text-[var(--foreground)]' : 'text-[var(--foreground)] opacity-70'}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={link.icon} />
                </svg>
                <span className="truncate">{link.name}</span>
              </button>
            );
          })}
        </nav>

        {/* User Stats Card */}
        <div className="p-4 border-t border-[var(--glass-border)] bg-[var(--background)]/30">
          <div className="flex items-center gap-3 p-2.5 rounded-xl border border-[var(--glass-border)] bg-[var(--clay-bg)] shadow-sm">
            <div className="h-9 w-9 rounded-xl bg-hospital-blue/20 text-hospital-blue border border-hospital-blue/30 flex items-center justify-center font-black text-sm shadow-sm shrink-0">
              {user.username.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-extrabold text-[var(--foreground)] truncate">{user.username}</div>
              <div className="mt-0.5 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-hospital-blue/15 text-hospital-blue border border-hospital-blue/30 truncate max-w-full">
                {user.roles.join(', ')}
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Workspace Frame */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden pb-16 md:pb-0">
        {/* Top Navbar */}
        <header className="h-16 border-b border-[var(--glass-border)] bg-[var(--clay-bg)] backdrop-blur-md flex items-center justify-between px-6 z-40">
          {/* Mobile hamburger placeholder / Title */}
          <div className="flex items-center gap-3">
            <span className="text-lg font-bold text-[var(--foreground)] tracking-tight">
              Clinical Portal
            </span>
            {isAlarmActive && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-600 text-white animate-pulse border border-rose-500 shadow-lg shadow-rose-600/30">
                <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />
                Siren Active
              </span>
            )}
          </div>

          {/* Right Action tray */}
          <div className="flex items-center gap-4">
            {isAlarmActive && (
              <button
                onClick={stopAllAlerts}
                className="bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-black px-3.5 py-1.5 rounded-lg transition-all shadow-lg shadow-rose-600/25 uppercase tracking-wider animate-bounce cursor-pointer"
              >
                Silence Siren
              </button>
            )}

            
            {/* Demo Data Toggle (Admin Only) */}
            {isAdmin && (
              <button
                onClick={toggleDemoMode}
                aria-label={isDemoMode ? 'Turn demo data off' : 'Turn demo data on'}
                title={
                  isDemoMode
                    ? 'Demo data is ON — screens show fabricated records. Click to return to live data.'
                    : 'Turn on demo data to populate every screen with fabricated records for UI testing.'
                }
                className={`p-2 rounded-lg transition-all cursor-pointer ${
                  isDemoMode
                    ? 'bg-amber-500 text-white shadow-md shadow-amber-500/30'
                    : 'text-[var(--foreground)] opacity-70 hover:opacity-100 hover:bg-[var(--glass-border)]'
                }`}
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                </svg>
              </button>
            )}

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className="p-2 text-[var(--foreground)] opacity-70 hover:opacity-100 rounded-lg hover:bg-[var(--glass-border)] transition-all cursor-pointer"
            >
              {theme === 'dark' ? (
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" /></svg>
              ) : (
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" /></svg>
              )}
            </button>

            {/* Global Search Button */}
            <button
              onClick={() => setIsSearchOpen(true)}
              className="p-2 text-[var(--foreground)] opacity-70 hover:opacity-100 rounded-lg hover:bg-[var(--glass-border)] transition-all cursor-pointer"
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </button>

            {/* Notifications Alert Bell */}
            <button
              onClick={() => setIsNotifOpen(true)}
              className="relative p-2 text-[var(--foreground)] opacity-70 hover:text-white rounded-lg hover:bg-hospital-blue/10 transition-all duration-200 cursor-pointer"
            >
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
              </svg>
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[9px] font-bold text-white ring-2 ring-slate-900 animate-pulse">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* Logout Button */}
            <button
              onClick={handleLogout}
              className="px-3.5 py-1.5 text-xs text-rose-500 hover:text-rose-600 font-bold flex items-center justify-center gap-2 rounded-xl border border-rose-500/30 hover:border-rose-500/60 hover:bg-rose-500/10 transition-all shadow-sm cursor-pointer whitespace-nowrap"
            >
              <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
              <span>Logout</span>
            </button>
          </div>
        </header>

        {/* Content Viewport */}
        <main className="flex-1 overflow-y-auto p-6 md:p-8 bg-[var(--background)]">
          <div className="max-w-7xl mx-auto">
            {isAllowed ? (
              children
            ) : (
              <div className="max-w-md w-full clay-card p-8 text-center relative overflow-hidden backdrop-blur-md shadow-2xl mx-auto mt-12">
                <div className="absolute top-0 right-0 -z-10 h-32 w-32 rounded-full bg-rose-500/10 blur-3xl animate-pulse" />
                <div className="h-16 w-16 bg-rose-500/10 border border-rose-500/20 rounded-full flex items-center justify-center mx-auto mb-6 text-rose-500">
                  <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m0-6h.01M5.07 19h13.86c1.54 0 2.502-1.667 1.732-3L13.73 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.73 3z" />
                  </svg>
                </div>
                <h2 className="text-xl font-extrabold text-[var(--foreground)] mb-2 uppercase tracking-wide">
                  Access Denied: Unauthorised Request
                </h2>
                <p className="text-xs text-rose-400 font-mono mb-6 bg-rose-950/20 border border-rose-900/30 py-2.5 px-3 rounded-lg leading-relaxed">
                  Security Policy: Section 20 Enforcement.
                  <br />
                  User: <strong className="text-[var(--foreground)]">@{user.username}</strong> ({role})
                  <br />
                  Route: <strong className="text-[var(--foreground)]">{pathname}</strong>
                </p>
                <p className="text-[var(--foreground)] opacity-70 text-sm mb-6 leading-relaxed">
                  You do not have the required role assignment or granular permission claims context to access this business layer view.
                </p>
                <button
                  onClick={() => router.push('/')}
                  className="bg-hospital-blue hover:bg-sky-500 text-white font-semibold text-xs px-6 py-3 rounded-xl transition-all duration-200 shadow-lg shadow-hospital-blue/15 cursor-pointer uppercase tracking-wider"
                >
                  Return to Dashboard
                </button>
              </div>
            )}
          </div>
        </main>
      </div>

      
      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 h-16 bg-[var(--glass-bg)] border-t border-[var(--glass-border)] backdrop-blur-xl z-50 flex items-center justify-around px-2 pb-safe">
        {bottomNavLinks.map((link) => {
          const isActive = pathname === link.path;
          return (
            <button
              key={link.path}
              onClick={() => router.push(link.path)}
              className={`flex flex-col items-center justify-center w-full h-full space-y-1 transition-colors ${
                isActive ? 'text-hospital-blue' : 'text-[var(--foreground)] opacity-60 hover:opacity-100'
              }`}
            >
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={link.icon} />
              </svg>
              <span className="text-[10px] font-semibold">{link.name}</span>
            </button>
          );
        })}
      </nav>

      {/* Global Search Overlay */}
      {isSearchOpen && (
        <div 
          onClick={() => setIsSearchOpen(false)}
          className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 rf-bg-950 backdrop-blur-md animate-fade-in transition-opacity duration-200"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl clay-card p-5 shadow-2xl rounded-2xl border border-[var(--glass-border)] animate-fade-in"
          >
            <div className="flex items-center gap-3 border-b border-[var(--glass-border)] pb-3">
              <svg className="h-6 w-6 text-hospital-blue shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleSearchEnter(); }}
                placeholder="Search pages and staff..."
                className="flex-1 bg-transparent text-[var(--foreground)] text-lg placeholder:text-[var(--foreground)]/40 focus:outline-none"
                autoFocus
              />
              {searchLoading && (
                <svg className="h-5 w-5 shrink-0 animate-spin text-hospital-blue" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              )}
              <button
                onClick={() => setIsSearchOpen(false)}
                aria-label="Close search"
                className="shrink-0 text-[var(--foreground)] opacity-60 hover:opacity-100 p-1.5 rounded-lg hover:bg-[var(--glass-border)] transition-colors cursor-pointer"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto mt-2 -mx-1 px-1">
              {/* Pages / navigation */}
              {filteredPages.length > 0 && (
                <div className="py-2">
                  <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-[var(--foreground)] opacity-40">
                    Pages
                  </div>
                  {filteredPages.map((link) => (
                    <button
                      key={link.path}
                      onClick={() => goToResult(link.path)}
                      className="w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-[var(--foreground)] opacity-85 hover:opacity-100 hover:bg-hospital-blue/10 hover:text-hospital-blue transition-colors cursor-pointer text-left"
                    >
                      <svg className="h-4 w-4 shrink-0 opacity-70" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={link.icon} />
                      </svg>
                      <span className="truncate">{link.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Staff results */}
              {staffResults.length > 0 && (
                <div className="py-2 border-t border-[var(--glass-border)]">
                  <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-[var(--foreground)] opacity-40">
                    Staff
                  </div>
                  {staffResults.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => goToResult('/staff')}
                      className="w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-[var(--foreground)] opacity-85 hover:opacity-100 hover:bg-hospital-blue/10 hover:text-hospital-blue transition-colors cursor-pointer text-left"
                    >
                      <span className="h-6 w-6 shrink-0 rounded-full bg-hospital-blue/15 text-hospital-blue border border-hospital-blue/30 flex items-center justify-center text-[10px] font-black">
                        {(s.firstName?.charAt(0) || '?').toUpperCase()}
                      </span>
                      <span className="flex-1 min-w-0 truncate font-medium">
                        {[s.firstName, s.lastName].filter(Boolean).join(' ') || 'Unknown'}
                      </span>
                      <span className="shrink-0 text-[10px] font-mono opacity-50">
                        {s.employeeNumber}{s.department?.name ? ` · ${s.department.name}` : ''}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Empty state */}
              {filteredPages.length === 0 && staffResults.length === 0 && !searchLoading && (
                <div className="py-10 text-center text-[var(--foreground)] opacity-50 text-sm font-medium">
                  {paletteQuery
                    ? `No pages or staff match "${searchQuery.trim()}".`
                    : 'Type to search pages and staff records...'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Notifications Alerts Bar Drawer Panel */}
      <NotificationCenter isOpen={isNotifOpen} onClose={() => setIsNotifOpen(false)} />
    </div>
  );
}
