"use client";

import React, { useState, useEffect } from 'react';
import { useAuthStore } from '@/store/authStore';
import { getApiBaseUrl, getAuthToken } from '@/utils/apiUrl';
import { notify, confirmDialog } from '@/utils/dialog';

interface StaffProfile {
  id: string;
  firstName: string;
  lastName: string;
}

interface Assignment {
  id: string;
  assignedStaffId: string | null;
  score: number;
  staff: StaffProfile | null;
}

interface EmergencyRequest {
  id: string;
  patientId: string;
  patientIdentifier: string;
  patientName?: string;
  accessionNumber?: string;
  location: string;
  requestType: string;
  priority: 'Critical' | 'High' | 'Normal';
  urgencyLevel?: string;
  modality: string;
  requestedModality: string;
  triagePriority: number; // 1: Critical, 2: High, 3: Normal
  status: string; // Created, Assigned, Accepted, In Progress, Completed, Closed, Cancelled, Escalated
  durationMinutes: number;
  isAcknowledged: boolean;
  acknowledgedAt: string | null;
  isEscalated: boolean;
  escalatedAt: string | null;
  createdAt: string;
  notes: string | null;
  assignment?: Assignment | null;
}

export function EmergencyBoardContent() {
  const { user } = useAuthStore();
  const [requests, setRequests] = useState<EmergencyRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Form State matching hardened Volume 8 schema
  const [patientIdentifier, setPatientIdentifier] = useState('');
  const [patientName, setPatientName] = useState('');
  const [accessionNumber, setAccessionNumber] = useState('');
  const [location, setLocation] = useState('');
  const [requestType, setRequestType] = useState('');
  const [priority, setPriority] = useState<'Critical' | 'High' | 'Normal'>('Normal');
  const [requestedModality, setRequestedModality] = useState('CT');
  const [isPortable, setIsPortable] = useState(false);
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Timers trigger state updates to force redraw of tickers
  const [, setTick] = useState(0);

  const fetchRequests = async () => {
    try {
      const token = getAuthToken();
      const res = await fetch(`${getApiBaseUrl()}/emergency`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        const items = data.data || data || [];
        setRequests(Array.isArray(items) ? items : []);
      }
    } catch (err) {
      console.warn('Failed to fetch emergency requests:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests();
    const pollInterval = setInterval(fetchRequests, 5000);
    return () => clearInterval(pollInterval);
  }, []);

  // Force tick rerender for the elapsed counters every second
  useEffect(() => {
    const interval = setInterval(() => {
      setTick((t) => t + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientIdentifier || !location || !requestType) {
      notify('Patient ID, Location, and Request Type are required parameters.');
      return;
    }
    setIsSubmitting(true);
    try {
      const token = getAuthToken();
      const finalModality = isPortable
        ? (requestedModality === 'X-RAY' ? 'Portable X-Ray' : 'Portable Ultrasound')
        : requestedModality;

      const res = await fetch(`${getApiBaseUrl()}/emergency`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          patientIdentifier,
          patientName: patientName.trim() || undefined,
          accessionNumber: accessionNumber.trim() || undefined,
          location,
          requestType: isPortable && !requestType.toLowerCase().includes('portable') ? `${requestType} (Portable)` : requestType,
          priority,
          requestedModality: finalModality,
          notes,
        }),
      });

      if (res.ok) {
        setPatientIdentifier('');
        setPatientName('');
        setAccessionNumber('');
        setLocation('');
        setRequestType('');
        setPriority('Normal');
        setRequestedModality('CT');
        setIsPortable(false);
        setNotes('');
        await fetchRequests();
      } else {
        const errorData = await res.json().catch(() => ({}));
        notify(errorData.message || 'Failed to create emergency request');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error creating request');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAcknowledge = async (id: string) => {
    try {
      const token = getAuthToken();
      await fetch(`${getApiBaseUrl()}/emergency/${id}/acknowledge`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      await fetchRequests();
    } catch (err) {
      console.error('Failed to acknowledge case:', err);
    }
  };

  const handleComplete = async (id: string) => {
    try {
      const token = getAuthToken();
      await fetch(`${getApiBaseUrl()}/emergency/${id}/complete`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      await fetchRequests();
    } catch (err) {
      console.error('Failed to complete case:', err);
    }
  };

  const handleClose = async (id: string) => {
    try {
      const token = getAuthToken();
      await fetch(`${getApiBaseUrl()}/emergency/${id}/close`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      await fetchRequests();
    } catch (err) {
      console.error('Failed to close case:', err);
    }
  };

  const handleCancel = async (id: string) => {
    if (!(await confirmDialog('Are you sure you want to cancel this emergency request?'))) return;
    try {
      const token = getAuthToken();
      await fetch(`${getApiBaseUrl()}/emergency/${id}/cancel`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      await fetchRequests();
    } catch (err) {
      console.error('Failed to cancel case:', err);
    }
  };

  const getPriorityBadge = (priority: string) => {
    switch (priority) {
      case 'Critical':
        return (
          <span className="clay-badge-danger uppercase tracking-wider animate-pulse flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping" />
            Critical
          </span>
        );
      case 'High':
        return (
          <span className="clay-badge-warning uppercase tracking-wider">
            High
          </span>
        );
      default:
        return (
          <span className="clay-badge-info uppercase tracking-wider">
            Normal
          </span>
        );
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'In Resus':
      case 'In Progress':
        return (
          <span className="clay-badge-info uppercase tracking-wider">
            In Resus
          </span>
        );
      case 'Escalated':
        return (
          <span className="clay-badge-danger uppercase tracking-wider animate-bounce">
            Escalated
          </span>
        );
      case 'Completed':
        return (
          <span className="clay-badge-success uppercase tracking-wider">
            Completed
          </span>
        );
      case 'Closed':
        return (
          <span className="clay-badge-neutral uppercase tracking-wider">
            Closed
          </span>
        );
      case 'Cancelled':
        return (
          <span className="clay-badge-danger uppercase tracking-wider">
            Cancelled
          </span>
        );
      case 'Awaiting Triage':
      default:
        return (
          <span className="clay-badge-neutral uppercase tracking-wider">
            Awaiting Triage
          </span>
        );
    }
  };

  // Check user authorization roles
  const isSupervisorOrAdmin = !user ? true : (
    user.role === 'Administrator' || 
    user.role === 'Supervisor' || 
    user.roles?.some((r: string) => ['Administrator', 'Supervisor'].includes(r))
  );

  // Group requests into exact 4 grids
  const openRequests = requests.filter(r => 
    r.status === 'Created' || r.status === 'Pending' || r.status === 'Assigned' || r.status === 'Sent' || r.status === 'Awaiting Triage'
  );
  const activeRequests = requests.filter(r => 
    r.status === 'Accepted' || r.status === 'In Progress' || r.status === 'Processing' || r.status === 'In Resus'
  );
  const escalatedRequests = requests.filter(r => 
    r.status === 'Escalated'
  );
  const completedRequests = requests.filter(r => 
    r.status === 'Completed' || r.status === 'Closed' || r.status === 'Cancelled' || r.status === 'Stable'
  );

  function renderRequestCard(req: EmergencyRequest) {
    const createdAtDate = new Date(req.createdAt);
    const elapsedSeconds = Math.max(0, Math.floor((new Date().getTime() - createdAtDate.getTime()) / 1000));
    
    const isCritical = req.priority === 'Critical';
    const isUnacknowledged = !req.isAcknowledged && req.status !== 'Completed' && req.status !== 'Closed' && req.status !== 'Cancelled';
    
    const elapsedMinutes = elapsedSeconds / 60;
    const isLevel1Warning = isCritical && isUnacknowledged && elapsedMinutes >= 2.5 && elapsedMinutes < 5.0;
    const isLevel3Escalation = (isCritical && isUnacknowledged && elapsedMinutes >= 5.0) || (req.status === 'Escalated');
    const isStandardEscalation = !isCritical && isUnacknowledged && elapsedMinutes >= 15.0;

    let cardBorderClass = 'clay-card';
    if (isLevel3Escalation || isStandardEscalation) {
      cardBorderClass = 'border-2 border-rose-500 bg-rose-500/10 shadow-lg shadow-rose-500/10';
    } else if (isLevel1Warning) {
      cardBorderClass = 'border-2 border-amber-500 bg-amber-500/10';
    }

    return (
      <div
        key={req.id}
        className={`p-5 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-5 transition-all duration-200 ${cardBorderClass}`}
      >
        <div className="space-y-2 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            {getPriorityBadge(req.priority)}
            {getStatusBadge(req.status)}
            <span className="px-2 py-0.5 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-400 font-mono text-[11px] font-bold">
              {req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`}
            </span>
            {req.status === 'Escalated' && (
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black bg-rose-600 text-white uppercase tracking-wider animate-bounce">
                SLA Breach
              </span>
            )}
            {((req.requestedModality || req.modality || '').toLowerCase().includes('portable')) && (
              <span className="px-2 py-0.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-400 text-[10px] font-black uppercase tracking-wider flex items-center gap-1">
                <span>🛞</span> PORTABLE
              </span>
            )}
            <span className="text-xs font-mono text-[var(--foreground)] opacity-70">
              Location: <strong className="text-[var(--foreground)]">{req.location}</strong>
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-1">
            <div>
              <span className="block text-[10px] text-[var(--foreground)] opacity-60 uppercase font-semibold">Patient ID & Accession</span>
              <span className="text-sm font-bold text-[var(--foreground)] block">
                {req.patientIdentifier || req.patientId}
                {req.patientName && <span className="block text-xs font-normal text-[var(--foreground)] opacity-75">{req.patientName}</span>}
              </span>
              <span className="text-[11px] font-mono text-sky-400">{req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`}</span>
            </div>
            <div>
              <span className="block text-[10px] text-[var(--foreground)] opacity-60 uppercase font-semibold">Modality & Target</span>
              <span className="text-sm font-bold text-hospital-blue">{req.requestedModality || req.modality} ({req.requestType})</span>
            </div>
            <div>
              <span className="block text-[10px] text-[var(--foreground)] opacity-60 uppercase font-semibold">Elapsed Time</span>
              <span className="text-sm font-bold text-[var(--foreground)] font-mono">
                {Math.floor(elapsedSeconds / 60)}m {elapsedSeconds % 60}s
              </span>
            </div>
            <div>
              <span className="block text-[10px] text-[var(--foreground)] opacity-60 uppercase font-semibold">Assigned Radiographer</span>
              <span className="text-sm font-bold text-[var(--foreground)]">
                {req.assignment?.staff ? (
                  <span className="text-hospital-blue font-bold">
                    {req.assignment.staff.firstName} {req.assignment.staff.lastName}
                  </span>
                ) : (
                  <span className="text-[var(--foreground)] opacity-50 italic">No assigned tech</span>
                )}
              </span>
            </div>
          </div>

          {req.notes && (
            <div className="mt-2 text-xs text-[var(--foreground)] opacity-80 clay-input p-2.5">
              <strong className="text-[var(--foreground)] text-[10px] block uppercase font-bold mb-1">Notes:</strong>
              {req.notes}
            </div>
          )}

          {/* Dynamic Warning Banner Indicator */}
          {isUnacknowledged && (
            <div className="mt-2 text-[11px] font-semibold">
              {isLevel3Escalation ? (
                <div className="text-rose-500 font-bold flex items-center gap-1.5 uppercase tracking-wide animate-pulse">
                  🔴 SLA Breach Warning: Response Limit (5.0m) Exceeded.
                </div>
              ) : isLevel1Warning ? (
                <div className="text-amber-500 font-bold flex items-center gap-1.5 uppercase animate-pulse">
                  ⚠️ Level 1 Warning: Unacknowledged for 2.5m. Escalation imminent.
                </div>
              ) : isStandardEscalation ? (
                <div className="text-rose-500 font-bold flex items-center gap-1.5 uppercase tracking-wide">
                  🔴 Standard SLA Breach: Response Limit (15.0m) Exceeded.
                </div>
              ) : (
                <div className="text-[var(--foreground)] opacity-60">
                  ⏱️ Response SLA active. {isCritical ? `${Math.max(0, 300 - elapsedSeconds)}s remaining` : `${Math.max(0, 900 - elapsedSeconds)}s remaining`}.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Acknowledge Action */}
          {isUnacknowledged && (
            <button
              onClick={() => handleAcknowledge(req.id)}
              className="clay-btn clay-btn-primary font-bold text-xs px-4 py-2.5"
            >
              Acknowledge
            </button>
          )}

          {/* Complete scan Action */}
          {(req.status === 'Accepted' || req.status === 'In Progress' || req.status === 'Processing') && (
            <button
              onClick={() => handleComplete(req.id)}
              className="clay-btn bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-4 py-2.5"
            >
              Complete Scan
            </button>
          )}

          {/* Archive / Close Action */}
          {isSupervisorOrAdmin && req.status === 'Completed' && (
            <button
              onClick={() => handleClose(req.id)}
              className="clay-btn clay-btn-outline font-bold text-xs px-4 py-2.5"
            >
              Archive & Close
            </button>
          )}

          {/* Cancel Action */}
          {isSupervisorOrAdmin && 
            ['Created', 'Pending', 'Assigned', 'Sent', 'Accepted', 'In Progress', 'Processing', 'Escalated'].includes(req.status) && (
            <button
              onClick={() => handleCancel(req.id)}
              className="clay-btn text-rose-500 border-rose-500/30 hover:bg-rose-500/10 font-bold text-xs px-3 py-2.5"
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header Title Section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--glass-border)] pb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-[var(--foreground)] tracking-tight flex items-center gap-3">
            <span className="h-3.5 w-3.5 rounded-full bg-rose-500 animate-ping" />
            Welcome ER User
          </h1>
          <p className="text-xs md:text-sm text-[var(--foreground)] opacity-70 mt-1 font-medium">
            ED Trauma Triage Board • Live Priority Intake & Autonomous Emergency Routing Console
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-rose-500/10 text-rose-500 border border-rose-500/20 uppercase tracking-wider">
            Bypass Gate Online
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Column: Log Trauma Request Form */}
        <div className="lg:col-span-1 space-y-6">
          <div className="clay-card p-6 relative overflow-hidden backdrop-blur-sm">
            <div className="absolute top-0 right-0 -z-10 h-32 w-32 rounded-full bg-rose-500/10 blur-2xl" />
            <h2 className="text-lg font-bold text-[var(--foreground)] mb-4 flex items-center gap-2">
              <svg className="h-5 w-5 text-rose-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              Log Emergency Case
            </h2>
            
            <form onSubmit={handleCreateRequest} className="space-y-4">
              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-90 mb-1.5 uppercase font-bold tracking-wider">
                  Patient ID <span className="text-rose-500 font-black">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. PT-98042"
                  value={patientIdentifier}
                  onChange={(e) => setPatientIdentifier(e.target.value)}
                  className="clay-input w-full px-3 py-2 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-80 mb-1.5 uppercase font-semibold">
                  Patient Name <span className="text-[10px] opacity-60 normal-case">(Optional)</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. John Doe"
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  className="clay-input w-full px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-80 mb-1.5 uppercase font-semibold">
                  Accession # <span className="text-[10px] opacity-60 normal-case">(Auto-generated if empty)</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. ACC-2026-8901"
                  value={accessionNumber}
                  onChange={(e) => setAccessionNumber(e.target.value)}
                  className="clay-input w-full px-3 py-2 text-sm font-mono text-hospital-blue"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-80 mb-1.5 uppercase font-semibold">Location / Bay</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. ED Trauma Bay 1"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="clay-input w-full px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-80 mb-1.5 uppercase font-semibold">Request Type / Exam</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. CT Brain & C-Spine"
                  value={requestType}
                  onChange={(e) => setRequestType(e.target.value)}
                  className="clay-input w-full px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[var(--foreground)] opacity-80 mb-1.5 uppercase font-semibold">Triage Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as any)}
                    className="clay-input w-full px-3 py-2 text-sm"
                  >
                    <option value="Critical">Critical (1)</option>
                    <option value="High">High (2)</option>
                    <option value="Normal">Normal (3)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-[var(--foreground)] opacity-80 mb-1.5 uppercase font-semibold">Requested Modality</label>
                  <select
                    value={requestedModality}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRequestedModality(val);
                      if (val !== 'X-RAY' && val !== 'ULTRASOUND') {
                        setIsPortable(false);
                      }
                    }}
                    className="clay-input w-full px-3 py-2 text-sm font-semibold"
                  >
                    <option value="CT">CT Scan</option>
                    <option value="X-RAY">X-Ray</option>
                    <option value="ULTRASOUND">Ultrasound</option>
                    <option value="MRI">MRI</option>
                  </select>
                </div>
              </div>

              {/* Portable Modality Request Option */}
              {(requestedModality === 'X-RAY' || requestedModality === 'ULTRASOUND') && (
                <div className="animate-fade-in p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3 shadow-inner">
                  <div className="flex items-center gap-2.5">
                    <span className="text-xl">🛞</span>
                    <div className="text-left">
                      <span className="text-xs font-bold text-[var(--foreground)] block">
                        {requestedModality === 'X-RAY' ? 'Request Portable X-Ray' : 'Request Portable Ultrasound'}
                      </span>
                      <span className="text-[10px] text-[var(--foreground)] opacity-70 block">
                        Dispatch mobile equipment for bedside scan in emergency bay
                      </span>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isPortable}
                      onChange={(e) => setIsPortable(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                  </label>
                </div>
              )}

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-80 mb-1.5 uppercase font-semibold">Clinical Notes</label>
                <textarea
                  rows={3}
                  placeholder="Clinical findings, GCS, suspected hemorrhage..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="clay-input w-full px-3 py-2 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="clay-btn clay-btn-primary w-full py-3 text-xs uppercase font-extrabold tracking-wider"
              >
                {isSubmitting ? 'Dispatching...' : 'Dispatch Emergency Request'}
              </button>
            </form>
          </div>

          {/* Alarm Override Monitor */}
          <div className="clay-card p-6 relative overflow-hidden backdrop-blur-sm">
            <h3 className="text-xs font-bold text-[var(--foreground)] opacity-80 uppercase tracking-wider mb-3">Response SLA Warnings</h3>
            <div className="space-y-3 font-mono text-xs">
              <div className="p-3 clay-input flex justify-between">
                <span className="text-[var(--foreground)] opacity-70">Critical Warning limit:</span>
                <span className="text-amber-500 font-bold">2.5 Minutes</span>
              </div>
              <div className="p-3 clay-input flex justify-between">
                <span className="text-[var(--foreground)] opacity-70">Critical Escalation:</span>
                <span className="text-rose-500 font-black">5.0 Minutes</span>
              </div>
              <div className="p-3 clay-input flex justify-between">
                <span className="text-[var(--foreground)] opacity-70">Standard Escalation:</span>
                <span className="text-rose-500 font-black">15.0 Minutes</span>
              </div>
              <p className="text-[10px] text-[var(--foreground)] opacity-60 leading-normal font-sans">
                If a Critical Trauma request is not acknowledged in 2.5 minutes, Level 1 warning fires. At 5 minutes, Level 3 escalation triggers automatically.
              </p>
            </div>
          </div>
        </div>

        {/* Right Column: 4 Triage Board Grids */}
        <div className="lg:col-span-2 space-y-6">
          {isLoading ? (
            <div className="clay-card p-10 text-center text-sm text-[var(--foreground)] opacity-60">
              Loading live emergency requests...
            </div>
          ) : (
            <div className="space-y-8">
              {/* Grid 1: Open Emergencies */}
              <div className="clay-card p-5">
                <div className="flex justify-between items-center mb-4 border-b border-[var(--glass-border)] pb-2">
                  <h2 className="text-md font-bold text-[var(--foreground)] uppercase tracking-wider flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-sky-500" />
                    Open Emergencies
                  </h2>
                  <span className="clay-badge-info text-xs">
                    {openRequests.length} cases
                  </span>
                </div>
                {openRequests.length === 0 ? (
                  <p className="text-xs text-[var(--foreground)] opacity-50 italic py-4">No open emergency requests.</p>
                ) : (
                  <div className="space-y-4">
                    {openRequests.map((req) => renderRequestCard(req))}
                  </div>
                )}
              </div>

              {/* Grid 2: Active Emergencies */}
              <div className="clay-card p-5">
                <div className="flex justify-between items-center mb-4 border-b border-[var(--glass-border)] pb-2">
                  <h2 className="text-md font-bold text-[var(--foreground)] uppercase tracking-wider flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-hospital-blue" />
                    Active Emergencies
                  </h2>
                  <span className="clay-badge-info text-xs">
                    {activeRequests.length} cases
                  </span>
                </div>
                {activeRequests.length === 0 ? (
                  <p className="text-xs text-[var(--foreground)] opacity-50 italic py-4">No active cases in progress.</p>
                ) : (
                  <div className="space-y-4">
                    {activeRequests.map((req) => renderRequestCard(req))}
                  </div>
                )}
              </div>

              {/* Grid 3: Escalated Emergencies */}
              <div className="clay-card p-5">
                <div className="flex justify-between items-center mb-4 border-b border-[var(--glass-border)] pb-2">
                  <h2 className="text-md font-bold text-rose-500 uppercase tracking-wider flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping" />
                    Escalated Emergencies
                  </h2>
                  <span className="clay-badge-danger text-xs">
                    {escalatedRequests.length} cases
                  </span>
                </div>
                {escalatedRequests.length === 0 ? (
                  <p className="text-xs text-[var(--foreground)] opacity-50 italic py-4">No escalated cases.</p>
                ) : (
                  <div className="space-y-4">
                    {escalatedRequests.map((req) => renderRequestCard(req))}
                  </div>
                )}
              </div>

              {/* Grid 4: Completed Emergencies */}
              <div className="clay-card p-5">
                <div className="flex justify-between items-center mb-4 border-b border-[var(--glass-border)] pb-2">
                  <h2 className="text-md font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wider flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-slate-400" />
                    Completed & Closed Emergencies
                  </h2>
                  <span className="clay-badge-neutral text-xs">
                    {completedRequests.length} cases
                  </span>
                </div>
                {completedRequests.length === 0 ? (
                  <p className="text-xs text-[var(--foreground)] opacity-50 italic py-4">No historical completed cases.</p>
                ) : (
                  <div className="space-y-4">
                    {completedRequests.map((req) => renderRequestCard(req))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
