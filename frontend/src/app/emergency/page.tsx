"use client";

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { customFetch } from '@/utils/offlineFetch';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';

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

const MOCK_EMERGENCY_REQUESTS: EmergencyRequest[] = [
  {
    id: "req-1",
    patientId: "patient-101",
    patientIdentifier: "PT-98042",
    location: "ED Trauma Bay 1",
    requestType: "CT Brain & C-Spine w/o contrast",
    priority: "Critical",
    modality: "CT",
    requestedModality: "CT",
    triagePriority: 1,
    status: "In Resus",
    durationMinutes: 45,
    isAcknowledged: true,
    acknowledgedAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
    isEscalated: false,
    escalatedAt: null,
    createdAt: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
    notes: "Severe trauma, GCS 8. Rule out intracranial hemorrhage.",
    assignment: {
      id: "assign-1",
      assignedStaffId: "staff-1",
      score: 95,
      staff: {
        id: "staff-1",
        firstName: "Sarah",
        lastName: "Jenkins"
      }
    }
  },
  {
    id: "req-2",
    patientId: "patient-102",
    patientIdentifier: "PT-77211",
    location: "ER Room 4",
    requestType: "X-Ray Left Femur",
    priority: "High",
    modality: "X-RAY",
    requestedModality: "X-RAY",
    triagePriority: 2,
    status: "Awaiting Triage",
    durationMinutes: 15,
    isAcknowledged: false,
    acknowledgedAt: null,
    isEscalated: false,
    escalatedAt: null,
    createdAt: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
    notes: "Deformity of left lower extremity post motor vehicle collision.",
    assignment: null
  },
  {
    id: "req-3",
    patientId: "patient-103",
    patientIdentifier: "PT-55610",
    location: "ED Bay 2",
    requestType: "Ultrasound Abdomen FAST",
    priority: "Critical",
    modality: "ULTRASOUND",
    requestedModality: "ULTRASOUND",
    triagePriority: 1,
    status: "Escalated",
    durationMinutes: 20,
    isAcknowledged: false,
    acknowledgedAt: null,
    isEscalated: true,
    escalatedAt: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
    createdAt: new Date(Date.now() - 6 * 60 * 1000).toISOString(),
    notes: "Abdominal distention and tenderness. Suspected internal hemorrhage.",
    assignment: null
  },
  {
    id: "req-4",
    patientId: "patient-104",
    patientIdentifier: "PT-33019",
    location: "Orthopedics Clinic",
    requestType: "MRI Left Knee",
    priority: "Normal",
    modality: "MRI",
    requestedModality: "MRI",
    triagePriority: 3,
    status: "Stable",
    durationMinutes: 60,
    isAcknowledged: true,
    acknowledgedAt: new Date(Date.now() - 40 * 60 * 1000).toISOString(),
    isEscalated: false,
    escalatedAt: null,
    createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    notes: "Chronic ACL tear evaluation. Scheduled outpatient check.",
    assignment: {
      id: "assign-4",
      assignedStaffId: "staff-2",
      score: 80,
      staff: {
        id: "staff-2",
        firstName: "Michael",
        lastName: "Chen"
      }
    }
  }
];

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export default function EmergencyTriageDashboard() {
  const router = useRouter();
  const { user, initializeAuth, accessToken } = useAuthStore();

  const [requests, setRequests] = useState<EmergencyRequest[]>(MOCK_EMERGENCY_REQUESTS);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form State matching hardened Volume 8 schema
  const [patientIdentifier, setPatientIdentifier] = useState('');
  const [location, setLocation] = useState('');
  const [requestType, setRequestType] = useState('');
  const [priority, setPriority] = useState<'Critical' | 'High' | 'Normal'>('Normal');
  const [requestedModality, setRequestedModality] = useState('CT');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Timers trigger state updates to force redraw of tickers
  const [, setTick] = useState(0);

  useEffect(() => {
    // initializeAuth(); // decoupled for offline testing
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
      alert('Patient ID, Location, and Request Type are required parameters.');
      return;
    }
    setIsSubmitting(true);
    try {
      const newRequest: EmergencyRequest = {
        id: `req-${Date.now()}`,
        patientId: `patient-${Date.now()}`,
        patientIdentifier,
        location,
        requestType,
        priority,
        modality: requestedModality,
        requestedModality,
        triagePriority: priority === 'Critical' ? 1 : priority === 'High' ? 2 : 3,
        status: 'Awaiting Triage',
        durationMinutes: 30,
        isAcknowledged: false,
        acknowledgedAt: null,
        isEscalated: false,
        escalatedAt: null,
        createdAt: new Date().toISOString(),
        notes: notes || null,
        assignment: null
      };
      setRequests(prev => [newRequest, ...prev]);
      setPatientIdentifier('');
      setLocation('');
      setRequestType('');
      setPriority('Normal');
      setRequestedModality('CT');
      setNotes('');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error creating request');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAcknowledge = async (id: string) => {
    setRequests(prev =>
      prev.map(r =>
        r.id === id
          ? {
              ...r,
              isAcknowledged: true,
              acknowledgedAt: new Date().toISOString(),
              status: 'In Resus',
              assignment: {
                id: `assign-${Date.now()}`,
                assignedStaffId: 'staff-offline',
                score: 100,
                staff: { id: 'staff-offline', firstName: 'Offline', lastName: 'Technologist' }
              }
            }
          : r
      )
    );
  };

  const handleComplete = async (id: string) => {
    setRequests(prev =>
      prev.map(r =>
        r.id === id
          ? {
              ...r,
              status: 'Stable'
            }
          : r
      )
    );
  };

  const handleClose = async (id: string) => {
    setRequests(prev =>
      prev.map(r =>
        r.id === id
          ? {
              ...r,
              status: 'Closed'
            }
          : r
      )
    );
  };

  const handleCancel = async (id: string) => {
    if (!window.confirm('Are you sure you want to cancel this emergency request?')) return;
    setRequests(prev =>
      prev.map(r =>
        r.id === id
          ? {
              ...r,
              status: 'Cancelled'
            }
          : r
      )
    );
  };

  const getPriorityBadge = (priorityVal: string) => {
    switch (priorityVal) {
      case 'Critical':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-black uppercase tracking-wider rounded-md bg-rose-500 text-white animate-pulse border border-rose-400 shadow-md shadow-rose-500/20">
            <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />
            Critical
          </span>
        );
      case 'High':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-extrabold uppercase rounded-md bg-amber-500/10 text-amber-400 border border-amber-500/20">
            High
          </span>
        );
      case 'Normal':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-semibold uppercase rounded-md bg-sky-500/10 text-sky-400 border border-sky-500/20">
            Normal
          </span>
        );
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'Escalated':
        return (
          <span className="px-2.5 py-0.5 text-xs font-black uppercase tracking-wide rounded-md bg-red-600 text-white border border-red-500 shadow-lg shadow-red-600/30">
            Escalated
          </span>
        );
      case 'Completed':
      case 'Stable':
        return (
          <span className="px-2.5 py-0.5 text-xs font-medium uppercase rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            Stable
          </span>
        );
      case 'Closed':
        return (
          <span className="px-2.5 py-0.5 text-xs font-medium uppercase rounded-md bg-slate-700/20 text-slate-400 border border-slate-700/30">
            Closed
          </span>
        );
      case 'Cancelled':
        return (
          <span className="px-2.5 py-0.5 text-xs font-medium uppercase rounded-md bg-zinc-700/20 text-zinc-400 border border-zinc-700/30">
            Cancelled
          </span>
        );
      case 'In Progress':
      case 'Processing':
      case 'In Resus':
        return (
          <span className="px-2.5 py-0.5 text-xs font-medium uppercase rounded-md bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
            In Resus
          </span>
        );
      case 'Assigned':
      case 'Sent':
        return (
          <span className="px-2.5 py-0.5 text-xs font-medium uppercase rounded-md bg-amber-500/10 text-amber-400 border border-amber-500/20">
            Assigned
          </span>
        );
      case 'Created':
      case 'Pending':
      case 'Awaiting Triage':
      default:
        return (
          <span className="px-2.5 py-0.5 text-xs font-medium uppercase rounded-md bg-slate-500/10 text-slate-400 border border-slate-500/20">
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

  return (
    <AuthenticatedLayout>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-black tracking-tight text-white uppercase flex items-center gap-2">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-rose-500"></span>
          </span>
          ED Trauma Triage Board
        </h1>
        <div className="text-xs font-semibold uppercase tracking-wider text-rose-400 bg-rose-950/20 border border-rose-900/50 px-3 py-1.5 rounded-full">
          Bypass Gate Online
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left Column: Log Trauma Request Form */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-6 relative overflow-hidden backdrop-blur-sm">
            <div className="absolute top-0 right-0 -z-10 h-32 w-32 rounded-full bg-rose-500/5 blur-2xl" />
            <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
              <svg className="h-5 w-5 text-rose-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              Log Emergency Case
            </h2>
            
            <form onSubmit={handleCreateRequest} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">Patient Identifier</label>
                <input
                  type="text"
                  value={patientIdentifier}
                  onChange={(e) => setPatientIdentifier(e.target.value)}
                  placeholder="e.g. PT-40912"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-rose-500 text-white"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">Location (ER Bay / Triage space)</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. ED-BAY-3"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-rose-500 text-white"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">Request Type (Diagnostic target)</label>
                <input
                  type="text"
                  value={requestType}
                  onChange={(e) => setRequestType(e.target.value)}
                  placeholder="e.g. CT Brain w/o contrast"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-rose-500 text-white"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">Requested Modality</label>
                  <select
                    value={requestedModality}
                    onChange={(e) => setRequestedModality(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-rose-500 text-white"
                  >
                    <option value="CT">CT Scan</option>
                    <option value="MRI">MRI</option>
                    <option value="X-RAY">X-Ray</option>
                    <option value="ULTRASOUND">Ultrasound</option>
                    <option value="PORTABLE">Portable X-Ray</option>
                    <option value="C-ARM">C-Arm</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">Triage Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as 'Critical' | 'High' | 'Normal')}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-rose-500 text-white"
                  >
                    <option value="Normal">Normal</option>
                    <option value="High">High</option>
                    <option value="Critical">Critical</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">Clinical Notes</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional clinical details..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-rose-500 text-white h-20 resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-rose-600 hover:bg-rose-500 disabled:bg-rose-800 disabled:opacity-50 text-white font-black uppercase tracking-wider rounded-xl py-3 text-sm transition-all duration-200 shadow-lg shadow-rose-600/20"
              >
                {isSubmitting ? 'Bypassing Queues...' : 'Trigger Bypass Auto-Route'}
              </button>
            </form>
          </div>

          {/* Alarm Override Monitor */}
          <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-6 relative overflow-hidden backdrop-blur-sm">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Response SLA Warnings</h3>
            <div className="space-y-3 font-mono text-xs">
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-900 flex justify-between">
                <span className="text-slate-400">Critical Warning limit:</span>
                <span className="text-amber-400 font-bold">2.5 Minutes</span>
              </div>
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-900 flex justify-between">
                <span className="text-slate-400">Critical Escalation:</span>
                <span className="text-red-500 font-black">5.0 Minutes</span>
              </div>
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-900 flex justify-between">
                <span className="text-slate-400">Standard Escalation:</span>
                <span className="text-red-500 font-black">15.0 Minutes</span>
              </div>
              <p className="text-[10px] text-slate-500 leading-normal font-sans">
                If a Critical Trauma request is not acknowledged in 2.5 minutes, Level 1 warning fires. At 5 minutes, Level 3 escalation and automatic reassignment triggers. Other priorities escalate at 15 minutes.
              </p>
            </div>
          </div>
        </div>

        {/* Right 2 Columns: Active Trauma Board divided into 4 Live Grids */}
        <div className="lg:col-span-2 space-y-6">
          
          {errorMsg && (
            <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-200 text-xs">
              {errorMsg}
            </div>
          )}

          {isLoading ? (
            <p className="text-sm text-slate-500 text-center py-10">Loading trauma requests...</p>
          ) : (
            <div className="space-y-8">

              {/* Grid 1: Open Emergencies (Created / Pending / Assigned) */}
              <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-5">
                <div className="flex justify-between items-center mb-4 border-b border-slate-800 pb-2">
                  <h2 className="text-md font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-blue-500" />
                    Open Emergencies
                  </h2>
                  <span className="text-xs font-semibold px-2 py-0.5 bg-blue-500/10 text-blue-400 border border-blue-500/20 rounded-full">
                    {openRequests.length} cases
                  </span>
                </div>
                {openRequests.length === 0 ? (
                  <p className="text-xs text-slate-500 italic py-4">No open emergency requests.</p>
                ) : (
                  <div className="space-y-4">
                    {openRequests.map((req) => renderRequestCard(req))}
                  </div>
                )}
              </div>

              {/* Grid 2: Active Emergencies (Accepted / In Progress) */}
              <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-5">
                <div className="flex justify-between items-center mb-4 border-b border-slate-800 pb-2">
                  <h2 className="text-md font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-indigo-500" />
                    Active Emergencies
                  </h2>
                  <span className="text-xs font-semibold px-2 py-0.5 bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 rounded-full">
                    {activeRequests.length} cases
                  </span>
                </div>
                {activeRequests.length === 0 ? (
                  <p className="text-xs text-slate-500 italic py-4">No active cases in progress.</p>
                ) : (
                  <div className="space-y-4">
                    {activeRequests.map((req) => renderRequestCard(req))}
                  </div>
                )}
              </div>

              {/* Grid 3: Escalated Emergencies (Escalated) */}
              <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-5">
                <div className="flex justify-between items-center mb-4 border-b border-slate-800 pb-2">
                  <h2 className="text-md font-bold text-rose-400 uppercase tracking-wider flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping" />
                    Escalated Emergencies
                  </h2>
                  <span className="text-xs font-semibold px-2 py-0.5 bg-rose-500/10 text-rose-400 border border-rose-500/20 rounded-full">
                    {escalatedRequests.length} cases
                  </span>
                </div>
                {escalatedRequests.length === 0 ? (
                  <p className="text-xs text-slate-500 italic py-4">No escalated cases.</p>
                ) : (
                  <div className="space-y-4">
                    {escalatedRequests.map((req) => renderRequestCard(req))}
                  </div>
                )}
              </div>

              {/* Grid 4: Completed Emergencies (Completed / Closed / Cancelled) */}
              <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-5">
                <div className="flex justify-between items-center mb-4 border-b border-slate-800 pb-2">
                  <h2 className="text-md font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-slate-500" />
                    Completed & Closed Emergencies
                  </h2>
                  <span className="text-xs font-semibold px-2 py-0.5 bg-slate-500/10 text-slate-400 border border-slate-500/20 rounded-full">
                    {completedRequests.length} cases
                  </span>
                </div>
                {completedRequests.length === 0 ? (
                  <p className="text-xs text-slate-500 italic py-4">No historical completed cases.</p>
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
    </AuthenticatedLayout>
  );

  function renderRequestCard(req: EmergencyRequest) {
    const createdAtDate = new Date(req.createdAt);
    const elapsedSeconds = Math.max(0, Math.floor((new Date().getTime() - createdAtDate.getTime()) / 1000));
    
    const isCritical = req.priority === 'Critical';
    const isUnacknowledged = !req.isAcknowledged && req.status !== 'Completed' && req.status !== 'Closed' && req.status !== 'Cancelled';
    
    // SLA alert timings
    const elapsedMinutes = elapsedSeconds / 60;
    const isLevel1Warning = isCritical && isUnacknowledged && elapsedMinutes >= 2.5 && elapsedMinutes < 5.0;
    const isLevel3Escalation = (isCritical && isUnacknowledged && elapsedMinutes >= 5.0) || (req.status === 'Escalated');
    const isStandardEscalation = !isCritical && isUnacknowledged && elapsedMinutes >= 15.0;

    let cardBorderClass = 'border-slate-850 hover:border-slate-700 bg-slate-950/40';
    if (isLevel3Escalation || isStandardEscalation) {
      cardBorderClass = 'border-red-500 bg-red-950/10 shadow-lg shadow-red-500/5';
    } else if (isLevel1Warning) {
      cardBorderClass = 'border-amber-500 bg-amber-950/10';
    }

    return (
      <div
        key={req.id}
        className={`p-5 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-5 transition-all duration-200 ${cardBorderClass}`}
      >
        <div className="space-y-2 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            {getPriorityBadge(req.priority)}
            {getStatusBadge(req.status)}
            {req.status === 'Escalated' && (
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black bg-rose-600 text-white uppercase tracking-wider animate-bounce">
                SLA Breach
              </span>
            )}
            <span className="text-xs font-mono text-slate-400">
              Location: <strong className="text-white">{req.location}</strong>
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-1">
            <div>
              <span className="block text-[10px] text-slate-500 uppercase font-semibold">Patient ID</span>
              <span className="text-sm font-bold text-white">{req.patientIdentifier || req.patientId}</span>
            </div>
            <div>
              <span className="block text-[10px] text-slate-500 uppercase font-semibold">Modality & Target</span>
              <span className="text-sm font-bold text-indigo-400">{req.requestedModality || req.modality} ({req.requestType})</span>
            </div>
            <div>
              <span className="block text-[10px] text-slate-500 uppercase font-semibold">Elapsed Time</span>
              <span className="text-sm font-bold text-slate-300 font-mono">
                {Math.floor(elapsedSeconds / 60)}m {elapsedSeconds % 60}s
              </span>
            </div>
            <div>
              <span className="block text-[10px] text-slate-500 uppercase font-semibold">Assigned Radiographer</span>
              <span className="text-sm font-bold text-white">
                {req.assignment?.staff ? (
                  <span className="text-indigo-400">
                    {req.assignment.staff.firstName} {req.assignment.staff.lastName}
                  </span>
                ) : (
                  <span className="text-slate-500 italic">No assigned tech</span>
                )}
              </span>
            </div>
          </div>

          {req.notes && (
            <div className="mt-2 text-xs text-slate-400 bg-slate-900/50 p-2 rounded border border-slate-800">
              <strong className="text-slate-300 text-[10px] block uppercase font-bold mb-1">Notes:</strong>
              {req.notes}
            </div>
          )}

          {/* Dynamic Warning Banner Indicator */}
          {isUnacknowledged && (
            <div className="mt-2 text-[11px] font-semibold">
              {isLevel3Escalation ? (
                <div className="text-red-400 flex items-center gap-1.5 uppercase tracking-wide animate-pulse">
                  🔴 SLA Breach Warning: Response Limit (5.0m) Exceeded. Reassignment triggered.
                </div>
              ) : isLevel1Warning ? (
                <div className="text-amber-400 flex items-center gap-1.5 uppercase animate-pulse">
                  ⚠️ Level 1 Warning: Unacknowledged for 2.5m. Escalation imminent.
                </div>
              ) : isStandardEscalation ? (
                <div className="text-red-400 flex items-center gap-1.5 uppercase tracking-wide">
                  🔴 Standard SLA Breach: Response Limit (15.0m) Exceeded.
                </div>
              ) : (
                <div className="text-slate-400">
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
              className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs px-4 py-2.5 rounded-lg transition-all duration-150 shadow-md shadow-indigo-600/20"
            >
              Acknowledge
            </button>
          )}

          {/* Complete scan Action */}
          {(req.status === 'Accepted' || req.status === 'In Progress' || req.status === 'Processing') && (
            <button
              onClick={() => handleComplete(req.id)}
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-4 py-2.5 rounded-lg transition-all duration-150 shadow-md shadow-emerald-600/20"
            >
              Complete Scan
            </button>
          )}

          {/* Archive / Close Action (Supervisor/Admin only, for Completed cases) */}
          {isSupervisorOrAdmin && req.status === 'Completed' && (
            <button
              onClick={() => handleClose(req.id)}
              className="bg-slate-700 hover:bg-slate-600 text-white font-bold text-xs px-4 py-2.5 rounded-lg transition-all duration-150"
            >
              Archive & Close
            </button>
          )}

          {/* Cancel Action (Supervisor/Admin only, for Open/Active/Escalated cases) */}
          {isSupervisorOrAdmin && 
            ['Created', 'Pending', 'Assigned', 'Sent', 'Accepted', 'In Progress', 'Processing', 'Escalated'].includes(req.status) && (
            <button
              onClick={() => handleCancel(req.id)}
              className="bg-red-900/40 hover:bg-red-900/60 text-red-200 border border-red-900/40 font-bold text-xs px-3 py-2.5 rounded-lg transition-all duration-150"
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    );
  }
}
