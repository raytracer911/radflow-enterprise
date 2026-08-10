"use client";

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { customFetch } from '@/utils/offlineFetch';
import { getQueuedCount, syncOfflineQueue } from '@/services/offlineQueue';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import { notify } from '@/utils/dialog';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

interface StaffProfile {
  id: string;
  firstName: string;
  lastName: string;
  availability: string;
  status: string;
  userId: string | null;
}

interface EmergencyRequest {
  id: string;
  patientId: string;
  accessionNumber?: string;
  location: string;
  modality: string;
  triagePriority: number;
  status: string;
  isAcknowledged: boolean;
  createdAt: string;
  assignment?: {
    id: string;
    staffId: string;
  } | null;
}

interface TheatreRequest {
  id: string;
  patientId: string;
  accessionNumber?: string;
  location: string;
  scheduledTime: string;
  modality: string;
  status: string;
  durationMinutes: number;
  assignment?: {
    id: string;
    staffId: string;
  } | null;
}

interface LeaveItem {
  id: string;
  startDate: string;
  endDate: string;
  leaveType?: { name: string } | null;
  status: string;
  reason?: string;
}

export default function RadiographerDashboard() {
  const router = useRouter();
  const { user, initializeAuth, accessToken } = useAuthStore();

  const [staffList, setStaffList] = useState<StaffProfile[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [myEmergencies, setMyEmergencies] = useState<EmergencyRequest[]>([]);
  const [myTheatres, setMyTheatres] = useState<TheatreRequest[]>([]);
  const [myLeaves, setMyLeaves] = useState<LeaveItem[]>([]);
  const [completedCount, setCompletedCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Offline Sync indicator
  const [queuedCount, setQueuedCount] = useState(0);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  useEffect(() => {
    initializeAuth();
  }, [initializeAuth]);

  useEffect(() => {
    if (!user && !localStorage.getItem('access_token')) {
      router.push('/login');
    }
  }, [user, router]);

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    try {
      // 1. Fetch staff profiles
      const staffRes = await fetch(`${API_BASE_URL}/staff`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!staffRes.ok) throw new Error('Failed to load technologist profiles');
      const staffRaw = await staffRes.json();
      const staffData: StaffProfile[] = Array.isArray(staffRaw.data) ? staffRaw.data : (Array.isArray(staffRaw) ? staffRaw : []);
      setStaffList(staffData);

      // Auto-select logged-in user's profile if it matches, otherwise select first active
      let activeStaffId = selectedStaffId;
      if (!activeStaffId && staffData.length > 0) {
        const matching = staffData.find((s) => s.userId === user?.id);
        if (matching) {
          activeStaffId = matching.id;
          setSelectedStaffId(matching.id);
        } else {
          activeStaffId = staffData[0].id;
          setSelectedStaffId(staffData[0].id);
        }
      }

      // 2. Fetch emergency requests
      const emRes = await fetch(`${API_BASE_URL}/emergency`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!emRes.ok) throw new Error('Failed to load emergency tasks');
      const emRaw = await emRes.json();
      const emData: EmergencyRequest[] = Array.isArray(emRaw.data) ? emRaw.data : (Array.isArray(emRaw) ? emRaw : []);

      // 3. Fetch theatre requests
      const thRes = await fetch(`${API_BASE_URL}/theatre`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!thRes.ok) throw new Error('Failed to load theatre tasks');
      const thRaw = await thRes.json();
      const thData: TheatreRequest[] = Array.isArray(thRaw.data) ? thRaw.data : (Array.isArray(thRaw) ? thRaw : []);

      // 4. Fetch personal leave requests for active staff profile
      if (activeStaffId) {
        const leaveRes = await fetch(`${API_BASE_URL}/leave?staffId=${activeStaffId}&limit=10`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        }).catch(() => null);
        if (leaveRes && leaveRes.ok) {
          const leaveRaw = await leaveRes.json();
          const leaveData = Array.isArray(leaveRaw.data) ? leaveRaw.data : (Array.isArray(leaveRaw) ? leaveRaw : []);
          setMyLeaves(leaveData);
        }
      }

      // Filter tasks assigned to currently selected staff ID
      if (activeStaffId) {
        const activeEm = emData.filter(
          (req: EmergencyRequest) => req.assignment?.staffId === activeStaffId && req.status !== 'Completed'
        );
        const activeTh = thData.filter(
          (req: TheatreRequest) => req.assignment?.staffId === activeStaffId && req.status !== 'Completed'
        );

        const compEmCount = emData.filter(
          (req: EmergencyRequest) => req.assignment?.staffId === activeStaffId && req.status === 'Completed'
        ).length;
        const compThCount = thData.filter(
          (req: TheatreRequest) => req.assignment?.staffId === activeStaffId && req.status === 'Completed'
        ).length;

        setMyEmergencies(activeEm);
        setMyTheatres(activeTh);
        setCompletedCount(compEmCount + compThCount);
      }

      // Update offline queued count
      const count = await getQueuedCount();
      setQueuedCount(count);

      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error fetching tasks');
    } finally {
      setIsLoading(false);
    }
  }, [accessToken, selectedStaffId, user?.id]);

  useEffect(() => {
    if (accessToken) {
      loadData();
    }
  }, [accessToken, selectedStaffId, loadData]);

  // Periodic polling for tasks every 4 seconds
  useEffect(() => {
    if (accessToken) {
      const interval = setInterval(loadData, 4000);
      return () => clearInterval(interval);
    }
  }, [accessToken, loadData]);

  const handleUpdateStatus = async (status: string) => {
    if (!selectedStaffId) return;
    try {
      const res = await customFetch(`${API_BASE_URL}/staff/${selectedStaffId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ availability: status }),
      });

      if (!res.ok) throw new Error('Failed to update status');
      
      // Update local state count if offline stashing happens
      const count = await getQueuedCount();
      setQueuedCount(count);
      loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error changing status');
    }
  };

  const handleAcknowledge = async (id: string) => {
    try {
      const res = await customFetch(`${API_BASE_URL}/emergency/acknowledge/${id}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Failed to acknowledge request');
      const count = await getQueuedCount();
      setQueuedCount(count);
      loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error acknowledging');
    }
  };

  const handleComplete = async (id: string) => {
    try {
      const res = await customFetch(`${API_BASE_URL}/emergency/complete/${id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Failed to complete procedure');
      const count = await getQueuedCount();
      setQueuedCount(count);
      loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error completing procedure');
    }
  };

  const triggerManualSync = async () => {
    if (!accessToken) return;
    setSyncMessage('Initiating cache synchronization...');
    const res = await syncOfflineQueue(accessToken, (msg) => setSyncMessage(msg));
    const count = await getQueuedCount();
    setQueuedCount(count);
    
    if (res.successCount > 0) {
      setSyncMessage(`Sync successful! ${res.successCount} actions pushed.`);
    } else if (res.failedCount > 0) {
      setSyncMessage(`Sync warning: ${res.failedCount} actions discarded due to server conflicts.`);
    } else {
      setSyncMessage('Sync complete. Queue empty.');
    }
    setTimeout(() => setSyncMessage(null), 3000);
    loadData();
  };

  const activeProfile = staffList.find((s) => s.id === selectedStaffId);

  return (
    <AuthenticatedLayout>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-black tracking-tight text-[var(--foreground)] uppercase">Radiographer Operations Console</h1>
        <div className="flex items-center gap-3">
          <span className="text-xs text-[var(--foreground)] opacity-60 font-semibold uppercase">Active Profile:</span>
          <select
            value={selectedStaffId}
            onChange={(e) => setSelectedStaffId(e.target.value)}
            className="clay-input text-xs px-2.5 py-1.5 text-[var(--foreground)] font-medium"
          >
            {staffList.map((s) => (
              <option key={s.id} value={s.id}>
                {s.firstName} {s.lastName}
              </option>
            ))}
          </select>
        </div>
      </div>
        
        {/* Offline Queue sync notification */}
        {queuedCount > 0 && (
          <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-amber-600 flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-amber-500 animate-ping" />
                Offline Caching Active
              </p>
              <p className="text-xs text-[var(--foreground)] opacity-70 mt-1">
                You have {queuedCount} pending operational logs stored in local IndexedDB. They will sync automatically when online.
              </p>
              {syncMessage && <p className="text-[10px] font-mono text-[var(--foreground)] opacity-70 mt-1">{syncMessage}</p>}
            </div>
            {navigator.onLine && (
              <button
                onClick={triggerManualSync}
                className="bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold px-4 py-2 rounded-lg transition-all"
              >
                Force Sync Queue
              </button>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-500 text-sm font-medium">
            {errorMsg}
          </div>
        )}

        {isLoading ? (
          <div className="text-center py-20 text-[var(--foreground)] opacity-60">Loading personal queue...</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

            {/* Left Column: Profile Card & Availability Control */}
            <div className="lg:col-span-1 space-y-6">
              <div className="clay-card p-6">
                <h3 className="text-xs font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wider mb-4">Profile Availability</h3>

                {activeProfile ? (
                  <div className="space-y-4">
                    <div>
                      <h4 className="text-lg font-bold text-[var(--foreground)]">{activeProfile.firstName} {activeProfile.lastName}</h4>
                      <p className="text-xs text-[var(--foreground)] opacity-70 mt-0.5">Status: {activeProfile.status}</p>
                    </div>

                    <div className="pt-2 border-t border-[var(--glass-border)] space-y-3">
                      <p className="text-xs text-[var(--foreground)] opacity-70">Current availability: <strong className="text-hospital-blue opacity-100">{activeProfile.availability}</strong></p>

                      <div className="grid grid-cols-3 gap-2">
                        <button
                          onClick={() => handleUpdateStatus('Available')}
                          className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-all ${
                            activeProfile.availability === 'Available'
                              ? 'bg-emerald-600 text-white border-emerald-500'
                              : 'bg-transparent text-[var(--foreground)] opacity-70 border-[var(--glass-border)] hover:bg-hospital-blue/10 hover:opacity-100'
                          }`}
                        >
                          Available
                        </button>
                        <button
                          onClick={() => handleUpdateStatus('Break')}
                          className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-all ${
                            activeProfile.availability === 'Break'
                              ? 'bg-amber-600 text-white border-amber-500'
                              : 'bg-transparent text-[var(--foreground)] opacity-70 border-[var(--glass-border)] hover:bg-hospital-blue/10 hover:opacity-100'
                          }`}
                        >
                          Break
                        </button>
                        <button
                          onClick={() => handleUpdateStatus('Off Duty')}
                          className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-all ${
                            activeProfile.availability === 'Off Duty'
                              ? 'bg-slate-600 text-white border-slate-500'
                              : 'bg-transparent text-[var(--foreground)] opacity-70 border-[var(--glass-border)] hover:bg-hospital-blue/10 hover:opacity-100'
                          }`}
                        >
                          Off Duty
                        </button>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-[var(--glass-border)] flex justify-between items-center text-xs">
                      <span className="text-[var(--foreground)] opacity-70">Procedures Completed:</span>
                      <span className="font-bold text-hospital-blue text-sm">{completedCount}</span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--foreground)] opacity-50 italic">No matching technologist profile found.</p>
                )}
              </div>

              {/* My Leave & Time-Off Status Card */}
              <div className="clay-card p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[var(--glass-border)] pb-3">
                  <h3 className="text-xs font-bold text-[var(--foreground)] opacity-80 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🏖️</span>
                    <span>My Leave & Time-Off</span>
                  </h3>
                  <button
                    onClick={() => router.push('/leave')}
                    className="text-[11px] font-bold text-hospital-blue hover:underline cursor-pointer flex items-center gap-1"
                  >
                    <span>Request Leave</span>
                    <span>→</span>
                  </button>
                </div>

                {myLeaves.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[var(--foreground)] opacity-50 italic">
                    No active or pending leave requests.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {myLeaves.slice(0, 4).map((l) => (
                      <div key={l.id} className="p-2.5 rounded-xl bg-[var(--background)]/60 border border-[var(--glass-border)] flex items-center justify-between text-xs">
                        <div>
                          <div className="font-semibold text-[var(--foreground)] font-mono text-[11px]">
                            {new Date(l.startDate).toLocaleDateString([], { month: 'short', day: 'numeric' })} - {new Date(l.endDate).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                          </div>
                          <div className="text-[10px] text-[var(--foreground)] opacity-60">
                            {l.leaveType?.name || 'Annual Leave'}
                          </div>
                        </div>

                        <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                          l.status === 'Approved'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : l.status === 'Rejected'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                            : l.status === 'Pending Review'
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                            : 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                        }`}>
                          {l.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right 2 Columns: Assigned Task Queue */}
            <div className="lg:col-span-2 space-y-6">
              <div className="clay-card p-6">
                <h2 className="text-lg font-bold text-[var(--foreground)] mb-6 border-b border-[var(--glass-border)] pb-3 flex items-center justify-between">
                  <span>Your Operational Task Queue</span>
                  <span className="text-xs bg-hospital-blue/10 text-hospital-blue border border-hospital-blue/20 px-2.5 py-0.5 rounded-md font-semibold">
                    {myEmergencies.length + myTheatres.length} Active Procedures
                  </span>
                </h2>

                {myEmergencies.length === 0 && myTheatres.length === 0 ? (
                  <div className="py-20 text-center text-[var(--foreground)] opacity-60 border border-dashed border-[var(--glass-border)] rounded-xl">
                    You have no active procedures assigned. Keep availability status at &quot;Available&quot; to receive routes.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Emergencies */}
                    {myEmergencies.map((req) => (
                      <div key={req.id} className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] font-black uppercase bg-rose-600 text-white px-2 py-0.5 rounded-md">
                              Emergency
                            </span>
                            <span className="text-xs font-semibold text-[var(--foreground)] opacity-70">Patient ID: {req.patientId}</span>
                            <span className="text-xs font-mono font-bold text-sky-400 px-2 py-0.5 rounded bg-sky-500/10 border border-sky-500/20">
                              {req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`}
                            </span>
                          </div>
                          <p className="text-sm font-bold text-[var(--foreground)]">
                            Modality: {req.modality} @ {req.location}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {!req.isAcknowledged ? (
                            <button
                              onClick={() => handleAcknowledge(req.id)}
                              className="bg-hospital-blue hover:bg-sky-500 text-white text-xs font-bold px-4 py-2.5 rounded-lg shadow cursor-pointer"
                            >
                              Acknowledge
                            </button>
                          ) : (
                            <button
                              onClick={() => handleComplete(req.id)}
                              className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-4 py-2.5 rounded-lg shadow cursor-pointer"
                            >
                              Complete Scan
                            </button>
                          )}
                        </div>
                      </div>
                    ))}

                    {/* Theatres */}
                    {myTheatres.map((req) => (
                      <div key={req.id} className="p-4 bg-hospital-blue/5 border border-[var(--glass-border)] rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] font-black uppercase bg-hospital-blue text-white px-2 py-0.5 rounded-md">
                              Theatre Request
                            </span>
                            <span className="text-xs font-semibold text-[var(--foreground)] opacity-70">Patient ID: {req.patientId}</span>
                            <span className="text-xs font-mono font-bold text-sky-400 px-2 py-0.5 rounded bg-sky-500/10 border border-sky-500/20">
                              {req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`}
                            </span>
                          </div>
                          <p className="text-sm font-bold text-[var(--foreground)]">
                            Modality: {req.modality} @ {req.location}
                          </p>
                          <p className="text-[10px] text-[var(--foreground)] opacity-50 font-mono">
                            Scheduled: {new Date(req.scheduledTime).toLocaleString()}
                          </p>
                        </div>
                        <div className="text-xs text-hospital-blue font-bold bg-hospital-blue/10 border border-hospital-blue/20 px-3 py-1.5 rounded-lg">
                          Coverage Scheduled
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

          </div>
        )}
    </AuthenticatedLayout>
  );
}
