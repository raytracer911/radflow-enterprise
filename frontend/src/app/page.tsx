"use client";

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';

export default function Home() {
  const router = useRouter();
  const { user, initializeAuth, accessToken } = useAuthStore();
  const [receptionCases, setReceptionCases] = useState<any[]>([]);
  const [loadingCases, setLoadingCases] = useState(true);
  const [receptionStats, setReceptionStats] = useState({
    ongoingCases: 0,
    waitingPatients: 0,
    todaysNewPatients: 0,
    todaysTotalCases: 0,
  });

  useEffect(() => {
    initializeAuth();
  }, [initializeAuth]);

  const roleList = user?.roles || (user?.role ? [user.role] : []);
  const isReception = roleList.some((r: string) => r.toLowerCase().includes('reception')) ||
                      (typeof user?.role === 'string' && user.role.toLowerCase().includes('reception'));

  useEffect(() => {
    if (!isReception || !accessToken) return;

    const fetchReceptionData = async () => {
      setLoadingCases(true);
      try {
        const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
        const res = await fetch(`${API_URL}/emergency`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (res.ok) {
          const raw = await res.json();
          const list = Array.isArray(raw) ? raw : (raw.data || []);
          const cases = Array.isArray(list) ? list : [];
          setReceptionCases(cases);

          const todayStr = new Date().toISOString().split('T')[0];
          const ongoing = cases.filter((c: any) =>
            ['Assigned', 'In Progress', 'IN_PROGRESS', 'ASSIGNED'].includes(c.status)
          ).length;
          const waiting = cases.filter((c: any) =>
            ['Pending', 'PENDING', 'Requested'].includes(c.status)
          ).length;
          const newToday = cases.filter((c: any) => {
            const dt = c.createdAt || c.requestedAt || '';
            return dt.startsWith(todayStr);
          }).length;

          setReceptionStats({
            ongoingCases: ongoing,
            waitingPatients: waiting,
            todaysNewPatients: newToday,
            todaysTotalCases: cases.length,
          });
        }
      } catch (err) {
        console.warn('[ReceptionDashboard] Failed to fetch emergency cases:', err);
      } finally {
        setLoadingCases(false);
      }
    };

    fetchReceptionData();
  }, [isReception, accessToken]);

  if (!user) {
    return null; // Let AuthenticatedLayout handle redirect or loader
  }

  // If Reception user, render dedicated Reception Dashboard matching the spec
  if (isReception) {
    return (
      <AuthenticatedLayout>
        <div className="space-y-8 animate-fade-in">
          {/* Header Bar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--glass-border)] pb-6">
            <div>
              <h1 className="text-2xl md:text-3xl font-black tracking-tight text-[var(--foreground)] rf-font-display">
                Reception Dashboard
              </h1>
              <p className="text-xs md:text-sm text-[var(--foreground)] opacity-60 mt-1 font-medium">
                Patient intake, modality routing, and check-in status overview
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => router.push('/emergency')}
                className="clay-btn clay-btn-danger px-4 py-2.5 text-xs font-bold uppercase tracking-wider flex items-center gap-2 cursor-pointer shadow-md"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <span>ED Intake</span>
              </button>
            </div>
          </div>

          {/* 4 KPI Stat Cards Row matching reference spec */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {/* Card 1: Ongoing Cases */}
            <div className="clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] cursor-default border border-[var(--glass-border)] shadow-xl relative overflow-hidden">
              <div className="h-14 w-14 rounded-full bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center shrink-0 shadow-lg shadow-sky-500/10">
                <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-3xl font-black tracking-tight text-[var(--foreground)] rf-font-display leading-none">
                  {receptionStats.ongoingCases}
                </div>
                <div className="text-sm font-bold text-[var(--foreground)] opacity-90 mt-1 truncate">
                  Ongoing Cases
                </div>
                <div className="text-xs text-[var(--foreground)] opacity-50 mt-0.5 font-medium">
                  In progress
                </div>
              </div>
            </div>

            {/* Card 2: Waiting Patients */}
            <div className="clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] cursor-default border border-[var(--glass-border)] shadow-xl relative overflow-hidden">
              <div className="h-14 w-14 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0 shadow-lg shadow-emerald-500/10">
                <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-3xl font-black tracking-tight text-[var(--foreground)] rf-font-display leading-none">
                  {receptionStats.waitingPatients}
                </div>
                <div className="text-sm font-bold text-[var(--foreground)] opacity-90 mt-1 truncate">
                  Waiting Patients
                </div>
                <div className="text-xs text-[var(--foreground)] opacity-50 mt-0.5 font-medium">
                  Ready to assign
                </div>
              </div>
            </div>

            {/* Card 3: Today's New Patients */}
            <div className="clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] cursor-default border border-[var(--glass-border)] shadow-xl relative overflow-hidden">
              <div className="h-14 w-14 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-400 flex items-center justify-center shrink-0 shadow-lg shadow-purple-500/10">
                <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 3h3m-6-3h.01M9 16h.01" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-3xl font-black tracking-tight text-[var(--foreground)] rf-font-display leading-none">
                  {receptionStats.todaysNewPatients}
                </div>
                <div className="text-sm font-bold text-[var(--foreground)] opacity-90 mt-1 truncate">
                  Today's New Patients
                </div>
                <div className="text-xs text-[var(--foreground)] opacity-50 mt-0.5 font-medium">
                  Registered today
                </div>
              </div>
            </div>

            {/* Card 4: Today's Total Cases */}
            <div className="clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] cursor-default border border-[var(--glass-border)] shadow-xl relative overflow-hidden">
              <div className="h-14 w-14 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0 shadow-lg shadow-amber-500/10">
                <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-3xl font-black tracking-tight text-[var(--foreground)] rf-font-display leading-none">
                  {receptionStats.todaysTotalCases}
                </div>
                <div className="text-sm font-bold text-[var(--foreground)] opacity-90 mt-1 truncate">
                  Today's Total Cases
                </div>
                <div className="text-xs text-[var(--foreground)] opacity-50 mt-0.5 font-medium">
                  All modalities
                </div>
              </div>
            </div>
          </div>

          {/* Active Intake Roster Table */}
          <div className="clay-card p-6 rounded-2xl border border-[var(--glass-border)] shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div>
                <h3 className="text-lg font-bold text-[var(--foreground)]">Patient Check-In & Intake Roster</h3>
                <p className="text-xs text-[var(--foreground)] opacity-60 mt-0.5">Real-time status of registered radiology patients</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => router.push('/emergency')}
                  className="clay-btn clay-btn-primary px-3.5 py-2 text-xs font-semibold"
                >
                  Register Emergency Case
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left text-[var(--foreground)] opacity-90">
                <thead className="text-xs uppercase bg-[var(--background)]/80 text-[var(--foreground)] opacity-80 border-b border-[var(--glass-border)]">
                  <tr>
                    <th scope="col" className="px-5 py-3.5">Patient ID</th>
                    <th scope="col" className="px-5 py-3.5">Patient Name</th>
                    <th scope="col" className="px-5 py-3.5">Modality</th>
                    <th scope="col" className="px-5 py-3.5">Priority</th>
                    <th scope="col" className="px-5 py-3.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)]/50">
                  {loadingCases ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-[var(--foreground)] opacity-60 text-xs font-medium">
                        Loading patient roster...
                      </td>
                    </tr>
                  ) : receptionCases.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-[var(--foreground)] opacity-60 text-xs font-medium">
                        No active patient cases registered today. Click "Register Emergency Case" to create a new intake.
                      </td>
                    </tr>
                  ) : (
                    receptionCases.map((c: any) => {
                      const priority = c.urgencyLevel || c.priority || 'NORMAL';
                      const isCritical = priority.toUpperCase() === 'CRITICAL';
                      const isHigh = priority.toUpperCase() === 'HIGH';
                      return (
                        <tr key={c.id} className="hover:bg-hospital-blue/5 transition-colors">
                          <td className="px-5 py-4 font-mono font-bold text-hospital-blue">
                            {c.patientId || c.patientIdentifier || `PAT-${c.id.slice(0, 6)}`}
                          </td>
                          <td className="px-5 py-4 font-semibold text-[var(--foreground)]">
                            {c.patientName || c.name || 'Anonymous / Unregistered'}
                          </td>
                          <td className="px-5 py-4 font-semibold">{c.modality || c.requestedModality || 'Diagnostic'}</td>
                          <td className="px-5 py-4">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                                isCritical
                                  ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                                  : isHigh
                                  ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                                  : 'bg-hospital-blue/15 text-hospital-blue border border-hospital-blue/30'
                              }`}
                            >
                              {priority}
                            </span>
                          </td>
                          <td className="px-5 py-4">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                                c.status === 'Completed'
                                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                  : c.status === 'In Progress' || c.status === 'Assigned'
                                  ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                                  : 'bg-hospital-blue/15 text-hospital-blue border border-hospital-blue/30'
                              }`}
                            >
                              {c.status || 'Pending'}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </AuthenticatedLayout>
    );
  }

  return (
    <AuthenticatedLayout>
      {/* Welcome Section */}
      <div className="relative mb-10 overflow-hidden clay-card p-8 md:p-10">
        <div className="absolute top-0 right-0 -z-10 h-64 w-64 rounded-full bg-hospital-blue/10 blur-3xl" />
        <div className="max-w-2xl">
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-[var(--foreground)] mb-3">
            Welcome back, {user.username}!
          </h1>
          <p className="text-[var(--foreground)] opacity-70 leading-relaxed text-sm md:text-base">
            You are signed in as a <span className="text-hospital-blue font-semibold">{user.roles.join(', ')}</span>. Below is your specialized workspace showing authorization status and available system capabilities.
          </p>
          {user.roles.some((r) => ['Administrator', 'Supervisor'].includes(r)) && (
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                onClick={() => router.push('/staff')}
                className="clay-btn clay-btn-primary px-4 py-2.5 text-sm"
              >
                Manage Staff & Leaves &rarr;
              </button>
              <button
                onClick={() => router.push('/assignments')}
                className="clay-btn clay-btn-outline px-4 py-2.5 text-sm"
              >
                Live Assignments Tracker &rarr;
              </button>
              <button
                onClick={() => router.push('/emergency')}
                className="clay-btn clay-btn-danger px-4 py-2.5 text-sm"
              >
                ED Trauma Board &rarr;
              </button>
              <button
                onClick={() => router.push('/scheduler')}
                className="clay-btn clay-btn-outline px-4 py-2.5 text-sm"
              >
                OR Case Scheduler &rarr;
              </button>
              <button
                onClick={() => router.push('/dashboard/supervisor')}
                className="clay-btn clay-btn-primary px-4 py-2.5 text-sm"
              >
                Supervisor Console &rarr;
              </button>
              <button
                onClick={() => router.push('/dashboard/radiographer')}
                className="clay-btn clay-btn-secondary px-4 py-2.5 text-sm"
              >
                Radiographer Board &rarr;
              </button>
              {user.roles.includes('Administrator') && (
                <button
                  onClick={() => router.push('/dashboard/health')}
                  className="clay-btn clay-btn-outline px-4 py-2.5 text-sm opacity-75 hover:opacity-100"
                >
                  Infrastructure Panel &rarr;
                </button>
              )}
            </div>
          )}
          {!user.roles.some((r) => ['Administrator', 'Supervisor'].includes(r)) && (
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                onClick={() => router.push('/dashboard/radiographer')}
                className="clay-btn clay-btn-secondary px-4 py-2.5 text-sm"
              >
                My Radiographer Board &rarr;
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Quick Action Panel */}
      <div className="mb-10">
        <h2 className="text-xl font-bold text-[var(--foreground)] mb-4">Quick Actions</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <button onClick={() => router.push('/emergency')} className="flex flex-col items-center justify-center gap-3 clay-card clay-card-hoverable p-4 cursor-pointer">
            <div className="h-12 w-12 rounded-full bg-rose-500/20 text-rose-500 flex items-center justify-center">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
            </div>
            <span className="text-sm font-semibold text-[var(--foreground)]">New Emergency</span>
          </button>
          
          <button onClick={() => router.push('/assignments')} className="flex flex-col items-center justify-center gap-3 clay-card clay-card-hoverable p-4 cursor-pointer">
            <div className="h-12 w-12 rounded-full bg-hospital-blue/20 text-hospital-blue flex items-center justify-center">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>
            </div>
            <span className="text-sm font-semibold text-[var(--foreground)]">Assign Staff</span>
          </button>
          
          <button onClick={() => router.push('/scheduler')} className="flex flex-col items-center justify-center gap-3 clay-card clay-card-hoverable p-4 cursor-pointer">
            <div className="h-12 w-12 rounded-full bg-sky-500/20 text-sky-400 flex items-center justify-center">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
            </div>
            <span className="text-sm font-semibold text-[var(--foreground)]">New Theatre Case</span>
          </button>
          
          <button onClick={() => router.push('/leave')} className="flex flex-col items-center justify-center gap-3 clay-card clay-card-hoverable p-4 cursor-pointer">
            <div className="h-12 w-12 rounded-full bg-teal/20 text-teal flex items-center justify-center">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 7H7.5a2.5 2.5 0 000 5H12M12 7v5m0-5V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
            </div>
            <span className="text-sm font-semibold text-[var(--foreground)]">Request Leave</span>
          </button>
        </div>
      </div>

      {user.roles.includes('Administrator') && (
        <>
          {/* Info Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
            <div className="clay-card p-6">
              <div className="h-10 w-10 rounded-lg bg-hospital-blue/10 text-hospital-blue flex items-center justify-center mb-4">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
              </div>
              <h3 className="font-semibold text-[var(--foreground)] mb-2">Session Secure</h3>
              <p className="text-xs text-[var(--foreground)] opacity-70 leading-normal">
                Active JWT tokens signed via server key. Automatically refreshed on expiration.
              </p>
              <div className="mt-4 flex flex-col gap-1.5 font-mono text-[10px] text-[var(--foreground)] opacity-50 border-t border-[var(--glass-border)] pt-3">
                <div className="flex justify-between">
                  <span>Access Token:</span>
                  <span className="text-emerald-500 truncate max-w-[120px]">{accessToken ? 'Active (Bearer)' : 'None'}</span>
                </div>
              </div>
            </div>

            <div className="clay-card p-6">
              <div className="h-10 w-10 rounded-lg bg-hospital-blue/10 text-hospital-blue flex items-center justify-center mb-4">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
              </div>
              <h3 className="font-semibold text-[var(--foreground)] mb-2">Role Permissions</h3>
              <p className="text-xs text-[var(--foreground)] opacity-70 leading-normal">
                Your access privileges are managed dynamically based on the verified TDD Volume 16 RBAC matrix.
              </p>
              <div className="mt-4 flex flex-col gap-1.5 font-mono text-[10px] text-[var(--foreground)] opacity-50 border-t border-[var(--glass-border)] pt-3">
                <div className="flex justify-between">
                  <span>Access Layer:</span>
                  <span className="text-hospital-blue font-semibold">{user.roles.includes('Administrator') ? 'ROOT_ADMIN' : 'STANDARD_ACCESS'}</span>
                </div>
              </div>
            </div>

            <div className="clay-card p-6">
              <div className="h-10 w-10 rounded-lg bg-hospital-blue/10 text-hospital-blue flex items-center justify-center mb-4">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="font-semibold text-[var(--foreground)] mb-2">System Auditing</h3>
              <p className="text-xs text-[var(--foreground)] opacity-70 leading-normal">
                All state transitions and manual overrides require a text justification log mapped back to the database router.
              </p>
              <div className="mt-4 flex flex-col gap-1.5 font-mono text-[10px] text-[var(--foreground)] opacity-50 border-t border-[var(--glass-border)] pt-3">
                <div className="flex justify-between">
                  <span>Compliance Level:</span>
                  <span className="text-amber-400">TDD Volume 17 Rule 4</span>
                </div>
              </div>
            </div>
          </div>

          {/* Roles Capabilities Matrix Info */}
          <div className="clay-card p-6">
            <h3 className="text-lg font-bold text-[var(--foreground)] mb-4">RBAC Systems Overview</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left text-[var(--foreground)] opacity-70">
                <thead className="text-xs uppercase bg-[var(--background)]/80 text-[var(--foreground)] opacity-90 border-b border-[var(--glass-border)]">
                  <tr>
                    <th scope="col" className="px-6 py-3">Role</th>
                    <th scope="col" className="px-6 py-3">Description</th>
                    <th scope="col" className="px-6 py-3">System Permissions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50">
                  <tr>
                    <td className="px-6 py-4 font-semibold text-[var(--foreground)]">Administrator</td>
                    <td className="px-6 py-4">Full core and database configurations</td>
                    <td className="px-6 py-4 text-emerald-400">Owner Access (All Modules)</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-4 font-semibold text-[var(--foreground)]">Supervisor</td>
                    <td className="px-6 py-4">Shift operations and forced override authorization</td>
                    <td className="px-6 py-4 text-hospital-blue">Edit / Manual Override Logs</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-4 font-semibold text-[var(--foreground)]">Staff</td>
                    <td className="px-6 py-4">Perform diagnostic scans & shift assignments</td>
                    <td className="px-6 py-4 text-[var(--foreground)] opacity-90">Accept / Reject Shifts</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </AuthenticatedLayout>
  );
}



