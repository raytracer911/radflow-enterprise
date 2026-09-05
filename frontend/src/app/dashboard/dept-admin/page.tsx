"use client";

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import { notify } from '@/utils/dialog';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

interface StaffProfile {
  id: string;
  firstName: string;
  lastName: string;
  availability: string;
  status: string;
  designation?: string;
  activeShift?: {
    name: string;
    startTime: string;
    endTime: string;
  } | null;
}

interface LeaveRecord {
  id: string;
  staffId: string;
  staffName?: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  reason?: string;
  status: string;
}

interface EmergencyCase {
  id: string;
  patientIdentifier?: string;
  patientName?: string;
  modality: string;
  urgencyLevel?: string;
  status: string;
  createdAt: string;
}

interface TheatreCase {
  id: string;
  procedureName: string;
  theatreRoom: string;
  scheduledDatetime: string;
  status: string;
}

interface EquipmentItem {
  id: string;
  name: string;
  type: string;
  status: string;
  location?: string;
}

export default function DeptAdminDashboard() {
  const router = useRouter();
  const { user, initializeAuth, accessToken } = useAuthStore();

  const [staff, setStaff] = useState<StaffProfile[]>([]);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [emergencies, setEmergencies] = useState<EmergencyCase[]>([]);
  const [theatres, setTheatres] = useState<TheatreCase[]>([]);
  const [equipment, setEquipment] = useState<EquipmentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  useEffect(() => {
    initializeAuth();
  }, [initializeAuth]);

  useEffect(() => {
    if (!user && !localStorage.getItem('access_token')) {
      router.push('/login');
      return;
    }
    const roleList = user?.roles || (user?.role ? [user.role] : []);
    const isAuthorized = roleList.some((r: string) =>
      ['Administrator', 'Department Administrator', 'Department Admin', 'Supervisor'].includes(r) ||
      r.toLowerCase().includes('admin') ||
      r.toLowerCase().includes('supervisor')
    );
    if (user && !isAuthorized) {
      router.push('/');
    }
  }, [user, router]);

  const fetchData = useCallback(async () => {
    if (!accessToken) return;
    try {
      // 1. Fetch Staff
      const staffRes = await fetch(`${API_URL}/staff`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (staffRes.ok) {
        const raw = await staffRes.json();
        setStaff(Array.isArray(raw.data) ? raw.data : Array.isArray(raw) ? raw : []);
      }

      // 2. Fetch Leaves
      const leaveRes = await fetch(`${API_URL}/leave`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (leaveRes.ok) {
        const raw = await leaveRes.json();
        setLeaves(Array.isArray(raw.data) ? raw.data : Array.isArray(raw) ? raw : []);
      }

      // 3. Fetch Emergency Cases
      const emRes = await fetch(`${API_URL}/emergency`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (emRes.ok) {
        const raw = await emRes.json();
        setEmergencies(Array.isArray(raw.data) ? raw.data : Array.isArray(raw.requests) ? raw.requests : Array.isArray(raw) ? raw : []);
      }

      // 4. Fetch Theatre Cases
      const thRes = await fetch(`${API_URL}/theatre`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (thRes.ok) {
        const raw = await thRes.json();
        setTheatres(Array.isArray(raw.data) ? raw.data : Array.isArray(raw) ? raw : []);
      }

      // 5. Fetch Equipment Fleet
      const eqRes = await fetch(`${API_URL}/equipment`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (eqRes.ok) {
        const raw = await eqRes.json();
        setEquipment(Array.isArray(raw.data) ? raw.data : Array.isArray(raw) ? raw : []);
      }

      setErrorMsg(null);
    } catch (err) {
      console.warn('[DeptAdminDashboard] Error fetching telemetry:', err);
      setErrorMsg(err instanceof Error ? err.message : 'Error fetching telemetry data');
    } finally {
      setIsLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (accessToken) {
      fetchData();
      const interval = setInterval(fetchData, 5000);
      return () => clearInterval(interval);
    }
  }, [accessToken, fetchData]);

  const handleApproveLeave = async (leaveId: string) => {
    if (!accessToken) return;
    setActionLoadingId(leaveId);
    try {
      const res = await fetch(`${API_URL}/leave/${leaveId}/approve`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!res.ok) throw new Error('Failed to approve leave request');
      setLeaves((prev) => prev.map((l) => (l.id === leaveId ? { ...l, status: 'Approved' } : l)));
      notify('Leave request approved successfully');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to approve leave');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRejectLeave = async (leaveId: string) => {
    if (!accessToken) return;
    setActionLoadingId(leaveId);
    try {
      const res = await fetch(`${API_URL}/leave/${leaveId}/reject`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ rejectionReason: 'Declined by Department Administrator' }),
      });
      if (!res.ok) throw new Error('Failed to decline leave request');
      setLeaves((prev) => prev.map((l) => (l.id === leaveId ? { ...l, status: 'Rejected' } : l)));
      notify('Leave request declined');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to decline leave');
    } finally {
      setActionLoadingId(null);
    }
  };

  const staffList = Array.isArray(staff) ? staff : [];
  const activeStaff = staffList.filter((s) => s.status === 'Active' && s.availability !== 'Off Duty');
  const busyStaff = activeStaff.filter((s) => s.availability === 'Busy');

  const pendingLeaves = (Array.isArray(leaves) ? leaves : []).filter(
    (l) => l.status === 'Submitted' || l.status === 'Pending Review' || l.status === 'Pending'
  );

  const activeEmergencies = (Array.isArray(emergencies) ? emergencies : []).filter((e) =>
    ['Pending', 'Assigned', 'In Progress', 'Processing'].includes(e.status)
  );

  const activeTheatres = (Array.isArray(theatres) ? theatres : []).filter((t) =>
    ['Scheduled', 'In Progress', 'Assigned'].includes(t.status)
  );

  const totalEq = Array.isArray(equipment) ? equipment.length : 0;
  const readyEq = (Array.isArray(equipment) ? equipment : []).filter((e) =>
    ['Available', 'Ready', 'Deployed', 'In Use'].includes(e.status)
  ).length;

  return (
    <AuthenticatedLayout>
      <div className="space-y-8 animate-fade-in pb-12">
        {/* Header Console Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--glass-border)] pb-6 pt-2">
          <div>
            <h1 className="text-3xl font-black tracking-tight text-[var(--foreground)] rf-font-display flex items-center gap-3">
              <span className="p-2 rounded-2xl bg-hospital-blue/15 text-hospital-blue border border-hospital-blue/30">
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5m0 0h4m-4 0V11m0 0h4m-4 0H7" />
                </svg>
              </span>
              Department Administrator Console
            </h1>
            <p className="text-xs md:text-sm text-[var(--foreground)] opacity-60 font-medium mt-1">
              Departmental Operations, Staff Roster Management, Leave Approvals & Clinical Asset Telemetry
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => router.push('/staff')}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-hospital-blue text-white shadow-lg shadow-hospital-blue/20 hover:scale-105 active:scale-95 transition-all flex items-center gap-2 cursor-pointer"
            >
              <span>Staff Registry</span>
            </button>
            <button
              onClick={() => router.push('/leave')}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30 hover:bg-amber-500/25 transition-all flex items-center gap-2 cursor-pointer"
            >
              <span>Leaves Control</span>
              {pendingLeaves.length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] bg-amber-500 text-black font-black">
                  {pendingLeaves.length}
                </span>
              )}
            </button>
            <button
              onClick={() => router.push('/analytics')}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25 transition-all flex items-center gap-2 cursor-pointer"
            >
              <span>Analytics Board</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-2xl text-rose-300 text-sm font-semibold flex items-center gap-3">
            <svg className="h-5 w-5 shrink-0 text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Top Operational Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {/* Active Staff Coverage */}
          <div className="clay-card p-6 rounded-3xl border border-[var(--glass-border)] shadow-xl flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wider">
                Staff On Duty
              </span>
              <div className="h-9 w-9 rounded-xl bg-hospital-blue/15 text-hospital-blue flex items-center justify-center">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
              </div>
            </div>
            <div>
              <div className="text-3xl font-black text-[var(--foreground)] rf-font-display">
                {activeStaff.length} <span className="text-sm font-normal text-[var(--foreground)] opacity-50">/ {staffList.length}</span>
              </div>
              <p className="text-xs text-[var(--foreground)] opacity-70 mt-1">
                {busyStaff.length} staff currently assigned to procedures
              </p>
            </div>
          </div>

          {/* Pending Leave Requests */}
          <div className="clay-card p-6 rounded-3xl border border-[var(--glass-border)] shadow-xl flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wider">
                Pending Leave Reviews
              </span>
              <div className="h-9 w-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
            </div>
            <div>
              <div className="text-3xl font-black text-[var(--foreground)] rf-font-display">
                {pendingLeaves.length}
              </div>
              <p className="text-xs text-[var(--foreground)] opacity-70 mt-1">
                Awaiting administrator authorization
              </p>
            </div>
          </div>

          {/* Active Workload (ER + Theatre) */}
          <div className="clay-card p-6 rounded-3xl border border-[var(--glass-border)] shadow-xl flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wider">
                Active Cases
              </span>
              <div className="h-9 w-9 rounded-xl bg-rose-500/15 text-rose-400 flex items-center justify-center">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
            </div>
            <div>
              <div className="text-3xl font-black text-[var(--foreground)] rf-font-display">
                {activeEmergencies.length + activeTheatres.length}
              </div>
              <p className="text-xs text-[var(--foreground)] opacity-70 mt-1">
                {activeEmergencies.length} Emergency &bull; {activeTheatres.length} Operating Theatre
              </p>
            </div>
          </div>

          {/* Equipment Readiness */}
          <div className="clay-card p-6 rounded-3xl border border-[var(--glass-border)] shadow-xl flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wider">
                Equipment Readiness
              </span>
              <div className="h-9 w-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
            </div>
            <div>
              <div className="text-3xl font-black text-[var(--foreground)] rf-font-display">
                {totalEq > 0 ? Math.round((readyEq / totalEq) * 100) : 100}%
              </div>
              <p className="text-xs text-[var(--foreground)] opacity-70 mt-1">
                {readyEq} of {totalEq} imaging assets online
              </p>
            </div>
          </div>
        </div>

        {/* Action Shortcuts Banner */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <button
            onClick={() => router.push('/staff')}
            className="p-4 rounded-2xl clay-card border border-[var(--glass-border)] hover:border-hospital-blue/40 transition-all text-left group"
          >
            <div className="text-xs font-bold text-[var(--foreground)] opacity-60 group-hover:text-hospital-blue uppercase">Staff Roster</div>
            <div className="text-sm font-extrabold text-[var(--foreground)] mt-1">Manage Staff</div>
          </button>
          <button
            onClick={() => router.push('/shifts')}
            className="p-4 rounded-2xl clay-card border border-[var(--glass-border)] hover:border-hospital-blue/40 transition-all text-left group"
          >
            <div className="text-xs font-bold text-[var(--foreground)] opacity-60 group-hover:text-hospital-blue uppercase">Shift Schedule</div>
            <div className="text-sm font-extrabold text-[var(--foreground)] mt-1">Planner Grid</div>
          </button>
          <button
            onClick={() => router.push('/leave')}
            className="p-4 rounded-2xl clay-card border border-[var(--glass-border)] hover:border-amber-500/40 transition-all text-left group"
          >
            <div className="text-xs font-bold text-[var(--foreground)] opacity-60 group-hover:text-amber-400 uppercase">Leave Requests</div>
            <div className="text-sm font-extrabold text-[var(--foreground)] mt-1">Approvals Panel</div>
          </button>
          <button
            onClick={() => router.push('/assignments')}
            className="p-4 rounded-2xl clay-card border border-[var(--glass-border)] hover:border-emerald-500/40 transition-all text-left group"
          >
            <div className="text-xs font-bold text-[var(--foreground)] opacity-60 group-hover:text-emerald-400 uppercase">Live Tracker</div>
            <div className="text-sm font-extrabold text-[var(--foreground)] mt-1">Assignments</div>
          </button>
          <button
            onClick={() => router.push('/reports')}
            className="p-4 rounded-2xl clay-card border border-[var(--glass-border)] hover:border-hospital-blue/40 transition-all text-left group"
          >
            <div className="text-xs font-bold text-[var(--foreground)] opacity-60 group-hover:text-hospital-blue uppercase">Reports</div>
            <div className="text-sm font-extrabold text-[var(--foreground)] mt-1">Compilations</div>
          </button>
          <button
            onClick={() => router.push('/equipment')}
            className="p-4 rounded-2xl clay-card border border-[var(--glass-border)] hover:border-hospital-blue/40 transition-all text-left group"
          >
            <div className="text-xs font-bold text-[var(--foreground)] opacity-60 group-hover:text-hospital-blue uppercase">Equipment</div>
            <div className="text-sm font-extrabold text-[var(--foreground)] mt-1">Scanners & Fleet</div>
          </button>
        </div>

        {/* Main Content Layout: Pending Leave Reviews & Live Staff Roster */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Pending Leave Approvals Section */}
          <div className="clay-card p-6 md:p-8 rounded-3xl border border-[var(--glass-border)] shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--glass-border)] pb-4">
              <div>
                <h2 className="text-lg font-extrabold text-[var(--foreground)]">
                  Pending Leave Reviews
                </h2>
                <p className="text-xs text-[var(--foreground)] opacity-60">
                  Staff time-off requests requiring departmental approval
                </p>
              </div>
              <button
                onClick={() => router.push('/leave')}
                className="text-xs font-bold text-hospital-blue hover:underline cursor-pointer"
              >
                View All &rarr;
              </button>
            </div>

            {pendingLeaves.length === 0 ? (
              <div className="text-center py-10 text-xs text-[var(--foreground)] opacity-60">
                No pending leave requests at present. All staff requests processed.
              </div>
            ) : (
              <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                {pendingLeaves.map((l) => (
                  <div
                    key={l.id}
                    className="p-4 rounded-2xl border border-[var(--glass-border)] bg-[var(--background)]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-[var(--foreground)]">
                          {l.staffName || 'Staff Member'}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                          {l.leaveType}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--foreground)] opacity-70 mt-1">
                        {l.startDate} &rarr; {l.endDate}
                      </p>
                      {l.reason && (
                        <p className="text-xs text-[var(--foreground)] opacity-60 italic mt-0.5">
                          "{l.reason}"
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => handleApproveLeave(l.id)}
                        disabled={actionLoadingId === l.id}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-500 text-white shadow-md shadow-emerald-500/20 hover:scale-105 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => handleRejectLeave(l.id)}
                        disabled={actionLoadingId === l.id}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-500/15 text-rose-400 border border-rose-500/30 hover:bg-rose-500/25 transition-all cursor-pointer disabled:opacity-50"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Active Departmental Staff Roster */}
          <div className="clay-card p-6 md:p-8 rounded-3xl border border-[var(--glass-border)] shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--glass-border)] pb-4">
              <div>
                <h2 className="text-lg font-extrabold text-[var(--foreground)]">
                  Departmental Staff Roster
                </h2>
                <p className="text-xs text-[var(--foreground)] opacity-60">
                  Active clinicians, duty status, and current assignments
                </p>
              </div>
              <button
                onClick={() => router.push('/staff')}
                className="text-xs font-bold text-hospital-blue hover:underline cursor-pointer"
              >
                Manage Registry &rarr;
              </button>
            </div>

            {staffList.length === 0 ? (
              <div className="text-center py-10 text-xs text-[var(--foreground)] opacity-60">
                Loading staff registry...
              </div>
            ) : (
              <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                {staffList.slice(0, 8).map((s) => (
                  <div
                    key={s.id}
                    className="p-3.5 rounded-2xl border border-[var(--glass-border)] bg-[var(--background)]/40 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-full bg-hospital-blue/15 text-hospital-blue font-black flex items-center justify-center text-xs">
                        {s.firstName?.[0] || 'S'}{s.lastName?.[0] || ''}
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[var(--foreground)]">
                          {s.firstName} {s.lastName}
                        </div>
                        <div className="text-xs text-[var(--foreground)] opacity-60">
                          {s.designation || 'Imaging Specialist'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                          s.availability === 'Available'
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : s.availability === 'Busy'
                            ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                            : 'bg-slate-500/15 text-slate-400 border border-slate-500/30'
                        }`}
                      >
                        {s.availability || 'Off Duty'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AuthenticatedLayout>
  );
}
