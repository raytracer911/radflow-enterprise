"use client";

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getApiBaseUrl, getAuthToken } from '@/utils/apiUrl';
import { useAuthStore } from '@/store/authStore';

/**
 * Live operational overview for administrators. Replaces the previous static
 * placeholder cards ("TDD Volume 17 Rule 4" etc.) with real, polled data drawn
 * from the same endpoints the rest of the app uses.
 */

type HealthState = { status?: string; database?: string; redis?: string; storage?: string } | null;

interface AuditEntry {
  id: string;
  action?: string;
  eventType?: string;
  module?: string;
  createdAt?: string;
  reason?: string | null;
  user?: { username?: string } | null;
}

interface Stats {
  totalStaff: number;
  activeStaff: number;
  openEmergencies: number;
  theatreCases: number;
  totalEquipment: number;
  availableEquipment: number;
  inUseEquipment: number;
  serviceEquipment: number;
  totalUsers: number;
  lockedUsers: number;
  pendingAssignments: number;
}

const EMPTY: Stats = {
  totalStaff: 0, activeStaff: 0, openEmergencies: 0, theatreCases: 0,
  totalEquipment: 0, availableEquipment: 0, inUseEquipment: 0, serviceEquipment: 0,
  totalUsers: 0, lockedUsers: 0, pendingAssignments: 0,
};

/** Pulls an array out of either a bare array or a paginated envelope. */
const arr = (payload: any, key?: string): any[] => {
  if (Array.isArray(payload)) return payload;
  if (payload && key && Array.isArray(payload[key])) return payload[key];
  return [];
};

const timeAgo = (iso?: string): string => {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  if (isNaN(diff)) return '';
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
};

const humanize = (v?: string): string =>
  (v || '')
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());

const statusTone = (s?: string) => {
  const v = (s || '').toLowerCase();
  if (v === 'healthy' || v === 'ok' || v === 'up') return { label: 'Healthy', color: 'text-emerald-400', dot: 'bg-emerald-400' };
  if (v === 'degraded' || v === 'warning') return { label: 'Degraded', color: 'text-amber-400', dot: 'bg-amber-400' };
  if (!v) return { label: 'Unknown', color: 'text-[var(--foreground)] opacity-50', dot: 'bg-slate-500' };
  return { label: humanize(s), color: 'text-rose-400', dot: 'bg-rose-400' };
};

