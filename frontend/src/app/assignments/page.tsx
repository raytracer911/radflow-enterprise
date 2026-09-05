"use client";

import React, { useEffect, useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { customFetch } from '@/utils/offlineFetch';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import { notify } from '@/utils/dialog';

interface StaffProfile {
  id: string;
  firstName: string;
  lastName: string;
  availability: string;
  status: string;
}

interface TheatreRequest {
  id: string;
  accessionNumber?: string;
  scheduledTime: string;
  modality: string;
  status: string;
  durationMinutes: number;
}

interface EmergencyRequest {
  id: string;
  accessionNumber?: string;
  modality: string;
  status: string;
  durationMinutes: number;
}

interface Assignment {
  id: string;
  staffId: string;
  score: number;
  scoreBreakdown: string; // JSON string
  createdAt: string;
  status: string;
  staff: {
    firstName: string;
    lastName: string;
  };
  theatreRequests: TheatreRequest[];
  emergencyRequests: EmergencyRequest[];
}

interface CandidateScore {
  id: string;
  name: string;
  scores: {
    qualification: number;
    availability: number;
    workload: number;
    shiftCoherence: number;
    total: number;
  };
}

interface ScoreBreakdown {
  override?: boolean;
  reason?: string;
  candidates?: CandidateScore[];
  winnerId?: string;
  timestamp: string;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export default function LiveAssignmentsTrackerPage() {
  const { user, initializeAuth, accessToken } = useAuthStore();

  const [pendingTheatre, setPendingTheatre] = useState<TheatreRequest[]>([]);
  const [pendingEmergency, setPendingEmergency] = useState<EmergencyRequest[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [staffList, setStaffList] = useState<StaffProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Override modal state
  const [overrideModal, setOverrideModal] = useState<{
    isOpen: boolean;
    requestId: string;
    requestType: 'theatre' | 'emergency';
    staffId: string;
    reason: string;
  }>({
    isOpen: false,
    requestId: '',
    requestType: 'theatre',
    staffId: '',
    reason: '',
  });

  useEffect(() => {
    initializeAuth();
  }, [initializeAuth]);

  const fetchData = React.useCallback(async () => {
    if (!accessToken) return;
    setIsLoading(true);
    try {
      // Fetch pending
      const pendingRes = await fetch(`${API_URL}/router/pending`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!pendingRes.ok) throw new Error('Failed to fetch pending requests');
      const pendingRaw = await pendingRes.json();
      const pendingData = pendingRaw.data || pendingRaw;
      setPendingTheatre(pendingData.theatre || []);
      setPendingEmergency(pendingData.emergency || []);

      // Fetch assignments
      const assignmentsRes = await fetch(`${API_URL}/router/assignments`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!assignmentsRes.ok) throw new Error('Failed to fetch assignments');
      const assignmentsRaw = await assignmentsRes.json();
      const assignmentsData = assignmentsRaw.data || assignmentsRaw;
      setAssignments(Array.isArray(assignmentsData) ? assignmentsData : []);

      // Fetch staff for override list
      const staffRes = await fetch(`${API_URL}/staff`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!staffRes.ok) throw new Error('Failed to fetch staff directory');
      const staffRaw = await staffRes.json();
      const staffData = staffRaw.data || staffRaw;
      const rawStaffList = Array.isArray(staffData) ? staffData : [];
      setStaffList(rawStaffList.filter((s: StaffProfile) => s.status === 'Active' && s.availability !== 'Off Duty'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error loading routing dashboard';
      setErrorMsg(msg);
    } finally {
      setIsLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (accessToken) {
      fetchData();
    }
  }, [accessToken, fetchData]);

  // Real-time WebSocket sync
  useEffect(() => {
    window.addEventListener('assignment_updated', fetchData);
    window.addEventListener('emergency_request_updated', fetchData);
    window.addEventListener('theatre_request_updated', fetchData);
    return () => {
      window.removeEventListener('assignment_updated', fetchData);
      window.removeEventListener('emergency_request_updated', fetchData);
      window.removeEventListener('theatre_request_updated', fetchData);
    };
  }, [fetchData]);

  const handleAutoAssign = async (id: string, type: 'theatre' | 'emergency') => {
    try {
      const res = await customFetch(`${API_URL}/router/assign/${id}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ type }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Routing assignment failed');
      }
      fetchData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error running assignment engine';
      notify(msg);
    }
  };

  const handleOpenOverride = (requestId: string, requestType: 'theatre' | 'emergency') => {
    setOverrideModal({
      isOpen: true,
      requestId,
      requestType,
      staffId: '',
      reason: '',
    });
  };

  const handleSubmitOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    const { requestId, requestType, staffId, reason } = overrideModal;
    if (!staffId || !reason || reason.trim() === '') {
      notify('Override requires a chosen technologist and a text justification reason.');
      return;
    }

    try {
      const res = await customFetch(`${API_URL}/router/override/${requestId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          type: requestType,
          staffId,
          reason,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Override routing failed');
      }

      setOverrideModal({ isOpen: false, requestId: '', requestType: 'theatre', staffId: '', reason: '' });
      fetchData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error executing override';
      notify(msg);
    }
  };

  return (
    <AuthenticatedLayout>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-black tracking-tight text-[var(--foreground)] uppercase">Live Dispatches</h1>
        <button
          onClick={fetchData}
          className="inline-flex items-center gap-2 border border-[var(--glass-border)] hover:border-[var(--glass-border)] rf-bg-900 px-3.5 py-1.5 rounded-lg text-xs font-semibold hover:text-[var(--foreground)] transition-all duration-200"
        >
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 7.89H18" />
          </svg>
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Column: Pending Requests */}
        <div className="lg:col-span-1 space-y-6">
          <div className="rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6">
            <div className="flex justify-between items-center mb-6 border-b border-[var(--glass-border)] pb-3">
              <h2 className="text-lg font-bold text-[var(--foreground)] flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping" />
                Requests Queue
              </h2>
              <span className="text-xs font-semibold px-2 py-0.5 bg-rose-500/10 text-rose-400 border border-rose-500/20 rounded-md">
                {pendingEmergency.length + pendingTheatre.length} Pending
              </span>
            </div>

            {errorMsg && (
              <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-200 text-xs mb-4">
                {errorMsg}
              </div>
            )}

            {/* Emergency Requests Section */}
            <div className="space-y-4 mb-6">
              <h3 className="text-xs font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wider mb-2">Emergency (ER) Queue</h3>
              {pendingEmergency.length === 0 ? (
                <p className="text-xs text-[var(--foreground)] opacity-60 italic py-2">No pending emergency procedures</p>
              ) : (
                pendingEmergency.map((r) => (
                  <div key={r.id} className="p-4 bg-rose-950/10 border border-rose-900/30 rounded-xl flex flex-col gap-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <span className="text-xs font-bold bg-rose-500/20 text-rose-300 px-2 py-0.5 rounded">ER</span>
                        <span className="ml-2 text-xs font-semibold text-[var(--foreground)]">Modality: {r.modality}</span>
                      </div>
                      <span className="text-xs font-mono text-[var(--foreground)] opacity-60">Dur: {r.durationMinutes}m</span>
                    </div>

                    {user?.roles.some(role => ['Administrator', 'Supervisor', 'Department Administrator', 'Department Admin'].includes(role) || role.toLowerCase().includes('admin') || role.toLowerCase().includes('supervisor')) && (
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleAutoAssign(r.id, 'emergency')}
                          className="flex-1 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs py-2 rounded-lg transition-all duration-200"
                        >
                          Auto Route
                        </button>
                        <button
                          onClick={() => handleOpenOverride(r.id, 'emergency')}
                          className="border border-[var(--glass-border)] hover:border-slate-600 text-[var(--foreground)] opacity-80 font-semibold text-xs px-3 py-2 rounded-lg transition-all duration-200"
                        >
                          Override
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Theatre Requests Section */}
            <div className="space-y-4">
              <h3 className="text-xs font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wider mb-2">Theatre (OR) Queue</h3>
              {pendingTheatre.length === 0 ? (
                <p className="text-xs text-[var(--foreground)] opacity-60 italic py-2">No pending theatre procedures</p>
              ) : (
                pendingTheatre.map((r) => (
                  <div key={r.id} className="p-4 rf-bg-900 border border-[var(--glass-border)] rounded-xl flex flex-col gap-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <span className="text-xs font-bold bg-indigo-500/20 text-hospital-blue px-2 py-0.5 rounded">OR</span>
                        <span className="ml-2 text-xs font-semibold text-[var(--foreground)]">Modality: {r.modality}</span>
                      </div>
                      <span className="text-xs font-mono text-[var(--foreground)] opacity-60">Dur: {r.durationMinutes}m</span>
                    </div>
                    <p className="text-[10px] text-[var(--foreground)] opacity-70 font-mono">
                      Scheduled: {new Date(r.scheduledTime).toLocaleString()}
                    </p>

                    {user?.roles.some(role => ['Administrator', 'Supervisor', 'Department Administrator', 'Department Admin'].includes(role) || role.toLowerCase().includes('admin') || role.toLowerCase().includes('supervisor')) && (
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleAutoAssign(r.id, 'theatre')}
                          className="flex-1 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs py-2 rounded-lg transition-all duration-200"
                        >
                          Auto Route
                        </button>
                        <button
                          onClick={() => handleOpenOverride(r.id, 'theatre')}
                          className="border border-[var(--glass-border)] hover:border-slate-600 text-[var(--foreground)] opacity-80 font-semibold text-xs px-3 py-2 rounded-lg transition-all duration-200"
                        >
                          Override
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

          </div>
        </div>

        {/* Right 2 Columns: Live Assignment Log & Breakdown */}
        <div className="lg:col-span-2 space-y-6">
          <div className="rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6">
            <h2 className="text-lg font-bold text-[var(--foreground)] mb-6 border-b border-[var(--glass-border)] pb-3 flex items-center gap-2">
              <svg className="h-5 w-5 text-hospital-blue" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
              </svg>
              Live Routing Ledger
            </h2>

            {isLoading ? (
              <p className="text-sm text-[var(--foreground)] opacity-60 text-center py-10">Loading assignments...</p>
            ) : assignments.length === 0 ? (
              <div className="py-20 text-center text-[var(--foreground)] opacity-60 border border-dashed border-[var(--glass-border)] rounded-xl">
                No procedures routed yet.
              </div>
            ) : (
              <div className="space-y-6">
                {assignments.map((assignment) => {
                  let breakdownObj: ScoreBreakdown | null = null;
                  try {
                    breakdownObj = JSON.parse(assignment.scoreBreakdown) as ScoreBreakdown;
                  } catch {
                    // Ignore
                  }

                  const activeRequest =
                    assignment.theatreRequests?.[0] || assignment.emergencyRequests?.[0];
                  const isEmergency = !!assignment.emergencyRequests?.[0];
                  const isEscalated = assignment.status === 'Escalated' || activeRequest?.status === 'Escalated';

                  return (
                    <div
                      key={assignment.id}
                      className={`p-5 rounded-xl border space-y-4 transition-all duration-200 ${
                        isEscalated
                          ? 'bg-rose-950/30 border-rose-500 shadow-lg shadow-rose-500/20 animate-pulse'
                          : 'rf-bg-900 border-[var(--glass-border)] hover:border-indigo-500/20'
                      }`}
                    >
                      {/* Top Row: Request and Staff */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--glass-border)] pb-3">
                        <div className="flex items-center gap-3">
                          <span className={`text-xs font-bold px-2 py-0.5 rounded ${
                            isEmergency ? 'bg-rose-500/20 text-rose-300' : 'bg-indigo-500/20 text-hospital-blue'
                          }`}>
                            {isEmergency ? 'Emergency' : 'Theatre'}
                          </span>
                          <span className="text-xs font-mono font-bold text-sky-400 px-2 py-0.5 rounded bg-sky-500/10 border border-sky-500/20">
                            {activeRequest?.accessionNumber || `ACC-${assignment.id.slice(0, 8).toUpperCase()}`}
                          </span>
                          {isEscalated && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black bg-rose-600 text-white uppercase tracking-wider animate-bounce shadow-md shadow-rose-600/30">
                              Escalation Indicator
                            </span>
                          )}
                          <span className="text-sm font-semibold text-[var(--foreground)]">
                            Modality: {activeRequest?.modality} ({activeRequest?.durationMinutes}m)
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-[var(--foreground)] opacity-70">Assigned To:</span>
                          <span className="text-sm font-bold text-hospital-blue">
                            {assignment.staff.firstName} {assignment.staff.lastName}
                          </span>
                        </div>
                      </div>

                      {/* Middle Row: Score parameters */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                          <p className="text-[10px] text-[var(--foreground)] opacity-60 font-mono">
                            Assignment ID: {assignment.id}
                          </p>
                          <p className="text-[10px] text-[var(--foreground)] opacity-60 font-mono mt-0.5">
                            Timestamp: {new Date(assignment.createdAt).toLocaleString()}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-[var(--foreground)] opacity-70">Fairness Match:</span>
                          <div className={`h-10 w-10 rounded-full flex items-center justify-center font-bold text-xs border ${
                            assignment.score >= 80
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                              : assignment.score >= 50
                              ? 'bg-indigo-500/10 text-hospital-blue border-indigo-500/20'
                              : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                          }`}>
                            {assignment.score.toFixed(0)}
                          </div>
                        </div>
                      </div>

                      {/* Score Breakdown lists */}
                      {breakdownObj && (
                        <div className="bg-[var(--glass-bg)] border border-[var(--glass-border)] p-4 rounded-xl space-y-3">
                          {breakdownObj.override ? (
                            <div>
                              <p className="text-xs text-amber-500 font-semibold">Supervisor Manual Override</p>
                              <p className="text-xs text-[var(--foreground)] opacity-70 mt-1 italic">
                                &quot;{breakdownObj.reason}&quot;
                              </p>
                            </div>
                          ) : (
                            <div>
                              <h4 className="text-xs font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wider mb-2">Candidates Score Logs</h4>
                              <div className="divide-y divide-[var(--glass-border)]">
                                {breakdownObj.candidates?.map((cand) => (
                                  <div key={cand.id} className="py-2 flex items-center justify-between gap-4 text-xs">
                                    <span className={`font-medium ${cand.id === breakdownObj.winnerId ? 'text-hospital-blue font-bold' : 'text-[var(--foreground)] opacity-80'}`}>
                                      {cand.name} {cand.id === breakdownObj.winnerId && ''}
                                    </span>
                                    <div className="flex gap-4 font-mono text-[10px] text-[var(--foreground)] opacity-60">
                                      <span>Qual: {cand.scores.qualification}</span>
                                      <span>Avail: {cand.scores.availability}</span>
                                      <span>Wkld: {cand.scores.workload.toFixed(0)}</span>
                                      <span>Shift: {cand.scores.shiftCoherence.toFixed(0)}</span>
                                      <span className="font-bold text-[var(--foreground)]">Total: {cand.scores.total.toFixed(0)}</span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Override Dialog Modal */}
      {overrideModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--background)]/80 backdrop-blur-sm px-4">
          <div className="w-full max-w-md clay-card p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-[var(--foreground)] mb-4">Manual Routing Override</h3>
            
            <form onSubmit={handleSubmitOverride} className="space-y-4">
              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">Assign Candidate</label>
                <select
                  value={overrideModal.staffId}
                  onChange={(e) => setOverrideModal({ ...overrideModal, staffId: e.target.value })}
                  className="w-full clay-input px-4 py-2.5 text-sm cursor-pointer"
                >
                  <option value="">-- Choose Technologist --</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName} ({s.availability})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">Override Reason</label>
                <textarea
                  value={overrideModal.reason}
                  onChange={(e) => setOverrideModal({ ...overrideModal, reason: e.target.value })}
                  placeholder="Explain why the automated assignment is bypassed..."
                  rows={3}
                  className="w-full clay-input px-4 py-2.5 text-sm"
                />
              </div>

              <div className="flex gap-3 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setOverrideModal({ ...overrideModal, isOpen: false })}
                  className="border border-[var(--glass-border)] hover:bg-hospital-blue/10 text-[var(--foreground)] opacity-70 hover:text-white px-4 py-2 rounded-lg text-xs font-semibold transition-all duration-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold px-4 py-2 rounded-lg text-xs transition-all duration-200"
                >
                  Submit Override
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AuthenticatedLayout>
  );
}
