"use client";

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { customFetch } from '@/utils/offlineFetch';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import { notify, confirmDialog } from '@/utils/dialog';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

interface StaffProfile {
  id: string;
  firstName: string;
  lastName: string;
  availability: string;
  status: string;
}

interface Assignment {
  id: string;
  staffId: string;
  score: number;
  staff: {
    firstName: string;
    lastName: string;
  };
}

interface CArmRequest {
  id: string;
  theatreRequestId: string;
  theatreRoomId: string;
  scheduledIncisionTime: string;
  equipmentStatus: string; // Pending, Deployed, Maintenance
  qualificationLock: boolean;
  countdownAlertFired: boolean;
  scheduledDatetime?: string;
  status?: string;
}

interface TheatreRequest {
  id: string;
  patientId: string;
  accessionNumber?: string;
  location: string;
  scheduledTime: string;
  modality: string;
  status: string; // Scheduled, Assigned, Confirmed, In Progress, Completed, Cancelled
  durationMinutes: number;
  countdownAlertFired: boolean;
  assignment?: Assignment | null;
  cArmRequests?: CArmRequest[];
  procedureName: string;
  theatreRoom: string;
  scheduledDatetime: string;
  cArmRequired: boolean;
  notes?: string;
}

export default function OperatingTheatreScheduler() {
  const router = useRouter();
  const { user, initializeAuth, accessToken } = useAuthStore();

  const [cases, setCases] = useState<TheatreRequest[]>([]);
  const [alerts, setAlerts] = useState<string[]>([]);
  const [staffList, setStaffList] = useState<StaffProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form State for Booking
  const [patientId, setPatientId] = useState('');
  const [accessionNumber, setAccessionNumber] = useState('');
  const [procedureName, setProcedureName] = useState('');
  const [theatreRoom, setTheatreRoom] = useState('');
  const [scheduledDatetime, setScheduledDatetime] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [cArmRequired, setCArmRequired] = useState(false);
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Edit / Adjust case state
  const [editingCase, setEditingCase] = useState<TheatreRequest | null>(null);
  const [editProcedureName, setEditProcedureName] = useState('');
  const [editTheatreRoom, setEditTheatreRoom] = useState('');
  const [editScheduledDatetime, setEditScheduledDatetime] = useState('');
  const [editDurationMinutes, setEditDurationMinutes] = useState(60);
  const [editCArmRequired, setEditCArmRequired] = useState(false);
  const [editNotes, setEditNotes] = useState('');

  // Override modal state
  const [overrideModal, setOverrideModal] = useState<{
    isOpen: boolean;
    requestId: string;
    staffId: string;
    reason: string;
  }>({
    isOpen: false,
    requestId: '',
    staffId: '',
    reason: '',
  });

  // C-Arm request modal state
  const [cArmModal, setCArmModal] = useState<{
    isOpen: boolean;
    theatreRequestId: string;
    theatreRoomId: string;
    scheduledIncisionTime: string;
    qualificationLock: boolean;
  }>({
    isOpen: false,
    theatreRequestId: '',
    theatreRoomId: '',
    scheduledIncisionTime: '',
    qualificationLock: true,
  });

  // Force tick redraw
  const [, setTick] = useState(0);

  useEffect(() => {
    initializeAuth();
  }, [initializeAuth]);

  useEffect(() => {
    if (!user && !localStorage.getItem('access_token')) {
      router.push('/login');
    }
  }, [user, router]);

  const fetchData = useCallback(async () => {
    if (!accessToken) return;
    try {
      // Fetch bookings
      const casesRes = await fetch(`${API_URL}/theatre`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!casesRes.ok) throw new Error('Failed to fetch OR bookings');
      const casesData = await casesRes.json();
      setCases(casesData.data || casesData);

      // Fetch alert logs
      const alertsRes = await fetch(`${API_URL}/theatre/alerts`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!alertsRes.ok) throw new Error('Failed to fetch surgical countdown logs');
      const alertsData = await alertsRes.json();
      setAlerts(alertsData.data || alertsData);

      // Fetch staff profiles for override select list
      const staffRes = await fetch(`${API_URL}/staff`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!staffRes.ok) throw new Error('Failed to fetch staff directory');
      const staffData = await staffRes.json();
      const rawStaff = staffData.data || staffData;
      setStaffList(rawStaff.filter((s: StaffProfile) => s.status === 'Active' && s.availability !== 'Off Duty'));

      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error loading theatre dashboard');
    } finally {
      setIsLoading(false);
    }
  }, [accessToken]);

  // Poll for OR case updates and alert logs every 4 seconds
  useEffect(() => {
    if (accessToken) {
      fetchData();
      const interval = setInterval(fetchData, 4000);
      return () => clearInterval(interval);
    }
  }, [accessToken, fetchData]);

  // Real-time WebSocket sync
  useEffect(() => {
    window.addEventListener('theatre_request_updated', fetchData);
    window.addEventListener('assignment_updated', fetchData);
    return () => {
      window.removeEventListener('theatre_request_updated', fetchData);
      window.removeEventListener('assignment_updated', fetchData);
    };
  }, [fetchData]);

  // Force ticks for countdown rendering every second
  useEffect(() => {
    const interval = setInterval(() => {
      setTick((t) => t + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleBookCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientId || !procedureName || !theatreRoom || !scheduledDatetime) {
      notify('Patient ID, Procedure Name, Theatre Room, and Scheduled Datetime are mandatory fields.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await customFetch(`${API_URL}/theatre/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          patientId,
          accessionNumber: accessionNumber.trim() || undefined,
          procedureName,
          theatreRoom,
          scheduledDatetime: new Date(scheduledDatetime).toISOString(),
          durationMinutes,
          cArmRequired,
          notes: notes || undefined,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || 'Failed to book theatre case');
      }

      setPatientId('');
      setAccessionNumber('');
      setProcedureName('');
      setTheatreRoom('');
      setScheduledDatetime('');
      setDurationMinutes(60);
      setCArmRequired(false);
      setNotes('');
      fetchData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error booking case');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCase) return;
    try {
      const res = await customFetch(`${API_URL}/theatre/${editingCase.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          procedureName: editProcedureName,
          theatreRoom: editTheatreRoom,
          scheduledDatetime: new Date(editScheduledDatetime).toISOString(),
          durationMinutes: editDurationMinutes,
          cArmRequired: editCArmRequired,
          notes: editNotes || undefined,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || 'Failed to adjust surgery booking');
      }

      setEditingCase(null);
      fetchData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error adjusting booking');
    }
  };

  const handleCancelCase = async (id: string) => {
    if (!(await confirmDialog('Are you sure you want to cancel this surgical case? This will release the assigned staff and cancel linked C-Arm requests.'))) {
      return;
    }
    try {
      const res = await customFetch(`${API_URL}/theatre/${id}/cancel`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || 'Failed to cancel surgical case');
      }

      fetchData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error cancelling case');
    }
  };

  const handleAutoRoute = async (id: string) => {
    try {
      const res = await customFetch(`${API_URL}/router/assign/${id}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ type: 'theatre' }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || 'Failed to assign case');
      }
      fetchData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error auto routing');
    }
  };

  const handleOpenOverride = (requestId: string) => {
    setOverrideModal({
      isOpen: true,
      requestId,
      staffId: '',
      reason: '',
    });
  };

  const handleSubmitOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    const { requestId, staffId, reason } = overrideModal;
    if (!staffId || !reason || reason.trim() === '') {
      notify('Override requires choosing a technologist and entering an override explanation.');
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
          type: 'theatre',
          staffId,
          reason,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || 'Failed to override assignment');
      }

      setOverrideModal({ isOpen: false, requestId: '', staffId: '', reason: '' });
      fetchData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error executing override');
    }
  };

  const handleOpenCArmRequest = (req: TheatreRequest) => {
    setCArmModal({
      isOpen: true,
      theatreRequestId: req.id,
      theatreRoomId: req.theatreRoom || req.location || '',
      scheduledIncisionTime: new Date(req.scheduledDatetime || req.scheduledTime).toISOString().slice(0, 16),
      qualificationLock: true,
    });
  };

  const handleSubmitCArmRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const { theatreRequestId, theatreRoomId, scheduledIncisionTime, qualificationLock } = cArmModal;
    if (!theatreRoomId || !scheduledIncisionTime) {
      notify('Theatre Room ID and Scheduled Incision Time are mandatory fields.');
      return;
    }

    try {
      const res = await customFetch(`${API_URL}/theatre/${theatreRequestId}/c-arm`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          theatreRoomId,
          scheduledIncisionTime: new Date(scheduledIncisionTime).toISOString(),
          qualificationLock,
        }),
      });

      if (!res.ok) {
         const errData = await res.json().catch(() => ({}));
         throw new Error(errData.message || 'Failed to submit C-Arm request');
      }

      setCArmModal({ isOpen: false, theatreRequestId: '', theatreRoomId: '', scheduledIncisionTime: '', qualificationLock: true });
      fetchData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error submitting C-Arm request');
    }
  };

  const handleUpdateCArmStatus = async (cArmRequestId: string, status: string) => {
    try {
      const res = await customFetch(`${API_URL}/theatre/c-arm/${cArmRequestId}/status`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ status }),
      });

      if (!res.ok) {
         const errData = await res.json().catch(() => ({}));
         throw new Error(errData.message || 'Failed to update C-Arm machine status');
      }

      fetchData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error updating C-Arm status');
    }
  };

  // Convert minutes to a formatted MM:SS string
  const formatCountdown = (ms: number) => {
    if (ms <= 0) return '00:00';
    const totalSecs = Math.floor(ms / 1000);
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const now = new Date();

  // Partition cases
  const upcomingCases = cases.filter((req) => {
    const time = new Date(req.scheduledDatetime || req.scheduledTime);
    return time.getTime() > now.getTime() && ['Scheduled', 'Assigned', 'Confirmed', 'Pending', 'Sent', 'Accepted'].includes(req.status);
  });

  const activeCases = cases.filter((req) => ['In Progress', 'Processing'].includes(req.status));

  const delayedCases = cases.filter((req) => {
    const time = new Date(req.scheduledDatetime || req.scheduledTime);
    return time.getTime() <= now.getTime() && ['Scheduled', 'Assigned', 'Confirmed', 'Pending', 'Sent', 'Accepted'].includes(req.status);
  });

  const activeCArmRequests = cases
    .flatMap((req) => (req.cArmRequests || []).map((c) => ({ ...c, parentCase: req })))
    .filter((c) => c.status !== 'Completed' && c.status !== 'Cancelled');

  const renderCaseCard = (req: TheatreRequest) => {
    const incisionTime = new Date(req.scheduledDatetime || req.scheduledTime);
    const remainingMs = incisionTime.getTime() - now.getTime();
    const isUpcoming = remainingMs > 0;
    const isWithin30m = isUpcoming && remainingMs <= 30 * 60 * 1000;
    const isEscalated = req.status === 'Escalated';

    return (
      <div
        key={req.id}
        className={`p-4 rounded-xl border flex flex-col gap-3 transition-all duration-200 ${
          isEscalated
            ? 'bg-rose-950/20 border-rose-500/80 shadow-md shadow-rose-500/10'
            : isWithin30m
            ? 'bg-amber-950/10 border-amber-500/80 shadow-sm shadow-amber-500/5'
            : 'rf-bg-950 border-slate-850 hover:border-[var(--glass-border)]'
        }`}
      >
        <div className="flex justify-between items-start">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md ${
                req.status === 'Completed'
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                  : req.status === 'Cancelled'
                  ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                  : req.status === 'In Progress'
                  ? 'bg-sky-500/10 text-sky-400 border border-sky-500/20'
                  : 'bg-indigo-500/10 text-hospital-blue border border-indigo-500/20'
              }`}>
                {req.status}
              </span>
              {req.cArmRequired && (
                <span className="text-[9px] bg-amber-500/10 text-amber-400 border border-amber-500/20 px-1.5 py-0.5 rounded-md font-semibold">
                  ⚡ C-Arm Required
                </span>
              )}
              <span className="text-[9px] font-mono font-bold text-sky-400 px-1.5 py-0.5 rounded-md bg-sky-500/10 border border-sky-500/20">
                {req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`}
              </span>
            </div>
            <h4 className="text-sm font-bold text-[var(--foreground)] leading-snug">{req.procedureName}</h4>
            <p className="text-[10px] text-[var(--foreground)] opacity-70">
              Patient ID: <strong className="text-[var(--foreground)] opacity-90">{req.patientId}</strong> • Accession: <span className="font-mono text-sky-400">{req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`}</span>
            </p>
          </div>

          {isUpcoming && (
            <span className={`text-xs font-mono font-bold ${isWithin30m ? 'text-amber-400 animate-pulse font-black' : 'text-[var(--foreground)] opacity-70'}`}>
              {isWithin30m && '⚠️ '}{formatCountdown(remainingMs)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 text-[10px] text-[var(--foreground)] opacity-70 rf-bg-900 p-2.5 rounded-lg border border-[var(--glass-border)]">
          <div>
            <span className="block text-[8px] uppercase font-semibold text-[var(--foreground)] opacity-60">Location / Room</span>
            <span className="text-[var(--foreground)] font-bold">{req.theatreRoom || req.location}</span>
          </div>
          <div>
            <span className="block text-[8px] uppercase font-semibold text-[var(--foreground)] opacity-60">Scheduled Time</span>
            <span className="text-[var(--foreground)] font-bold font-mono">{incisionTime.toLocaleString()}</span>
          </div>
          <div>
            <span className="block text-[8px] uppercase font-semibold text-[var(--foreground)] opacity-60">Duration (Expected)</span>
            <span className="text-[var(--foreground)] font-bold">{req.durationMinutes} minutes</span>
          </div>
          <div>
            <span className="block text-[8px] uppercase font-semibold text-[var(--foreground)] opacity-60">Assigned Tech</span>
            <span className="text-[var(--foreground)] font-bold">
              {req.assignment?.staff ? (
                <span className="text-hospital-blue font-semibold">
                  {req.assignment.staff.firstName} {req.assignment.staff.lastName}
                </span>
              ) : (
                <span className="text-[var(--foreground)] opacity-60 italic">Unassigned</span>
              )}
            </span>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-850">
          {req.notes && (
            <span className="text-[9px] text-[var(--foreground)] opacity-70 italic max-w-[180px] truncate" title={req.notes}>
              📝 {req.notes}
            </span>
          )}
          {!req.notes && <span />}

          <div className="flex items-center gap-1.5">
            {/* Auto route button */}
            {!req.assignment && req.status !== 'Cancelled' && req.status !== 'Completed' && (
              <button
                onClick={() => handleAutoRoute(req.id)}
                className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[9px] px-2.5 py-1.5 rounded cursor-pointer"
              >
                Auto Route
              </button>
            )}
            {/* Override button */}
            {!req.assignment && req.status !== 'Cancelled' && req.status !== 'Completed' && (
              <button
                onClick={() => handleOpenOverride(req.id)}
                className="border border-[var(--glass-border)] hover:bg-hospital-blue/10 text-[var(--foreground)] opacity-80 font-bold text-[9px] px-2 py-1.5 rounded cursor-pointer"
              >
                Override
              </button>
            )}
            {/* Edit / Reschedule */}
            {req.status !== 'Completed' && req.status !== 'Cancelled' && (
              <button
                onClick={() => {
                  setEditingCase(req);
                  setEditProcedureName(req.procedureName);
                  setEditTheatreRoom(req.theatreRoom || req.location || '');
                  setEditScheduledDatetime(new Date(req.scheduledDatetime || req.scheduledTime).toISOString().slice(0, 16));
                  setEditDurationMinutes(req.durationMinutes);
                  setEditCArmRequired(req.cArmRequired);
                  setEditNotes(req.notes || '');
                }}
                className="text-[9px] border border-[var(--glass-border)] hover:bg-hospital-blue/10 text-[var(--foreground)] opacity-70 hover:text-white px-2.5 py-1.5 rounded font-bold cursor-pointer"
              >
                Adjust
              </button>
            )}
            {/* Request C-Arm if not already requested */}
            {!req.cArmRequired && req.status !== 'Completed' && req.status !== 'Cancelled' && (
              <button
                onClick={() => handleOpenCArmRequest(req)}
                className="text-[9px] bg-amber-600/10 hover:bg-amber-600 text-amber-400 hover:text-white border border-amber-500/25 px-2 py-1.5 rounded font-bold cursor-pointer"
              >
                + C-Arm
              </button>
            )}
            {/* Cancel case */}
            {req.status !== 'Completed' && req.status !== 'Cancelled' && (
              <button
                onClick={() => handleCancelCase(req.id)}
                className="text-[9px] border border-rose-950 hover:bg-rose-950 hover:text-rose-200 text-rose-400 px-2 py-1.5 rounded font-bold cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <AuthenticatedLayout>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-black tracking-tight text-[var(--foreground)] uppercase flex items-center gap-2">
          OR Suite Planning & Scheduler
        </h1>
        <div className="text-xs font-semibold uppercase tracking-wider text-hospital-blue bg-hospital-blue/15 border border-sky-400/20 px-3 py-1.5 rounded-full">
          C-Arm Logistics Matrix
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left Column: Booking & Alerts */}
        <div className="lg:col-span-1 space-y-6">
          
          {/* Booking Form */}
          <div className="rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6 relative overflow-hidden">
            <div className="absolute top-0 right-0 -z-10 h-32 w-32 rounded-full bg-indigo-500/5 blur-2xl" />
            <h2 className="text-lg font-bold text-[var(--foreground)] mb-4 flex items-center gap-2">
              <svg className="h-5 w-5 text-hospital-blue" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              Book OR Procedure
            </h2>

            <form onSubmit={handleBookCase} className="space-y-4">
              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">Patient ID</label>
                <input
                  type="text"
                  value={patientId}
                  onChange={(e) => setPatientId(e.target.value)}
                  placeholder="e.g. PT-30911"
                  className="w-full clay-input px-4 py-2.5 text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">
                  Accession # <span className="text-[10px] opacity-60 normal-case">(Auto-generated if empty)</span>
                </label>
                <input
                  type="text"
                  value={accessionNumber}
                  onChange={(e) => setAccessionNumber(e.target.value)}
                  placeholder="e.g. ACC-2026-7812"
                  className="w-full clay-input px-4 py-2.5 text-sm font-mono text-hospital-blue"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">Procedure Name</label>
                <input
                  type="text"
                  value={procedureName}
                  onChange={(e) => setProcedureName(e.target.value)}
                  placeholder="e.g. Laparoscopic Cholecystectomy"
                  className="w-full clay-input px-4 py-2.5 text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">Theatre Room</label>
                <input
                  type="text"
                  value={theatreRoom}
                  onChange={(e) => setTheatreRoom(e.target.value)}
                  placeholder="e.g. OR-Room-3"
                  className="w-full clay-input px-4 py-2.5 text-sm"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">Duration (min)</label>
                  <input
                    type="number"
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    min={15}
                    max={360}
                    className="w-full clay-input px-3 py-2.5 text-sm font-mono"
                    required
                  />
                </div>
                <div className="flex flex-col justify-end pb-3">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="cArmRequiredCheckbox"
                      checked={cArmRequired}
                      onChange={(e) => setCArmRequired(e.target.checked)}
                      className="h-4 w-4 rf-bg-950 border border-[var(--glass-border)] rounded focus:ring-indigo-500 text-indigo-600 cursor-pointer"
                    />
                    <label htmlFor="cArmRequiredCheckbox" className="text-xs text-[var(--foreground)] opacity-80 font-semibold cursor-pointer">
                      Requires C-Arm
                    </label>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-80 mb-1.5 uppercase font-semibold">Scheduled Date & Time</label>
                <input
                  type="datetime-local"
                  value={scheduledDatetime}
                  onChange={(e) => setScheduledDatetime(e.target.value)}
                  className="clay-input w-full px-4 py-2.5 text-sm font-mono"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-80 mb-1.5 uppercase font-semibold">Notes (Optional)</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Additional setup instructions or details..."
                  rows={2}
                  className="clay-input w-full px-4 py-2.5 text-sm font-sans"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-800 text-white font-semibold rounded-xl py-3 text-sm transition-all duration-200 shadow-lg shadow-indigo-600/20"
              >
                {isSubmitting ? 'Booking Procedure...' : 'Schedule Theatre Case'}
              </button>
            </form>
          </div>

          {/* Countdown warnings log board */}
          <div className="rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6">
            <h3 className="text-xs font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wider mb-3 flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
              Surgical Deployment Alert Logs
            </h3>
            {alerts.length === 0 ? (
              <p className="text-xs text-[var(--foreground)] opacity-60 italic py-4 text-center border border-[var(--glass-border)] rounded-xl">
                No active 30-minute countdown alerts triggered.
              </p>
            ) : (
              <div className="space-y-2 max-h-[200px] overflow-y-auto divide-y divide-slate-800/40">
                {alerts.map((alert, index) => (
                  <div key={index} className="py-2 text-[11px] text-amber-300 font-mono leading-normal">
                    ⚠️ {alert}
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>

        {/* Right 2 Columns: Scheduled Cases Board */}
        <div className="lg:col-span-2 space-y-6">
          
          {/* Edit form when active */}
          {editingCase && (
            <div className="p-5 rf-bg-900 border border-indigo-500/30 rounded-2xl space-y-4">
              <h3 className="text-sm font-bold text-hospital-blue">Reschedule / Adjust Booking details</h3>
              <form onSubmit={handleUpdateCase} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] text-[var(--foreground)] opacity-70 uppercase font-semibold mb-1">Adjust Procedure Name</label>
                    <input
                      type="text"
                      value={editProcedureName}
                      onChange={(e) => setEditProcedureName(e.target.value)}
                      className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg p-2 text-xs text-[var(--foreground)]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[var(--foreground)] opacity-70 uppercase font-semibold mb-1">Adjust Theatre Room</label>
                    <input
                      type="text"
                      value={editTheatreRoom}
                      onChange={(e) => setEditTheatreRoom(e.target.value)}
                      className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg p-2 text-xs text-[var(--foreground)]"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[10px] text-[var(--foreground)] opacity-70 uppercase font-semibold mb-1">Adjust Scheduled Time</label>
                    <input
                      type="datetime-local"
                      value={editScheduledDatetime}
                      onChange={(e) => setEditScheduledDatetime(e.target.value)}
                      className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg p-2 text-xs text-[var(--foreground)] font-mono"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[var(--foreground)] opacity-70 uppercase font-semibold mb-1">Adjust Duration (min)</label>
                    <input
                      type="number"
                      value={editDurationMinutes}
                      onChange={(e) => setEditDurationMinutes(Number(e.target.value))}
                      className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg p-2 text-xs text-[var(--foreground)] font-mono"
                      required
                    />
                  </div>
                  <div className="flex items-center gap-2 pl-2 pt-4">
                    <input
                      type="checkbox"
                      id="editCarmRequired"
                      checked={editCArmRequired}
                      onChange={(e) => setEditCArmRequired(e.target.checked)}
                      className="h-4 w-4 rf-bg-950 border border-[var(--glass-border)] rounded focus:ring-indigo-500 text-indigo-600 cursor-pointer"
                    />
                    <label htmlFor="editCarmRequired" className="text-xs text-[var(--foreground)] opacity-80 font-semibold cursor-pointer">
                      Requires C-Arm
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] text-[var(--foreground)] opacity-70 uppercase font-semibold mb-1">Adjust Notes</label>
                  <textarea
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg p-2 text-xs text-[var(--foreground)]"
                    rows={2}
                  />
                </div>

                <div className="flex gap-2 justify-end">
                  <button
                    type="submit"
                    className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs px-4 py-2.5 rounded-lg transition-colors"
                  >
                    Save Changes
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingCase(null)}
                    className="border border-[var(--glass-border)] hover:bg-slate-850 text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] text-xs px-4 py-2.5 rounded-lg transition-all"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          )}

          <div className="rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6">
            <h2 className="text-lg font-bold text-[var(--foreground)] mb-6 border-b border-[var(--glass-border)] pb-3">
              Active Surgical Coverage Planner
            </h2>

            {errorMsg && (
              <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-200 text-xs mb-4">
                {errorMsg}
              </div>
            )}

            {isLoading ? (
              <p className="text-sm text-[var(--foreground)] opacity-60 text-center py-10">Loading scheduler cases...</p>
            ) : cases.length === 0 ? (
              <div className="py-20 text-center text-[var(--foreground)] opacity-60 border border-dashed border-[var(--glass-border)] rounded-xl">
                No surgical cases requested on the calendar.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                
                {/* Grid 1: Active Procedures */}
                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-4 space-y-4 md:col-span-2">
                  <h3 className="text-sm font-bold text-emerald-400 flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                    Active Procedures ({activeCases.length})
                  </h3>
                  {activeCases.length === 0 ? (
                    <p className="text-xs text-[var(--foreground)] opacity-60 italic py-4 text-center">No active surgical cases.</p>
                  ) : (
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                      {activeCases.map((req) => renderCaseCard(req))}
                    </div>
                  )}
                </div>

                {/* Grid 2: Delayed Procedures */}
                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-4 space-y-4 md:col-span-2">
                  <h3 className="text-sm font-bold text-rose-400 flex items-center gap-2 animate-pulse">
                    <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping" />
                    Delayed Cases ({delayedCases.length})
                  </h3>
                  {delayedCases.length === 0 ? (
                    <p className="text-xs text-[var(--foreground)] opacity-60 italic py-4 text-center">No delayed surgical cases.</p>
                  ) : (
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                      {delayedCases.map((req) => renderCaseCard(req))}
                    </div>
                  )}
                </div>

                {/* Grid 3: Upcoming Procedures */}
                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-4 space-y-4 md:col-span-2">
                  <h3 className="text-sm font-bold text-hospital-blue flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-indigo-500" />
                    Upcoming Cases ({upcomingCases.length})
                  </h3>
                  {upcomingCases.length === 0 ? (
                    <p className="text-xs text-[var(--foreground)] opacity-60 italic py-4 text-center">No upcoming scheduled cases.</p>
                  ) : (
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                      {upcomingCases.map((req) => renderCaseCard(req))}
                    </div>
                  )}
                </div>

                {/* Grid 4: C-Arm Requirements */}
                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-4 space-y-4 md:col-span-2">
                  <h3 className="text-sm font-bold text-amber-400 flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    C-Arm Requirements ({activeCArmRequests.length})
                  </h3>
                  {activeCArmRequests.length === 0 ? (
                    <p className="text-xs text-[var(--foreground)] opacity-60 italic py-4 text-center">No active C-Arm machine requests.</p>
                  ) : (
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                      {activeCArmRequests.map((cArm) => {
                        const incisionTime = new Date(cArm.scheduledIncisionTime || cArm.scheduledDatetime || '');
                        const timeToIncisionMs = incisionTime.getTime() - now.getTime();
                        const isCUpcoming = timeToIncisionMs > 0;
                        const isCWithin30m = isCUpcoming && timeToIncisionMs <= 30 * 60 * 1000;

                        let barColor = 'bg-amber-600/40';
                        let statusText = 'Pending Delivery';
                        let barWidth = '30%';

                        if (cArm.equipmentStatus === 'Deployed') {
                          barColor = 'bg-emerald-500';
                          statusText = 'Asset Deployed (Secure)';
                          barWidth = '100%';
                        } else if (cArm.equipmentStatus === 'Maintenance') {
                          barColor = 'bg-rose-500';
                          statusText = 'Asset Offline (Maintenance)';
                          barWidth = '15%';
                        } else if (isCWithin30m) {
                          barColor = 'animate-pulse bg-amber-500';
                          statusText = `CRITICAL COUNTDOWN: ${formatCountdown(timeToIncisionMs)}`;
                          barWidth = '75%';
                        }

                        return (
                          <div key={cArm.id} className="rf-bg-950 border border-slate-850 rounded-xl p-4 flex flex-col justify-between gap-3">
                            <div className="space-y-1.5 flex-1">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div>
                                  <h4 className="text-xs font-bold text-[var(--foreground)] uppercase">Surgical C-Arm Setup</h4>
                                  <p className="text-[10px] text-[var(--foreground)] opacity-70">Parent Surgery: <strong className="text-[var(--foreground)] opacity-90">{cArm.parentCase?.procedureName}</strong></p>
                                </div>
                                <span className={`text-[9px] font-bold px-2 py-0.5 rounded-md ${
                                  cArm.equipmentStatus === 'Deployed'
                                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                    : cArm.equipmentStatus === 'Maintenance'
                                    ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                                    : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                                }`}>
                                  {cArm.equipmentStatus}
                                </span>
                              </div>

                              <div className="space-y-1">
                                <div className="flex justify-between items-center text-[10px]">
                                  <span className="text-[var(--foreground)] opacity-70">Incision Room: <strong className="text-[var(--foreground)]">{cArm.theatreRoomId}</strong></span>
                                  <span className={`font-mono font-bold ${isCWithin30m && cArm.equipmentStatus !== 'Deployed' ? 'text-amber-400 animate-pulse' : 'text-[var(--foreground)] opacity-80'}`}>
                                    {statusText}
                                  </span>
                                </div>
                                <div className="h-2 w-full rf-bg-900 rounded-full overflow-hidden border border-[var(--glass-border)]">
                                  <div className={`h-full rounded-full transition-all duration-500 ${barColor}`} style={{ width: barWidth }} />
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center justify-between border-t border-[var(--glass-border)] pt-2.5">
                              <span className="text-[9px] text-[var(--foreground)] opacity-70">
                                {cArm.qualificationLock ? '🔒 Certified Required' : '🔓 Open Modality'}
                              </span>
                              <div className="flex items-center gap-1.5">
                                {cArm.equipmentStatus !== 'Deployed' && (
                                  <button
                                    onClick={() => handleUpdateCArmStatus(cArm.id, 'Deployed')}
                                    className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold rounded-md transition-colors cursor-pointer"
                                  >
                                    Deploy
                                  </button>
                                )}
                                {cArm.equipmentStatus !== 'Maintenance' && (
                                  <button
                                    onClick={() => handleUpdateCArmStatus(cArm.id, 'Maintenance')}
                                    className="px-2.5 py-1.5 bg-slate-850 hover:bg-rose-950/40 hover:text-rose-200 border border-[var(--glass-border)] hover:border-rose-500/30 text-[var(--foreground)] opacity-80 text-[10px] font-medium rounded-md transition-colors cursor-pointer"
                                  >
                                    Offline
                                  </button>
                                )}
                                {(cArm.equipmentStatus === 'Deployed' || cArm.equipmentStatus === 'Maintenance') && (
                                  <button
                                    onClick={() => handleUpdateCArmStatus(cArm.id, 'Pending')}
                                    className="px-2.5 py-1.5 bg-slate-850 hover:bg-hospital-blue/10 border border-[var(--glass-border)] text-[var(--foreground)] opacity-80 text-[10px] font-medium rounded-md transition-colors cursor-pointer"
                                  >
                                    Reset
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

              </div>
            )}
          </div>
        </div>

      </div>

      {/* Override Dialog Modal */}
      {overrideModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center rf-bg-950 backdrop-blur-md px-4 animate-fade-in">
          <div className="w-full max-w-md clay-card p-6 shadow-2xl border border-[var(--glass-border)]">
            <h3 className="text-lg font-bold text-[var(--foreground)] mb-4">Manual Routing Override</h3>
            
            <form onSubmit={handleSubmitOverride} className="space-y-4">
              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-80 mb-1.5 uppercase font-semibold">Assign Candidate</label>
                <select
                  value={overrideModal.staffId}
                  onChange={(e) => setOverrideModal({ ...overrideModal, staffId: e.target.value })}
                  className="clay-input w-full px-4 py-2.5 text-sm"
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
                <label className="block text-xs text-[var(--foreground)] opacity-80 mb-1.5 uppercase font-semibold">Override Reason</label>
                <textarea
                  value={overrideModal.reason}
                  onChange={(e) => setOverrideModal({ ...overrideModal, reason: e.target.value })}
                  placeholder="Explain why the automated assignment is bypassed..."
                  rows={3}
                  className="clay-input w-full px-4 py-2.5 text-sm"
                />
              </div>

              <div className="flex gap-3 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setOverrideModal({ ...overrideModal, isOpen: false })}
                  className="clay-btn clay-btn-outline px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="clay-btn clay-btn-primary px-4 py-2 text-xs font-semibold"
                >
                  Submit Override
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* C-Arm Coverage Request Dialog Modal */}
      {cArmModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center rf-bg-950 backdrop-blur-md px-4 animate-fade-in">
          <div className="w-full max-w-md clay-card p-6 shadow-2xl border border-[var(--glass-border)]">
            <h3 className="text-lg font-bold text-[var(--foreground)] mb-4">Request C-Arm Machine Coverage</h3>
            
            <form onSubmit={handleSubmitCArmRequest} className="space-y-4">
              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-80 mb-1.5 uppercase font-semibold">Theatre Room ID</label>
                <input
                  type="text"
                  value={cArmModal.theatreRoomId}
                  onChange={(e) => setCArmModal({ ...cArmModal, theatreRoomId: e.target.value })}
                  placeholder="e.g. OR-ROOM-5"
                  className="clay-input w-full px-4 py-2.5 text-sm font-sans"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-80 mb-1.5 uppercase font-semibold">Scheduled Incision Time</label>
                <input
                  type="datetime-local"
                  value={cArmModal.scheduledIncisionTime}
                  onChange={(e) => setCArmModal({ ...cArmModal, scheduledIncisionTime: e.target.value })}
                  className="clay-input w-full px-4 py-2.5 text-sm font-mono"
                  required
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="qualificationLockCheckbox"
                  checked={cArmModal.qualificationLock}
                  onChange={(e) => setCArmModal({ ...cArmModal, qualificationLock: e.target.checked })}
                  className="h-4 w-4 rounded border-[var(--glass-border)] text-hospital-blue focus:ring-hospital-blue cursor-pointer"
                />
                <label htmlFor="qualificationLockCheckbox" className="text-xs text-[var(--foreground)] font-semibold cursor-pointer">
                  Enforce C-Arm Modality Qualification Lock
                </label>
              </div>

              <div className="flex gap-3 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setCArmModal({ ...cArmModal, isOpen: false, theatreRequestId: '' })}
                  className="clay-btn clay-btn-outline px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="clay-btn clay-btn-primary px-4 py-2 text-xs font-semibold"
                >
                  Submit Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AuthenticatedLayout>
  );
}
