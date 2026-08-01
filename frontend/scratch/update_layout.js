const fs = require('fs');

const filePath = 'C:/RADFLOW-ENTERPRISE/frontend/src/app/components/layouts/AuthenticatedLayout.tsx';
let content = fs.readFileSync(filePath, 'utf8');

const isRouteAllowedStart = content.indexOf('const isRouteAllowed = (path: string): boolean => {');
const navLinksEnd = content.indexOf('const navLinks = getNavLinks();');

if (isRouteAllowedStart !== -1 && navLinksEnd !== -1) {
  const newLogic = `const isRouteAllowed = (path: string): boolean => {
    if (role === 'Administrator') return true;

    const normalized = path === '/' ? '/' : path.replace(/\\/$/, '');
    if (['/', '/profile', '/notifications', '/assignments/my', '/shifts/my', '/dashboard/radiographer', '/dashboard/supervisor'].includes(normalized)) return true;

    const routePermissionMap: Record<string, string> = {
      '/staff': 'staff.view',
      '/users': 'user.edit',
      '/shifts': 'shift.view',
      '/leave': 'leave.view',
      '/assignments': 'assignment.view',
      '/emergency': 'emergency.view',
      '/scheduler': 'theatre.view',
      '/carm': 'carm.view',
      '/reports': 'report.view',
      '/analytics': 'analytics.view',
      '/audit': 'audit.view',
      '/config': 'config.view',
      '/backup': 'backup.view',
      '/dashboard/health': 'config.view'
    };

    const reqPerm = routePermissionMap[normalized];
    if (reqPerm) {
      return user.permissions?.includes(reqPerm) ?? false;
    }

    return false;
  };

  const getNavLinks = () => {
    const allLinks = [
      { name: 'Core Dashboard', path: '/', icon: 'M4 6a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2H6a2 2 0 01-2-2v-4zM14 16a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2h-2a2 2 0 01-2-2v-4z', reqPerm: null },
      { name: 'My Assignments', path: '/assignments/my', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4', reqPerm: null },
      { name: 'My Schedule', path: '/shifts/my', icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z', reqPerm: null },
      { name: 'Staff Registry', path: '/staff', icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z', reqPerm: 'staff.view' },
      { name: 'Users Control', path: '/users', icon: 'M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z', reqPerm: 'user.edit' },
      { name: 'Shifts Planner', path: '/shifts', icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z', reqPerm: 'shift.view' },
      { name: 'Leaves Control', path: '/leave', icon: 'M12 7H7.5a2.5 2.5 0 000 5H12M12 7v5m0-5V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10', reqPerm: 'leave.view' },
      { name: 'Assignments Grid', path: '/assignments', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4', reqPerm: 'assignment.view' },
      { name: 'ED Trauma Board', path: '/emergency', icon: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z', reqPerm: 'emergency.view' },
      { name: 'Theatre Suite', path: '/scheduler', icon: 'M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10', reqPerm: 'theatre.view' },
      { name: 'C-Arm Logistics', path: '/carm', icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z', reqPerm: 'carm.view' },
      { name: 'Reports Console', path: '/reports', icon: 'M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z', reqPerm: 'report.view' },
      { name: 'Analytics Board', path: '/analytics', icon: 'M16 8v8m-4-5v5m-4-2v2M2 4h20v16H2V4z', reqPerm: 'analytics.view' },
      { name: 'Audit Ledger', path: '/audit', icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z', reqPerm: 'audit.view' },
      { name: 'Configurations', path: '/config', icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z', reqPerm: 'config.view' },
      { name: 'Backups Lock', path: '/backup', icon: 'M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z', reqPerm: 'backup.view' },
      { name: 'Infrastructure Panel', path: '/dashboard/health', icon: 'M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z', reqPerm: 'config.view' },
      { name: 'Notifications', path: '/notifications', icon: 'M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9', reqPerm: null },
      { name: 'My Profile', path: '/profile', icon: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z', reqPerm: null },
    ];

    if (role === 'Administrator') {
      return allLinks.filter(l => l.name !== 'My Assignments' && l.name !== 'My Schedule');
    }

    return allLinks.filter(link => {
      if (!link.reqPerm) return true;
      return user.permissions?.includes(link.reqPerm);
    });
  };

  `

  content = content.slice(0, isRouteAllowedStart) + newLogic + content.slice(navLinksEnd);
  fs.writeFileSync(filePath, content, 'utf8');
}
