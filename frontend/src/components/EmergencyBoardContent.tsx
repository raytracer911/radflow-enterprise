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
  isVip?: boolean;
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
  const [activeTab, setActiveTab] = useState<'ALL' | 'OPEN' | 'ACTIVE' | 'ESCALATED' | 'COMPLETED'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewEmergencyForm, setShowNewEmergencyForm] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Form State
  const [patientIdentifier, setPatientIdentifier] = useState('');
  const [patientName, setPatientName] = useState('');
  const [accessionNumber, setAccessionNumber] = useState('');
  const [location, setLocation] = useState('');
  const [requestType, setRequestType] = useState('');
  const [priority, setPriority] = useState<'Critical' | 'High' | 'Normal'>('Normal');
  const [requestedModality, setRequestedModality] = useState('CT');
  const [isPortable, setIsPortable] = useState(false);
  const [isVip, setIsVip] = useState(false);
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
    setSuccessMessage(null);

    const targetPatientId = patientIdentifier.trim();
    const finalAccession =
      accessionNumber.trim() ||
      `ACC-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const finalPatientName = patientName.trim() || 'Anonymous Patient';
    const finalModality = isPortable
      ? (requestedModality === 'X-RAY' ? 'Portable X-Ray' : 'Portable Ultrasound')
      : requestedModality;

    try {
      const token = getAuthToken();
      const res = await fetch(`${getApiBaseUrl()}/emergency`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          patientIdentifier: targetPatientId,
          patientName: finalPatientName,
          accessionNumber: finalAccession,
          location,
          requestType: isPortable && !requestType.toLowerCase().includes('portable') ? `${requestType} (Portable)` : requestType,
          priority,
          requestedModality: finalModality,
          isVip,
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
        setIsVip(false);
        setNotes('');
        setShowNewEmergencyForm(false);
        setSuccessMessage(`Emergency case for "${finalPatientName}" (${targetPatientId}) dispatched with Accession ${finalAccession}!`);
        setTimeout(() => setSuccessMessage(null), 5000);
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
          <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-500/15 text-rose-400 border border-rose-500/30 flex items-center gap-1.5 animate-pulse">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-ping" />
            Critical (1)
          </span>
        );
      case 'High':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/15 text-amber-400 border border-amber-500/30 flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            High (2)
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-hospital-blue/15 text-hospital-blue border border-hospital-blue/30 flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-hospital-blue" />
            Normal (3)
          </span>
        );
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'In Resus':
      case 'In Progress':
      case 'Accepted':
      case 'Processing':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-hospital-blue/15 text-hospital-blue border border-hospital-blue/30 flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-hospital-blue animate-pulse" />
            In Resus
          </span>
        );
      case 'Escalated':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-500/20 text-rose-400 border border-rose-500/40 flex items-center gap-1.5 animate-bounce">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
            Escalated
          </span>
        );
      case 'Completed':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Completed
          </span>
        );
      case 'Closed':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-slate-500/15 text-slate-400 border border-slate-500/30">
            Closed
          </span>
        );
      case 'Cancelled':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-500/10 text-rose-400 border border-rose-500/20">
            Cancelled
          </span>
        );
      case 'Awaiting Triage':
      case 'Created':
      case 'Pending':
      case 'Assigned':
      default:
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-sky-500/15 text-sky-400 border border-sky-500/30 flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-400 animate-ping" />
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

  // Group requests into 4 status categories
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

  // Filter requests based on active tab and search query
  const filteredRequests = requests.filter((r) => {
    if (activeTab === 'OPEN') {
      if (!['Created', 'Pending', 'Assigned', 'Sent', 'Awaiting Triage'].includes(r.status)) return false;
    } else if (activeTab === 'ACTIVE') {
      if (!['Accepted', 'In Progress', 'Processing', 'In Resus'].includes(r.status)) return false;
    } else if (activeTab === 'ESCALATED') {
      if (r.status !== 'Escalated') return false;
    } else if (activeTab === 'COMPLETED') {
      if (!['Completed', 'Closed', 'Cancelled', 'Stable'].includes(r.status)) return false;
    }

    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const pid = (r.patientIdentifier || r.patientId || '').toLowerCase();
    const acc = (r.accessionNumber || '').toLowerCase();
    const name = (r.patientName || '').toLowerCase();
    const loc = (r.location || '').toLowerCase();
    const mod = (r.requestedModality || r.modality || '').toLowerCase();
    return pid.includes(q) || acc.includes(q) || name.includes(q) || loc.includes(q) || mod.includes(q);
  });

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header Bar - Top Centered Layout matching Reception Dashboard */}
      <div className="flex flex-col items-center justify-center text-center gap-6 border-b border-[var(--glass-border)] pb-8 pt-2">
        <div className="space-y-1 max-w-2xl">
          <h1 className="text-3xl md:text-4xl font-black tracking-tight text-[var(--foreground)] rf-font-display">
            Welcome ER User
          </h1>
          <p className="text-xs md:text-sm text-[var(--foreground)] opacity-60 font-medium">
            ED Trauma Triage Board • Live Priority Intake & Autonomous Emergency Routing Console
          </p>
        </div>

        {/* Dropdown Trigger Button */}
        <div className="relative inline-block">
          <button
            type="button"
            id="emergency-intake-dropdown-btn"
            onClick={() => setShowNewEmergencyForm(!showNewEmergencyForm)}
            className="px-10 py-4 md:py-5 text-base md:text-lg font-black uppercase tracking-wider flex items-center gap-3 rounded-2xl bg-gradient-to-r from-rose-600 via-rose-500 to-amber-600 text-white shadow-2xl shadow-rose-500/35 hover:shadow-rose-500/50 hover:scale-105 active:scale-95 transition-all cursor-pointer border border-white/30"
            aria-expanded={showNewEmergencyForm}
          >
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d={showNewEmergencyForm ? "M6 18L18 6M6 6l12 12" : "M12 4v16m8-8H4"} />
            </svg>
            <span>{showNewEmergencyForm ? 'CLOSE INTAKE' : 'NEW EMERGENCY REQUEST'}</span>
            <svg
              className={`h-5 w-5 transition-transform duration-300 ${showNewEmergencyForm ? 'rotate-180' : 'rotate-0'}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        </div>
      </div>

      {/* Success Notification Banner */}
      {successMessage && (
        <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-sm font-semibold flex items-center gap-3 animate-fade-in shadow-lg">
          <svg className="h-5 w-5 shrink-0 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>{successMessage}</span>
        </div>
      )}

      {/* Seamless Dropdown Emergency Intake Drawer */}
      {showNewEmergencyForm && (
        <div className="w-full max-w-5xl mx-auto -mt-3 mb-4 animate-fade-in transition-all duration-300 origin-top">
          <div className="relative clay-card p-6 md:p-8 rounded-3xl border-2 border-rose-500/40 shadow-2xl bg-[var(--clay-bg)] space-y-6">
            {/* Dropdown Arrow Indicator */}
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-6 h-6 rotate-45 bg-[var(--clay-bg)] border-t-2 border-l-2 border-rose-500/40" />

            {/* Dropdown Header */}
            <div className="flex items-center justify-between border-b border-[var(--glass-border)] pb-4 relative z-10">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center shadow-md">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                </div>
                <div className="text-left">
                  <h3 className="text-lg md:text-xl font-black text-[var(--foreground)] rf-font-display tracking-tight">
                    Emergency Case Intake Dropdown
                  </h3>
                  <p className="text-xs text-[var(--foreground)] opacity-60 font-medium">
                    Quick trauma intake form — dispatch emergency case directly into live triage queue
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowNewEmergencyForm(false)}
                className="h-8 w-8 rounded-lg bg-[var(--background)]/70 border border-[var(--glass-border)] text-[var(--foreground)] opacity-70 hover:opacity-100 flex items-center justify-center text-sm font-black transition-all cursor-pointer hover:bg-rose-500/20 hover:text-rose-400"
                title="Close dropdown"
              >
                ✕
              </button>
            </div>

            {/* Dropdown Form */}
            <form onSubmit={handleCreateRequest} className="space-y-6 relative z-10">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {/* Patient ID */}
                <div className="sm:col-span-1 text-left">
                  <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                    Patient ID <span className="text-rose-500 font-black">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. PT-98042"
                    value={patientIdentifier}
                    onChange={(e) => setPatientIdentifier(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-sm font-semibold text-[var(--foreground)] focus:outline-none focus:border-rose-500 font-mono transition-colors shadow-inner"
                  />
                </div>

                {/* Accession Number */}
                <div className="sm:col-span-1 text-left">
                  <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                    Accession # <span className="text-[10px] opacity-50 font-normal">(Auto if blank)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. ACC-2026-8901"
                    value={accessionNumber}
                    onChange={(e) => setAccessionNumber(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-sm font-semibold text-hospital-blue font-mono focus:outline-none focus:border-rose-500 transition-colors shadow-inner"
                  />
                </div>

                {/* Patient Name */}
                <div className="sm:col-span-1 lg:col-span-2 text-left">
                  <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                    Patient Name <span className="text-[10px] opacity-50 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Jane Doe"
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-sm font-semibold text-[var(--foreground)] focus:outline-none focus:border-rose-500 transition-colors shadow-inner"
                  />
                </div>

                {/* Location / Bay */}
                <div className="sm:col-span-1 lg:col-span-2 text-left">
                  <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                    Location / Bay <span className="text-rose-500 font-black">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. ED Trauma Bay 1"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-sm font-semibold text-[var(--foreground)] focus:outline-none focus:border-rose-500 transition-colors shadow-inner"
                  />
                </div>

                {/* Request Type / Exam */}
                <div className="sm:col-span-1 lg:col-span-2 text-left">
                  <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                    Request Type / Exam <span className="text-rose-500 font-black">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. CT Brain & C-Spine"
                    value={requestType}
                    onChange={(e) => setRequestType(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-sm font-semibold text-[var(--foreground)] focus:outline-none focus:border-rose-500 transition-colors shadow-inner"
                  />
                </div>

                {/* Triage Priority */}
                <div className="sm:col-span-1 text-left">
                  <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                    Triage Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as any)}
                    className="w-full appearance-none px-4 pr-12 py-3 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-sm font-bold text-[var(--foreground)] focus:outline-none focus:border-rose-500 transition-colors cursor-pointer shadow-inner"
                  >
                    <option value="Critical">Critical (1) — STAT</option>
                    <option value="High">High (2) — Urgent</option>
                    <option value="Normal">Normal (3) — Standard</option>
                  </select>
                </div>

                {/* Requested Modality */}
                <div className="sm:col-span-1 text-left">
                  <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                    Requested Modality
                  </label>
                  <select
                    value={requestedModality}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRequestedModality(val);
                      if (val !== 'X-RAY' && val !== 'ULTRASOUND') {
                        setIsPortable(false);
                      }
                    }}
                    className="w-full appearance-none px-4 pr-12 py-3 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-sm font-bold text-[var(--foreground)] focus:outline-none focus:border-rose-500 transition-colors cursor-pointer shadow-inner"
                  >
                    <option value="CT">CT Scan</option>
                    <option value="X-RAY">X-Ray</option>
                    <option value="ULTRASOUND">Ultrasound</option>
                    <option value="MRI">MRI</option>
                  </select>
                </div>

                {/* Portable Modality Toggle for ER */}
                {(requestedModality === 'X-RAY' || requestedModality === 'ULTRASOUND') && (
                  <div className="sm:col-span-2 lg:col-span-4 animate-fade-in p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-4 shadow-sm">
                    <div className="flex items-center gap-3">
                      <span className="text-2xl">🛞</span>
                      <div className="text-left">
                        <span className="text-xs font-black uppercase tracking-wider text-[var(--foreground)] block">
                          {requestedModality === 'X-RAY' ? 'Request Portable X-Ray' : 'Request Portable Ultrasound'}
                        </span>
                        <span className="text-[11px] text-[var(--foreground)] opacity-70">
                          Dispatch mobile diagnostic unit directly to patient bedside / emergency bay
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

                {/* VIP Status Flag */}
                <div className="sm:col-span-1 lg:col-span-2 text-left">
                  <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                    VIP Status Flag
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsVip(!isVip)}
                    className={`w-full py-3 px-4 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${
                      isVip
                        ? 'bg-amber-500/20 border-amber-500/50 text-amber-400 font-extrabold shadow-md'
                        : 'bg-[var(--background)]/50 border-[var(--glass-border)] text-[var(--foreground)] opacity-70 hover:opacity-100'
                    }`}
                  >
                    <span className="text-xs font-black uppercase tracking-wider flex items-center gap-2">
                      <svg className="h-4 w-4 text-amber-400" fill="currentColor" viewBox="0 0 20 20">
                        <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                      </svg>
                      {isVip ? 'VIP Patient Enrolled' : 'Standard Emergency Intake'}
                    </span>
                    <div className={`w-9 h-5 rounded-full p-0.5 transition-colors ${isVip ? 'bg-amber-500' : 'bg-gray-600'}`}>
                      <div className={`w-4 h-4 rounded-full bg-white transition-transform ${isVip ? 'translate-x-4' : 'translate-x-0'}`} />
                    </div>
                  </button>
                </div>

                {/* Clinical Notes */}
                <div className="sm:col-span-1 lg:col-span-2 text-left">
                  <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                    Clinical Notes / Directives (Optional)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="e.g. Clinical findings, GCS score, suspected acute intracranial hemorrhage..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-sm font-semibold text-[var(--foreground)] focus:outline-none focus:border-rose-500 transition-colors shadow-inner"
                  />
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 border-t border-[var(--glass-border)] pt-4">
                <button
                  type="button"
                  onClick={() => setShowNewEmergencyForm(false)}
                  className="clay-btn clay-btn-outline px-6 py-2.5 text-xs font-black uppercase tracking-wider cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="clay-btn bg-gradient-to-r from-rose-600 to-rose-500 hover:from-rose-500 hover:to-rose-600 text-white px-8 py-2.5 text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-xl shadow-rose-500/25 disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'Dispatching...' : 'Dispatch Emergency Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4 KPI Stat Cards Row matching Reception Dashboard */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {/* Card 1: Open Emergencies */}
        <div
          onClick={() => setActiveTab('OPEN')}
          className={`clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] cursor-pointer border shadow-xl relative overflow-hidden ${
            activeTab === 'OPEN' ? 'border-sky-500 ring-2 ring-sky-500/20' : 'border-[var(--glass-border)]'
          }`}
        >
          <div className="h-14 w-14 rounded-full bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center shrink-0 shadow-lg shadow-sky-500/10">
            <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-3xl font-black tracking-tight text-[var(--foreground)] rf-font-display leading-none">
              {openRequests.length}
            </div>
            <div className="text-sm font-bold text-[var(--foreground)] opacity-90 mt-1 truncate">
              Open Emergencies
            </div>
            <div className="text-xs text-[var(--foreground)] opacity-50 mt-0.5 font-medium">
              Awaiting triage
            </div>
          </div>
        </div>

        {/* Card 2: Active Cases */}
        <div
          onClick={() => setActiveTab('ACTIVE')}
          className={`clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] cursor-pointer border shadow-xl relative overflow-hidden ${
            activeTab === 'ACTIVE' ? 'border-hospital-blue ring-2 ring-hospital-blue/20' : 'border-[var(--glass-border)]'
          }`}
        >
          <div className="h-14 w-14 rounded-full bg-hospital-blue/15 border border-hospital-blue/30 text-hospital-blue flex items-center justify-center shrink-0 shadow-lg shadow-hospital-blue/10">
            <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-3xl font-black tracking-tight text-[var(--foreground)] rf-font-display leading-none">
              {activeRequests.length}
            </div>
            <div className="text-sm font-bold text-[var(--foreground)] opacity-90 mt-1 truncate">
              In Resus / Active
            </div>
            <div className="text-xs text-[var(--foreground)] opacity-50 mt-0.5 font-medium">
              Scans in progress
            </div>
          </div>
        </div>

        {/* Card 3: SLA Escalations */}
        <div
          onClick={() => setActiveTab('ESCALATED')}
          className={`clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] cursor-pointer border shadow-xl relative overflow-hidden ${
            activeTab === 'ESCALATED' ? 'border-rose-500 ring-2 ring-rose-500/20' : 'border-[var(--glass-border)]'
          }`}
        >
          <div className="h-14 w-14 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-500 flex items-center justify-center shrink-0 shadow-lg shadow-rose-500/10">
            <svg className="h-7 w-7 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-3xl font-black tracking-tight text-rose-500 rf-font-display leading-none flex items-center gap-2">
              {escalatedRequests.length}
              {escalatedRequests.length > 0 && (
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-ping inline-block" />
              )}
            </div>
            <div className="text-sm font-bold text-rose-400 mt-1 truncate">
              SLA Escalated
            </div>
            <div className="text-xs text-[var(--foreground)] opacity-50 mt-0.5 font-medium">
              Response breach alerts
            </div>
          </div>
        </div>

        {/* Card 4: Total Completed */}
        <div
          onClick={() => setActiveTab('COMPLETED')}
          className={`clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] cursor-pointer border shadow-xl relative overflow-hidden ${
            activeTab === 'COMPLETED' ? 'border-emerald-500 ring-2 ring-emerald-500/20' : 'border-[var(--glass-border)]'
          }`}
        >
          <div className="h-14 w-14 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0 shadow-lg shadow-emerald-500/10">
            <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-3xl font-black tracking-tight text-[var(--foreground)] rf-font-display leading-none">
              {completedRequests.length}
            </div>
            <div className="text-sm font-bold text-[var(--foreground)] opacity-90 mt-1 truncate">
              Total Completed
            </div>
            <div className="text-xs text-[var(--foreground)] opacity-50 mt-0.5 font-medium">
              Finished cases
            </div>
          </div>
        </div>
      </div>

      {/* Main Interactive Trauma Triage Roster & Queue Table */}
      <div className="clay-card p-6 rounded-2xl border border-[var(--glass-border)] shadow-xl space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--glass-border)] pb-5">
          <div>
            <h3 className="text-lg font-bold text-[var(--foreground)] rf-font-display flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-ping" />
              Live Trauma Triage Roster & Emergency Queue
            </h3>
            <p className="text-xs text-[var(--foreground)] opacity-60 mt-0.5">
              Live monitoring, priority timers, and instant technologist dispatch actions
            </p>
          </div>

          {/* Filter Tabs & Search */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-xl bg-[var(--background)]/60 p-1 border border-[var(--glass-border)]">
              {(['ALL', 'OPEN', 'ACTIVE', 'ESCALATED', 'COMPLETED'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                    activeTab === tab
                      ? 'bg-hospital-blue text-white shadow-md'
                      : 'text-[var(--foreground)] opacity-70 hover:opacity-100'
                  }`}
                >
                  {tab === 'ALL' && `All (${requests.length})`}
                  {tab === 'OPEN' && `Open (${openRequests.length})`}
                  {tab === 'ACTIVE' && `Active (${activeRequests.length})`}
                  {tab === 'ESCALATED' && `Escalated (${escalatedRequests.length})`}
                  {tab === 'COMPLETED' && `Done (${completedRequests.length})`}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div className="relative">
              <input
                type="text"
                placeholder="Search patient, bay, accession..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-1.5 rounded-xl bg-[var(--background)]/70 border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-rose-500 w-48 lg:w-60 shadow-inner"
              />
              <svg className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--foreground)] opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
          </div>
        </div>

        {/* Live Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-[var(--glass-border)] text-[11px] uppercase tracking-wider text-[var(--foreground)] opacity-60">
                <th className="px-4 py-3">Patient ID</th>
                <th className="px-4 py-3">Accession #</th>
                <th className="px-4 py-3">Patient Name</th>
                <th className="px-4 py-3">Location / Bay</th>
                <th className="px-4 py-3">Modality & Target</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Elapsed & SLA</th>
                <th className="px-4 py-3">Assigned Tech</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--glass-border)]">
              {isLoading ? (
                <tr>
                  <td colSpan={10} className="px-5 py-12 text-center text-xs opacity-60">
                    Loading live emergency queue...
                  </td>
                </tr>
              ) : filteredRequests.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-5 py-12 text-center text-xs opacity-50 italic">
                    No emergency cases found matching the selected criteria.
                  </td>
                </tr>
              ) : (
                filteredRequests.map((req) => {
                  const createdAtDate = new Date(req.createdAt);
                  const elapsedSeconds = Math.max(0, Math.floor((new Date().getTime() - createdAtDate.getTime()) / 1000));
                  const isCritical = req.priority === 'Critical';
                  const isUnacknowledged = !req.isAcknowledged && req.status !== 'Completed' && req.status !== 'Closed' && req.status !== 'Cancelled';
                  const elapsedMinutes = elapsedSeconds / 60;
                  const isLevel1Warning = isCritical && isUnacknowledged && elapsedMinutes >= 2.5 && elapsedMinutes < 5.0;
                  const isLevel3Escalation = (isCritical && isUnacknowledged && elapsedMinutes >= 5.0) || (req.status === 'Escalated');
                  const isStandardEscalation = !isCritical && isUnacknowledged && elapsedMinutes >= 15.0;

                  return (
                    <tr
                      key={req.id}
                      className={`hover:bg-white/[0.02] transition-colors ${
                        isLevel3Escalation || isStandardEscalation ? 'bg-rose-500/5' : isLevel1Warning ? 'bg-amber-500/5' : ''
                      }`}
                    >
                      {/* Patient ID */}
                      <td className="px-4 py-3.5 font-mono font-bold text-hospital-blue">
                        {req.patientIdentifier || req.patientId}
                      </td>

                      {/* Accession */}
                      <td className="px-4 py-3.5 font-mono text-xs font-bold text-sky-400">
                        <span className="px-2 py-0.5 rounded-lg bg-sky-500/10 border border-sky-500/20">
                          {req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`}
                        </span>
                      </td>

                      {/* Patient Name & Notes */}
                      <td className="px-4 py-3.5 font-semibold text-[var(--foreground)]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span>{req.patientName || 'Anonymous / Unregistered'}</span>
                          {req.isVip && (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center gap-1">
                              <svg className="h-3 w-3 fill-amber-400" viewBox="0 0 20 20">
                                <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                              </svg>
                              VIP
                            </span>
                          )}
                        </div>
                        {req.notes && (
                          <div className="text-[10px] text-[var(--foreground)] opacity-60 truncate max-w-[180px]" title={req.notes}>
                            📝 {req.notes}
                          </div>
                        )}
                      </td>

                      {/* Location / Bay */}
                      <td className="px-4 py-3.5 text-xs font-medium text-[var(--foreground)] opacity-90">
                        {req.location}
                      </td>

                      {/* Modality & Target */}
                      <td className="px-4 py-3.5 font-semibold text-xs">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span>{req.requestedModality || req.modality}</span>
                          {((req.requestedModality || req.modality || '').toLowerCase().includes('portable')) && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center gap-0.5">
                              <span>🛞</span> Portable
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[var(--foreground)] opacity-60">{req.requestType}</div>
                      </td>

                      {/* Priority */}
                      <td className="px-4 py-3.5">
                        {getPriorityBadge(req.priority)}
                      </td>

                      {/* Elapsed & SLA Warning */}
                      <td className="px-4 py-3.5 font-mono text-xs">
                        <div className="font-bold text-[var(--foreground)]">
                          {Math.floor(elapsedSeconds / 60)}m {elapsedSeconds % 60}s
                        </div>
                        {isUnacknowledged && (
                          <div className="text-[10px]">
                            {isLevel3Escalation ? (
                              <span className="text-rose-500 font-bold animate-pulse">🔴 SLA Breach</span>
                            ) : isLevel1Warning ? (
                              <span className="text-amber-500 font-bold animate-pulse">⚠️ SLA Warning</span>
                            ) : (
                              <span className="text-[var(--foreground)] opacity-50">
                                ⏱️ {Math.max(0, (isCritical ? 300 : 900) - elapsedSeconds)}s left
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Assigned Tech */}
                      <td className="px-4 py-3.5 text-xs">
                        {req.assignment?.staff ? (
                          <span className="text-hospital-blue font-bold">
                            {req.assignment.staff.firstName} {req.assignment.staff.lastName}
                          </span>
                        ) : (
                          <span className="text-[var(--foreground)] opacity-40 italic">Unassigned</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3.5">
                        {getStatusBadge(req.status)}
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          {/* Acknowledge Action */}
                          {isUnacknowledged && (
                            <button
                              type="button"
                              onClick={() => handleAcknowledge(req.id)}
                              className="px-2.5 py-1 text-[11px] font-black uppercase tracking-wider rounded-lg bg-hospital-blue hover:bg-blue-600 text-white transition-all shadow-md cursor-pointer"
                            >
                              Acknowledge
                            </button>
                          )}

                          {/* Complete scan Action */}
                          {(req.status === 'Accepted' || req.status === 'In Progress' || req.status === 'Processing') && (
                            <button
                              type="button"
                              onClick={() => handleComplete(req.id)}
                              className="px-2.5 py-1 text-[11px] font-black uppercase tracking-wider rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-md cursor-pointer"
                            >
                              Complete
                            </button>
                          )}

                          {/* Archive / Close Action */}
                          {isSupervisorOrAdmin && req.status === 'Completed' && (
                            <button
                              type="button"
                              onClick={() => handleClose(req.id)}
                              className="px-2.5 py-1 text-[11px] font-bold uppercase rounded-lg border border-[var(--glass-border)] text-[var(--foreground)] opacity-70 hover:opacity-100 transition-all cursor-pointer"
                            >
                              Close
                            </button>
                          )}

                          {/* Cancel Action */}
                          {isSupervisorOrAdmin && 
                            ['Created', 'Pending', 'Assigned', 'Sent', 'Accepted', 'In Progress', 'Processing', 'Escalated'].includes(req.status) && (
                            <button
                              type="button"
                              onClick={() => handleCancel(req.id)}
                              className="px-2 py-1 text-[11px] font-bold uppercase rounded-lg border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 transition-all cursor-pointer"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Response SLA Guidelines Footer */}
      <div className="clay-card p-6 rounded-2xl border border-[var(--glass-border)] shadow-xl relative overflow-hidden">
        <h3 className="text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-80 mb-3">
          Emergency Response Protocol & SLA Thresholds
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 font-mono text-xs">
          <div className="p-3.5 rounded-xl bg-[var(--background)]/60 border border-[var(--glass-border)] flex justify-between items-center">
            <span className="text-[var(--foreground)] opacity-70">Critical Level 1 Warning:</span>
            <span className="text-amber-400 font-bold">2.5 Minutes</span>
          </div>
          <div className="p-3.5 rounded-xl bg-[var(--background)]/60 border border-[var(--glass-border)] flex justify-between items-center">
            <span className="text-[var(--foreground)] opacity-70">Critical Level 3 Escalation:</span>
            <span className="text-rose-500 font-black">5.0 Minutes</span>
          </div>
          <div className="p-3.5 rounded-xl bg-[var(--background)]/60 border border-[var(--glass-border)] flex justify-between items-center">
            <span className="text-[var(--foreground)] opacity-70">Standard Urgency Escalation:</span>
            <span className="text-rose-400 font-bold">15.0 Minutes</span>
          </div>
        </div>
        <p className="text-[11px] text-[var(--foreground)] opacity-60 mt-3">
          If a Critical Trauma request is not acknowledged within 2.5 minutes, Level 1 warning fires. At 5.0 minutes, the case automatically escalates with visual SLA breach indicators.
        </p>
      </div>
    </div>
  );
}