export function AdminDashboardContent() {
  const router = useRouter();
  const [stats, setStats] = useState<Stats>(EMPTY);
  const [health, setHealth] = useState<HealthState>(null);
  const [activity, setActivity] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const load = useCallback(async () => {
    const token = getAuthToken();
    const base = getApiBaseUrl();
    const headers = token ? { Authorization: `Bearer ${token}` } : undefined;

    // Best-effort per endpoint: one failure never blanks the whole board.
    const getJson = async (path: string): Promise<any> => {
      try {
        const r = await fetch(`${base}${path}`, { headers });
        if (!r.ok) return null;
        const j = await r.json();
        return j && typeof j === 'object' && 'data' in j ? j.data : j;
      } catch {
        return null;
      }
    };

    const [staff, emergency, theatre, equip, users, audit, healthData, assignments] = await Promise.all([
      getJson('/staff'),
      getJson('/emergency'),
      getJson('/theatre'),
      getJson('/equipment'),
      getJson('/users'),
      getJson('/audit'),
      getJson('/health'),
      getJson('/router/assignments'),
    ]);

    const staffArr = arr(staff);
    const emergencyArr = arr(emergency, 'requests');
    const theatreArr = arr(theatre);
    const equipArr = arr(equip);
    const usersArr = arr(users, 'data');
    const auditArr = arr(audit, 'logs');
    const assignArr = arr(assignments);

    const eqStatus = (e: any) => String(e?.status || '').toLowerCase();

    setStats({
      totalStaff: staffArr.length,
      activeStaff: staffArr.filter((s) => s?.isActive !== false).length,
      openEmergencies: emergencyArr.filter(
        (r) => !['completed', 'closed', 'cancelled'].includes(String(r?.status || '').toLowerCase()),
      ).length,
      theatreCases: theatreArr.length,
      totalEquipment: equipArr.length,
      availableEquipment: equipArr.filter((e) => eqStatus(e) === 'operational').length,
      inUseEquipment: equipArr.filter((e) => eqStatus(e) === 'in use').length,
      serviceEquipment: equipArr.filter((e) => !['operational', 'in use'].includes(eqStatus(e))).length,
      totalUsers: usersArr.length,
      lockedUsers: usersArr.filter((u) => u?.isLocked).length,
      pendingAssignments: assignArr.filter((a) =>
        ['pending', 'created', 'sent'].includes(String(a?.status || '').toLowerCase()),
      ).length,
    });

    if (healthData && typeof healthData === 'object') setHealth(healthData);

    setActivity(
      auditArr
        .slice()
        .sort((a, b) => new Date(b?.createdAt || 0).getTime() - new Date(a?.createdAt || 0).getTime())
        .slice(0, 8),
    );

    setLastUpdated(new Date());
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  const { user } = useAuthStore();
  const canManageUsers = !!user?.permissions?.includes('user.edit') || !!user?.roles?.includes('Administrator');

  const kpis = [
    {
      label: 'Active Staff', value: stats.activeStaff, sub: `of ${stats.totalStaff} registered`,
      accent: 'text-hospital-blue', ring: 'bg-hospital-blue/15 border-hospital-blue/30 text-hospital-blue',
      icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z',
      onClick: () => router.push('/staff'),
    },
    {
      label: 'Open Emergencies', value: stats.openEmergencies, sub: 'awaiting resolution',
      accent: 'text-rose-400', ring: 'bg-rose-500/15 border-rose-500/30 text-rose-400',
      icon: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z',
      onClick: () => router.push('/emergency'),
    },
    {
      label: 'Theatre Cases', value: stats.theatreCases, sub: 'scheduled procedures',
      accent: 'text-violet-400', ring: 'bg-violet-500/15 border-violet-500/30 text-violet-400',
      icon: 'M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10',
      onClick: () => router.push('/scheduler'),
    },
    {
      label: 'Diagnostic Units', value: stats.totalEquipment, sub: `${stats.availableEquipment} available now`,
      accent: 'text-teal-400', ring: 'bg-teal-500/15 border-teal-500/30 text-teal-400',
      icon: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4',
      onClick: () => router.push('/equipment'),
    },
    canManageUsers
      ? {
          label: 'Registered Users', value: stats.totalUsers, sub: `${stats.lockedUsers} locked`,
          accent: 'text-sky-400', ring: 'bg-sky-500/15 border-sky-500/30 text-sky-400',
          icon: 'M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z',
          onClick: () => router.push('/users'),
        }
      : {
          label: 'Shifts Planner', value: stats.totalStaff, sub: `${stats.activeStaff} active staff`,
          accent: 'text-sky-400', ring: 'bg-sky-500/15 border-sky-500/30 text-sky-400',
          icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
          onClick: () => router.push('/shifts'),
        },
    {
      label: 'Pending Assignments', value: stats.pendingAssignments, sub: 'awaiting routing',
      accent: 'text-amber-400', ring: 'bg-amber-500/15 border-amber-500/30 text-amber-400',
      icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01',
      onClick: () => router.push('/assignments'),
    },
  ];

  const services = [
    { name: 'API', value: health?.status },
    { name: 'Database', value: health?.database },
    { name: 'Redis Cache', value: health?.redis },
    { name: 'Storage', value: health?.storage },
  ];

  const fleetTotal = stats.totalEquipment || 1;

  return (
    <div className="space-y-8">
      {/* Section heading */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="text-lg font-bold text-[var(--foreground)] flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
          Live Operations Overview
        </h2>
        <span className="text-[10px] font-mono text-[var(--foreground)] opacity-50">
          {loading ? 'Loading…' : lastUpdated ? `Updated ${timeAgo(lastUpdated.toISOString())}` : ''}
        </span>
      </div>

      {/* KPI grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {kpis.map((k) => (
          <button
            key={k.label}
            onClick={k.onClick}
            className="clay-card clay-card-hoverable p-6 flex items-center gap-4 text-left cursor-pointer border border-[var(--glass-border)]"
          >
            <div className={`h-14 w-14 rounded-2xl border flex items-center justify-center shrink-0 ${k.ring}`}>
              <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={k.icon} />
              </svg>
            </div>
            <div className="min-w-0">
              <div className={`text-3xl font-black tracking-tight leading-none ${k.accent}`}>{k.value}</div>
              <div className="text-sm font-bold text-[var(--foreground)] mt-1 truncate">{k.label}</div>
              <div className="text-xs text-[var(--foreground)] opacity-50 mt-0.5 truncate">{k.sub}</div>
            </div>
          </button>
        ))}
      </div>

      {/* Lower row: activity + status/fleet */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent activity */}
        <div className="lg:col-span-2 clay-card p-6">
          <h3 className="text-sm font-bold text-[var(--foreground)] uppercase tracking-wider mb-4">
            Recent Activity
          </h3>
          {activity.length === 0 ? (
            <p className="text-sm text-[var(--foreground)] opacity-50 py-6 text-center">
              {loading ? 'Loading activity…' : 'No recent activity recorded.'}
            </p>
          ) : (
            <div className="divide-y divide-[var(--glass-border)]">
              {activity.map((a) => (
                <div key={a.id} className="flex items-start gap-3 py-3">
                  <span className="h-8 w-8 shrink-0 rounded-lg bg-hospital-blue/10 border border-hospital-blue/20 text-hospital-blue flex items-center justify-center text-[10px] font-black">
                    {(a.module || a.action || '?').slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-[var(--foreground)] truncate">
                      {humanize(a.action || a.eventType)}
                    </div>
                    <div className="text-xs text-[var(--foreground)] opacity-60 truncate">
                      {a.user?.username ? `@${a.user.username}` : 'system'}
                      {a.module ? ` · ${humanize(a.module)}` : ''}
                      {a.reason ? ` · ${a.reason}` : ''}
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-[var(--foreground)] opacity-40 shrink-0 mt-1">
                    {timeAgo(a.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
          <button
            onClick={() => router.push('/audit')}
            className="mt-4 text-xs font-semibold text-hospital-blue hover:underline cursor-pointer"
          >
            View full audit ledger →
          </button>
        </div>

        {/* Right column: system status + fleet */}
        <div className="space-y-6">
          {/* System status */}
          <div className="clay-card p-6">
            <h3 className="text-sm font-bold text-[var(--foreground)] uppercase tracking-wider mb-4">
              System Status
            </h3>
            <div className="space-y-3">
              {services.map((s) => {
                const t = statusTone(s.value);
                return (
                  <div key={s.name} className="flex items-center justify-between">
                    <span className="text-sm text-[var(--foreground)] opacity-80">{s.name}</span>
                    <span className={`text-xs font-bold flex items-center gap-1.5 ${t.color}`}>
                      <span className={`h-2 w-2 rounded-full ${t.dot} ${t.label === 'Healthy' ? 'animate-pulse' : ''}`} />
                      {t.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Fleet availability */}
          <div className="clay-card p-6">
            <h3 className="text-sm font-bold text-[var(--foreground)] uppercase tracking-wider mb-4">
              Fleet Availability
            </h3>
            {stats.totalEquipment === 0 ? (
              <p className="text-sm text-[var(--foreground)] opacity-50">No machines registered yet.</p>
            ) : (
              <>
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--glass-border)] mb-4">
                  <div className="bg-emerald-500" style={{ width: `${(stats.availableEquipment / fleetTotal) * 100}%` }} />
                  <div className="bg-amber-500" style={{ width: `${(stats.inUseEquipment / fleetTotal) * 100}%` }} />
                  <div className="bg-rose-500" style={{ width: `${(stats.serviceEquipment / fleetTotal) * 100}%` }} />
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-[var(--foreground)] opacity-80"><span className="h-2 w-2 rounded-full bg-emerald-500" />Available</span>
                    <span className="font-bold text-[var(--foreground)]">{stats.availableEquipment}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-[var(--foreground)] opacity-80"><span className="h-2 w-2 rounded-full bg-amber-500" />In Use</span>
                    <span className="font-bold text-[var(--foreground)]">{stats.inUseEquipment}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-[var(--foreground)] opacity-80"><span className="h-2 w-2 rounded-full bg-rose-500" />Out of Service</span>
                    <span className="font-bold text-[var(--foreground)]">{stats.serviceEquipment}</span>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
