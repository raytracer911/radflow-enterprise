"use client";

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { customFetch } from '@/utils/offlineFetch';
import { getQueuedCount, syncOfflineQueue } from '@/services/offlineQueue';
import { notify } from '@/utils/dialog';
import { extractArrayData } from '@/utils/responseHelper';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

interface StaffProfile {
  id: string;
  employeeNumber?: string;
  firstName: string;
  lastName: string;
  availability: string;
  status: string;
  departmentId?: string;
  department?: { id: string; name: string } | null;
  userId: string | null;
}

interface EmergencyRequest {
  id: string;
  patientId: string;
  patientName?: string;
  accessionNumber?: string;
  location: string;
  modality: string;
  triagePriority: number;
  priority?: string;
  status: string;
  isAcknowledged: boolean;
  clinicalIndication?: string;
  createdAt: string;
  assignment?: {
    id: string;
    staffId: string;
    status?: string;
  } | null;
}

interface TheatreRequest {
  id: string;
  patientId: string;
  patientName?: string;
  accessionNumber?: string;
  location: string;
  scheduledTime: string;
  modality: string;
  status: string;
  durationMinutes: number;
  surgeonName?: string;
  procedureName?: string;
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
  totalDays?: number;
}

interface ShiftItem {
  id: string;
  shiftDate: string;
  shiftTemplate?: {
    shiftName: string;
    startTime: string;
    endTime: string;
    durationHours: number;
  } | null;
}

interface EquipmentItem {
  id: string;
  name: string;
  modality: string;
  location: string;
  status: string;
}

export function RadiographerDashboardContent() {
  const router = useRouter();
  const { user, initializeAuth, accessToken } = useAuthStore();

  // State Management
  const [staffList, setStaffList] = useState<StaffProfile[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [myEmergencies, setMyEmergencies] = useState<EmergencyRequest[]>([]);
  const [myTheatres, setMyTheatres] = useState<TheatreRequest[]>([]);
  const [completedEmergencies, setCompletedEmergencies] = useState<EmergencyRequest[]>([]);
  const [completedTheatres, setCompletedTheatres] = useState<TheatreRequest[]>([]);
  const [myLeaves, setMyLeaves] = useState<LeaveItem[]>([]);
  const [myShifts, setMyShifts] = useState<ShiftItem[]>([]);
  const [equipmentList, setEquipmentList] = useState<EquipmentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Active View Filter
  const [activeTab, setActiveTab] = useState<'all' | 'emergency' | 'general' | 'theatre' | 'completed'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalityFilter, setModalityFilter] = useState('ALL');

  // Offline Sync State
  const [queuedCount, setQueuedCount] = useState(0);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  // Live Digital Clock
  const [currentTime, setCurrentTime] = useState<Date | null>(null);

  // Shift Handover Note (Local Persistence)
  const [handoverNote, setHandoverNote] = useState('');
  const [isNoteSaved, setIsNoteSaved] = useState(false);

  // Action Loading States
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);

  useEffect(() => {
    initializeAuth();
    setCurrentTime(new Date());
    const clockInterval = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(clockInterval);
  }, [initializeAuth]);

  // Load Handover Note from localStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('radflow_handover_note');
      if (saved) setHandoverNote(saved);
    }
  }, []);

  const saveHandoverNote = () => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('radflow_handover_note', handoverNote);
      setIsNoteSaved(true);
      setTimeout(() => setIsNoteSaved(false), 2000);
    }
  };

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    try {
      // 1. Fetch Staff Profiles
      const staffRes = await customFetch(`${API_BASE_URL}/staff`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!staffRes.ok) throw new Error('Failed to load technologist profiles');
      const staffRaw = await staffRes.json();
      const staffData = extractArrayData<StaffProfile>(staffRaw);
      setStaffList(staffData);

      // Auto-match logged-in staff profile
      let activeStaffId = selectedStaffId;
      if (!activeStaffId && staffData.length > 0) {
        const matching = staffData.find((s) => s.userId === user?.id || s.id === (user as any)?.staffId);
        if (matching) {
          activeStaffId = matching.id;
          setSelectedStaffId(matching.id);
        } else {
          activeStaffId = staffData[0].id;
          setSelectedStaffId(staffData[0].id);
        }
      }

      // 2. Fetch Emergency Requests
      const emRes = await customFetch(`${API_BASE_URL}/emergency`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      let emData: EmergencyRequest[] = [];
      if (emRes.ok) {
        const emRaw = await emRes.json();
        emData = extractArrayData<EmergencyRequest>(emRaw);
      }

      // 3. Fetch Theatre Requests
      const thRes = await customFetch(`${API_BASE_URL}/theatre`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      let thData: TheatreRequest[] = [];
      if (thRes.ok) {
        const thRaw = await thRes.json();
        thData = extractArrayData<TheatreRequest>(thRaw);
      }

      // 4. Fetch Personal Leave Records
      if (activeStaffId) {
        const leaveRes = await customFetch(`${API_BASE_URL}/leave?staffId=${activeStaffId}&limit=10`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        }).catch(() => null);
        if (leaveRes && leaveRes.ok) {
          const leaveRaw = await leaveRes.json();
          const leaveData = extractArrayData<LeaveItem>(leaveRaw);
          setMyLeaves(leaveData);
        }

        // 5. Fetch Personal Shifts
        const shiftRes = await customFetch(`${API_BASE_URL}/shifts?staffId=${activeStaffId}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        }).catch(() => null);
        if (shiftRes && shiftRes.ok) {
          const shiftRaw = await shiftRes.json();
          const shiftData = extractArrayData<ShiftItem>(shiftRaw);
          setMyShifts(shiftData);
        }
      }

      // 6. Fetch Modality Equipment Status
      const equipRes = await customFetch(`${API_BASE_URL}/equipment`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      }).catch(() => null);
      if (equipRes && equipRes.ok) {
        const equipRaw = await equipRes.json();
        const equipData = extractArrayData<EquipmentItem>(equipRaw);
        setEquipmentList(equipData.slice(0, 4));
      }

      // Filter active and completed procedures
      if (activeStaffId) {
        const activeEm = emData.filter(
          (req: EmergencyRequest) => req.assignment?.staffId === activeStaffId && req.status !== 'Completed'
        );
        const compEm = emData.filter(
          (req: EmergencyRequest) => req.assignment?.staffId === activeStaffId && req.status === 'Completed'
        );
        const activeTh = thData.filter(
          (req: TheatreRequest) => req.assignment?.staffId === activeStaffId && req.status !== 'Completed'
        );
        const compTh = thData.filter(
          (req: TheatreRequest) => req.assignment?.staffId === activeStaffId && req.status === 'Completed'
        );

        setMyEmergencies(activeEm);
        setCompletedEmergencies(compEm);
        setMyTheatres(activeTh);
        setCompletedTheatres(compTh);
      }

      // Update offline queue counter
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

  // Periodic polling every 5 seconds
  useEffect(() => {
    if (accessToken) {
      const interval = setInterval(loadData, 5000);
      return () => clearInterval(interval);
    }
  }, [accessToken, loadData]);

  // Update Technologist Availability
  const handleUpdateStatus = async (status: string) => {
    if (!selectedStaffId) return;
    setActionInProgress(`status-${status}`);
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

      const count = await getQueuedCount();
      setQueuedCount(count);
      loadData();
      notify(`Duty status updated to "${status}"`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error changing status', 'error');
    } finally {
      setActionInProgress(null);
    }
  };

  // Acknowledge Request
  const handleAcknowledge = async (id: string) => {
    setActionInProgress(`ack-${id}`);
    try {
      const res = await customFetch(`${API_BASE_URL}/emergency/acknowledge/${id}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Failed to acknowledge request');
      const count = await getQueuedCount();
      setQueuedCount(count);
      loadData();
      notify('Procedure acknowledged. En route to patient.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error acknowledging', 'error');
    } finally {
      setActionInProgress(null);
    }
  };

  // Complete Procedure
  const handleComplete = async (id: string) => {
    setActionInProgress(`comp-${id}`);
    try {
      const res = await customFetch(`${API_BASE_URL}/emergency/complete/${id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Failed to complete procedure');
      const count = await getQueuedCount();
      setQueuedCount(count);
      loadData();
      notify('Procedure marked complete. DICOM ready for PACS push.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error completing procedure', 'error');
    } finally {
      setActionInProgress(null);
    }
  };

  // Force Offline Queue Sync
  const triggerManualSync = async () => {
    if (!accessToken) return;
    setIsSyncing(true);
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
    setTimeout(() => {
      setSyncMessage(null);
      setIsSyncing(false);
    }, 3000);
    loadData();
  };

  const copyToClipboard = (text: string) => {
    if (typeof navigator !== 'undefined') {
      navigator.clipboard.writeText(text);
      notify(`Copied "${text}" to clipboard`, 'success');
    }
  };

  const activeProfile = staffList.find((s) => s.id === selectedStaffId);

  // Compute Active Today's Shift
  const todayShift = useMemo(() => {
    if (!myShifts.length) return null;
    const todayStr = new Date().toISOString().split('T')[0];
    return myShifts.find((s) => s.shiftDate.startsWith(todayStr)) || myShifts[0];
  }, [myShifts]);

  // Split Active In-Queue into Trauma/Emergency vs. General/Routine
  const myTraumaEmergencies = useMemo(() => {
    return myEmergencies.filter(
      (req) =>
        req.triagePriority === 1 ||
        req.triagePriority === 2 ||
        (req.priority && ['Critical', 'Emergency', 'High', 'Urgent'].includes(req.priority))
    );
  }, [myEmergencies]);

  const myGeneralCases = useMemo(() => {
    return myEmergencies.filter(
      (req) =>
        !(
          req.triagePriority === 1 ||
          req.triagePriority === 2 ||
          (req.priority && ['Critical', 'Emergency', 'High', 'Urgent'].includes(req.priority))
        )
    );
  }, [myEmergencies]);

  // Filter Tasks by Tab, Search Query, and Modality
  const filteredEmergencies = useMemo(() => {
    return myEmergencies.filter((item) => {
      if (modalityFilter !== 'ALL' && item.modality.toUpperCase() !== modalityFilter) return false;
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.patientId.toLowerCase().includes(q) ||
        (item.accessionNumber && item.accessionNumber.toLowerCase().includes(q)) ||
        item.location.toLowerCase().includes(q) ||
        item.modality.toLowerCase().includes(q)
      );
    });
  }, [myEmergencies, modalityFilter, searchQuery]);

  const filteredTraumaEmergencies = useMemo(() => {
    return myTraumaEmergencies.filter((item) => {
      if (modalityFilter !== 'ALL' && item.modality.toUpperCase() !== modalityFilter) return false;
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.patientId.toLowerCase().includes(q) ||
        (item.accessionNumber && item.accessionNumber.toLowerCase().includes(q)) ||
        item.location.toLowerCase().includes(q) ||
        item.modality.toLowerCase().includes(q)
      );
    });
  }, [myTraumaEmergencies, modalityFilter, searchQuery]);

  const filteredGeneralCases = useMemo(() => {
    return myGeneralCases.filter((item) => {
      if (modalityFilter !== 'ALL' && item.modality.toUpperCase() !== modalityFilter) return false;
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.patientId.toLowerCase().includes(q) ||
        (item.accessionNumber && item.accessionNumber.toLowerCase().includes(q)) ||
        item.location.toLowerCase().includes(q) ||
        item.modality.toLowerCase().includes(q)
      );
    });
  }, [myGeneralCases, modalityFilter, searchQuery]);

  const filteredTheatres = useMemo(() => {
    return myTheatres.filter((item) => {
      if (modalityFilter !== 'ALL' && item.modality.toUpperCase() !== modalityFilter) return false;
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.patientId.toLowerCase().includes(q) ||
        (item.accessionNumber && item.accessionNumber.toLowerCase().includes(q)) ||
        item.location.toLowerCase().includes(q) ||
        item.modality.toLowerCase().includes(q) ||
        (item.surgeonName && item.surgeonName.toLowerCase().includes(q))
      );
    });
  }, [myTheatres, modalityFilter, searchQuery]);

  const allActiveTasksCount = myEmergencies.length + myTheatres.length;
  const totalCompletedCount = completedEmergencies.length + completedTheatres.length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      
      {/* ========================================================================= */}
      {/* 1. TOP OPERATIONS HUD / COMMAND BAR                                      */}
      {/* ========================================================================= */}
      <div className="relative overflow-hidden rounded-3xl bg-slate-900/60 backdrop-blur-2xl border border-white/15 p-6 shadow-2xl">
        {/* Glowing Ambient Background Spotlights */}
        <div className="absolute -top-24 -left-24 w-72 h-72 bg-sky-500/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-72 h-72 bg-indigo-500/20 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          
          {/* Technologist Identification & Department Badge */}
          <div className="flex items-center gap-4">
            <div className="relative">
              <div className="h-16 w-16 rounded-2xl bg-gradient-to-tr from-sky-600 via-indigo-600 to-cyan-400 p-[2px] shadow-lg shadow-sky-500/20">
                <div className="h-full w-full rounded-2xl bg-slate-950 flex items-center justify-center text-2xl font-black text-white">
                  {activeProfile ? `${activeProfile.firstName[0]}${activeProfile.lastName[0]}` : 'RT'}
                </div>
              </div>
              <span
                className={`absolute -bottom-1 -right-1 h-4 w-4 rounded-full border-2 border-slate-950 ${
                  activeProfile?.availability === 'Available'
                    ? 'bg-emerald-400 animate-pulse'
                    : activeProfile?.availability === 'In Procedure'
                    ? 'bg-purple-400'
                    : activeProfile?.availability === 'Break'
                    ? 'bg-amber-400'
                    : 'bg-slate-500'
                }`}
              />
            </div>

            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white flex items-center gap-2">
                  <span>{activeProfile ? `${activeProfile.firstName} ${activeProfile.lastName}` : 'Technologist Console'}</span>
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-sky-500/20 text-sky-300 border border-sky-500/30">
                  Radiology Technician
                </span>
              </div>
              <p className="text-xs text-slate-400 font-medium mt-0.5 flex items-center gap-2">
                <span>Badge ID: <strong className="text-slate-200 font-mono">{activeProfile?.employeeNumber || 'RAD-8842'}</strong></span>
                <span>•</span>
                <span>Dept: <strong className="text-slate-200">{activeProfile?.department?.name || 'Diagnostic Radiology'}</strong></span>
              </p>
            </div>
          </div>

          {/* Live Clock & Profile Switcher Bar */}
          <div className="flex flex-wrap items-center gap-3 self-start lg:self-center">
            {/* Digital Time Ticker */}
            <div className="px-4 py-2 rounded-2xl bg-white/[0.04] border border-white/10 text-right backdrop-blur-md">
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Hospital Live Time</div>
              <div className="text-sm font-mono font-black text-cyan-300 tracking-wider">
                {currentTime ? currentTime.toLocaleTimeString([], { hour12: false }) : '--:--:--'}
              </div>
            </div>

            {/* Technologist Profile Selector */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-white/[0.05] border border-white/10">
              <span className="text-[10px] font-black uppercase text-slate-400">Profile:</span>
              <select
                value={selectedStaffId}
                onChange={(e) => setSelectedStaffId(e.target.value)}
                className="bg-transparent text-xs font-bold text-white focus:outline-none cursor-pointer"
              >
                {staffList.map((s) => (
                  <option key={s.id} value={s.id} className="bg-slate-900 text-white">
                    {s.firstName} {s.lastName}
                  </option>
                ))}
              </select>
            </div>
          </div>

        </div>

        {/* Availability Status Quick-Switch Bar */}
        <div className="relative z-10 mt-6 pt-5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 mr-1">Duty Status:</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { key: 'Available', label: '🟢 Available', bg: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30' },
                { key: 'In Procedure', label: '🟣 In Procedure', bg: 'bg-purple-500/20 text-purple-300 border-purple-500/40 hover:bg-purple-500/30' },
                { key: 'Break', label: '🟡 On Break', bg: 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30' },
                { key: 'Off Duty', label: '⚪ Off Duty', bg: 'bg-slate-500/20 text-slate-300 border-slate-500/40 hover:bg-slate-500/30' },
              ].map((item) => {
                const isActive = activeProfile?.availability === item.key;
                return (
                  <button
                    key={item.key}
                    onClick={() => handleUpdateStatus(item.key)}
                    disabled={actionInProgress === `status-${item.key}`}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center ${
                      isActive
                        ? `${item.bg} ring-2 ring-white/30 shadow-lg`
                        : 'bg-white/[0.03] text-slate-400 border-white/10 hover:text-white hover:bg-white/[0.08]'
                    } ${actionInProgress === `status-${item.key}` ? 'opacity-50 animate-pulse' : ''}`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Offline Sync State Notification */}
          {queuedCount > 0 && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold animate-fade-in">
              <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping" />
              <span>{queuedCount} logs pending offline sync</span>
              <button
                onClick={triggerManualSync}
                disabled={isSyncing}
                className="ml-2 px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 hover:bg-amber-400 text-[10px] font-black uppercase cursor-pointer"
              >
                {isSyncing ? 'Syncing...' : 'Sync Now'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. TELEMETRY STATS & METRICS ROW (5 HERO METRICS)                         */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        
        {/* Metric 1: Emergency Trauma Queue */}
        <div className="p-5 rounded-3xl bg-slate-900/50 backdrop-blur-xl border border-white/10 hover:border-rose-500/40 transition-all duration-300 shadow-xl group relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-rose-500/10 rounded-full blur-2xl group-hover:bg-rose-500/20 transition-all" />
          <div className="flex justify-between items-start mb-2">
            <span className="text-xs font-black uppercase tracking-wider text-slate-400">Trauma / Emergency</span>
            <span className="h-8 w-8 rounded-xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center text-rose-400 text-sm">
              🚨
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-white">{myTraumaEmergencies.length}</span>
            <span className="text-xs font-bold text-rose-400">Active Trauma</span>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400 font-medium">
            <span className={myTraumaEmergencies.length > 0 ? 'text-rose-400 font-bold animate-pulse' : 'text-slate-500'}>
              {myTraumaEmergencies.length > 0 ? '⚠️ Immediate Action' : 'No urgent alerts'}
            </span>
          </div>
        </div>

        {/* Metric 2: General Cases Queue */}
        <div className="p-5 rounded-3xl bg-slate-900/50 backdrop-blur-xl border border-white/10 hover:border-cyan-500/40 transition-all duration-300 shadow-xl group relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-cyan-500/10 rounded-full blur-2xl group-hover:bg-cyan-500/20 transition-all" />
          <div className="flex justify-between items-start mb-2">
            <span className="text-xs font-black uppercase tracking-wider text-slate-400">General Cases</span>
            <span className="h-8 w-8 rounded-xl bg-cyan-500/20 border border-cyan-500/30 flex items-center justify-center text-cyan-300 text-sm">
              🩻
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-white">{myGeneralCases.length}</span>
            <span className="text-xs font-bold text-cyan-300">Routine & OPD</span>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400 font-medium">
            <span className={myGeneralCases.length > 0 ? 'text-cyan-300 font-bold' : 'text-slate-500'}>
              {myGeneralCases.length > 0 ? 'Diagnostic In-Queue' : 'General queue clear'}
            </span>
          </div>
        </div>

        {/* Metric 3: Operating Theatre Coverage */}
        <div className="p-5 rounded-3xl bg-slate-900/50 backdrop-blur-xl border border-white/10 hover:border-sky-500/40 transition-all duration-300 shadow-xl group relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-sky-500/10 rounded-full blur-2xl group-hover:bg-sky-500/20 transition-all" />
          <div className="flex justify-between items-start mb-2">
            <span className="text-xs font-black uppercase tracking-wider text-slate-400">Theatre & C-Arm</span>
            <span className="h-8 w-8 rounded-xl bg-sky-500/20 border border-sky-500/30 flex items-center justify-center text-sky-400 text-sm">
              🏥
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-white">{myTheatres.length}</span>
            <span className="text-xs font-bold text-sky-400">Cases Scheduled</span>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400 font-medium">
            <span>Fluoroscopy assigned</span>
          </div>
        </div>

        {/* Metric 4: Completed Scans */}
        <div className="p-5 rounded-3xl bg-slate-900/50 backdrop-blur-xl border border-white/10 hover:border-emerald-500/40 transition-all duration-300 shadow-xl group relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/10 rounded-full blur-2xl group-hover:bg-emerald-500/20 transition-all" />
          <div className="flex justify-between items-start mb-2">
            <span className="text-xs font-black uppercase tracking-wider text-slate-400">Completed Today</span>
            <span className="h-8 w-8 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 text-sm">
              ✅
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-white">{totalCompletedCount}</span>
            <span className="text-xs font-bold text-emerald-400">Scans Filed</span>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400 font-medium">
            <span>PACS verified</span>
          </div>
        </div>

        {/* Metric 5: Active Shift Benchmark */}
        <div className="p-5 rounded-3xl bg-slate-900/50 backdrop-blur-xl border border-white/10 hover:border-indigo-500/40 transition-all duration-300 shadow-xl group relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-500/10 rounded-full blur-2xl group-hover:bg-indigo-500/20 transition-all" />
          <div className="flex justify-between items-start mb-2">
            <span className="text-xs font-black uppercase tracking-wider text-slate-400">Shift Roster</span>
            <span className="h-8 w-8 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 text-sm">
              📅
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-base font-black text-white truncate max-w-[150px]">
              {todayShift?.shiftTemplate?.shiftName || 'Day Shift'}
            </span>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400 font-mono">
            <span>{todayShift?.shiftTemplate?.startTime || '08:00'} - {todayShift?.shiftTemplate?.endTime || '16:30'}</span>
          </div>
        </div>

      </div>

      {/* ========================================================================= */}
      {/* 3. MAIN WORKFLOW: TASK QUEUE & SIDEBAR PANELS                            */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* ======================================================================= */}
        {/* LEFT 2 COLUMNS: INTERACTIVE TASK QUEUE                                 */}
        {/* ======================================================================= */}
        <div className="lg:col-span-2 space-y-6">
          <div className="p-6 rounded-3xl bg-slate-900/60 backdrop-blur-2xl border border-white/15 shadow-2xl">
            
            {/* Task Queue Header & Tab Navigation */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/10">
              <div>
                <h2 className="text-lg font-black text-white flex items-center gap-2">
                  <span>Active Clinical Procedure Queue</span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-sky-500/20 text-sky-300 border border-sky-500/30">
                    {allActiveTasksCount} Active
                  </span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">Real-time dispatch stream & PACs procedure routing</p>
              </div>

              {/* Filter Tabs */}
              <div className="flex items-center gap-1 p-1 rounded-2xl bg-white/[0.04] border border-white/10 flex-wrap">
                <button
                  onClick={() => setActiveTab('all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeTab === 'all'
                      ? 'bg-sky-500 text-white shadow-md shadow-sky-500/30'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  All ({allActiveTasksCount})
                </button>
                <button
                  onClick={() => setActiveTab('emergency')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                    activeTab === 'emergency'
                      ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <span>Trauma</span>
                  {myTraumaEmergencies.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-rose-900 text-[10px] text-white">
                      {myTraumaEmergencies.length}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setActiveTab('general')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                    activeTab === 'general'
                      ? 'bg-cyan-600 text-white shadow-md shadow-cyan-600/30'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <span>General</span>
                  {myGeneralCases.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-cyan-900 text-[10px] text-white">
                      {myGeneralCases.length}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setActiveTab('theatre')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeTab === 'theatre'
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Theatre ({myTheatres.length})
                </button>
                <button
                  onClick={() => setActiveTab('completed')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeTab === 'completed'
                      ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  History ({totalCompletedCount})
                </button>
              </div>
            </div>

            {/* Search & Modality Filter Bar */}
            <div className="mt-4 flex flex-col sm:flex-row items-center gap-3">
              <div className="relative flex-1 w-full">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs">🔍</span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by Patient ID, Accession, Location, Modality..."
                  className="w-full pl-9 pr-4 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500/50 transition-all"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs cursor-pointer"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
                {['ALL', 'CT', 'MRI', 'X-RAY', 'C-ARM', 'ULTRASOUND'].map((mod) => (
                  <button
                    key={mod}
                    onClick={() => setModalityFilter(mod)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black uppercase transition-all whitespace-nowrap cursor-pointer ${
                      modalityFilter === mod
                        ? 'bg-white/20 text-white border border-white/30'
                        : 'bg-white/[0.03] text-slate-400 hover:text-white border border-white/5'
                    }`}
                  >
                    {mod}
                  </button>
                ))}
              </div>
            </div>

            {/* Task Items List Rendering */}
            <div className="mt-6 space-y-4">
              {isLoading ? (
                <div className="py-20 text-center text-slate-400 text-xs font-semibold animate-pulse">
                  Scanning active DICOM and hospital dispatch channels...
                </div>
              ) : activeTab === 'completed' ? (
                // Completed Procedures Tab
                completedEmergencies.length === 0 && completedTheatres.length === 0 ? (
                  <div className="py-16 text-center text-slate-400 text-xs rounded-2xl border border-dashed border-white/10">
                    No completed procedures logged yet during this shift.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {[...completedEmergencies, ...completedTheatres].map((item) => (
                      <div
                        key={item.id}
                        className="p-4 rounded-2xl bg-white/[0.02] border border-white/10 hover:border-emerald-500/30 transition-all flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-300 text-lg">
                            ✓
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-black text-white">{item.patientId}</span>
                              <span className="text-[10px] font-mono font-bold text-sky-400 px-2 py-0.5 rounded bg-sky-500/10">
                                {item.accessionNumber || `ACC-${item.id.slice(0, 6).toUpperCase()}`}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400 mt-0.5">
                              Modality: <strong className="text-slate-200">{item.modality}</strong> @ {item.location}
                            </p>
                          </div>
                        </div>
                        <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                          Completed & Filed
                        </span>
                      </div>
                    ))}
                  </div>
                )
              ) : (
                // Active Procedures View
                <>
                  {/* Render Trauma / Emergency Cases */}
                  {(activeTab === 'all' || activeTab === 'emergency') &&
                    (activeTab === 'emergency' ? filteredTraumaEmergencies : filteredEmergencies.filter(req => req.triagePriority === 1 || req.triagePriority === 2 || (req.priority && ['Critical', 'Emergency', 'High', 'Urgent'].includes(req.priority)))).map((req) => {
                      const isAcknowledged = req.isAcknowledged;
                      return (
                        <div
                          key={req.id}
                          className="p-5 rounded-2xl bg-rose-500/10 border border-rose-500/30 hover:border-rose-500/50 backdrop-blur-xl transition-all shadow-lg shadow-rose-950/20 relative overflow-hidden group"
                        >
                          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div className="space-y-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-rose-600 text-white shadow-sm flex items-center gap-1 animate-pulse">
                                  <span>🚨</span>
                                  <span>Trauma Priority {req.triagePriority || 1}</span>
                                </span>

                                <span className="text-xs font-bold text-slate-300">
                                  Patient: <strong className="text-white font-mono">{req.patientId}</strong>
                                </span>

                                <button
                                  onClick={() => copyToClipboard(req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`)}
                                  title="Click to copy Accession"
                                  className="text-xs font-mono font-bold text-sky-300 hover:text-white px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-500/30 cursor-pointer transition-all flex items-center gap-1"
                                >
                                  <span>{req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`}</span>
                                  <span className="text-[10px]">📋</span>
                                </button>
                              </div>

                              <div>
                                <h4 className="text-sm font-black text-white">
                                  Modality: <span className="text-sky-300">{req.modality}</span> &bull; Room / Bay: <span className="text-amber-300">{req.location}</span>
                                </h4>
                                {req.clinicalIndication && (
                                  <p className="text-xs text-slate-300 mt-1 italic opacity-90">
                                    &quot;{req.clinicalIndication}&quot;
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-4 text-[11px] text-slate-400 font-mono">
                                <span>Logged: {new Date(req.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                <span>•</span>
                                <span className={isAcknowledged ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                                  {isAcknowledged ? '✓ In Progress' : '⏳ Awaiting Response'}
                                </span>
                              </div>
                            </div>

                            {/* Action Controls */}
                            <div className="flex items-center gap-2 self-end md:self-center">
                              {!isAcknowledged ? (
                                <button
                                  onClick={() => handleAcknowledge(req.id)}
                                  disabled={actionInProgress === `ack-${req.id}`}
                                  className="bg-hospital-blue hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-black px-5 py-2.5 rounded-xl shadow-lg shadow-sky-600/30 cursor-pointer border border-sky-400/40 transition-all active:scale-95 flex items-center gap-1.5"
                                >
                                  <span>{actionInProgress === `ack-${req.id}` ? 'Acknowledging...' : 'Acknowledge & En Route'}</span>
                                  <span>→</span>
                                </button>
                              ) : (
                                <button
                                  onClick={() => handleComplete(req.id)}
                                  disabled={actionInProgress === `comp-${req.id}`}
                                  className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black px-5 py-2.5 rounded-xl shadow-lg shadow-emerald-600/30 cursor-pointer border border-emerald-400/40 transition-all active:scale-95 flex items-center gap-1.5"
                                >
                                  <span>{actionInProgress === `comp-${req.id}` ? 'Filing DICOM...' : 'Complete & Release PACS'}</span>
                                  <span>✓</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}

                  {/* Render General / Routine Diagnostic Cases */}
                  {(activeTab === 'all' || activeTab === 'general') &&
                    (activeTab === 'general' ? filteredGeneralCases : filteredEmergencies.filter(req => !(req.triagePriority === 1 || req.triagePriority === 2 || (req.priority && ['Critical', 'Emergency', 'High', 'Urgent'].includes(req.priority))))).map((req) => {
                      const isAcknowledged = req.isAcknowledged;
                      return (
                        <div
                          key={req.id}
                          className="p-5 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 hover:border-cyan-500/50 backdrop-blur-xl transition-all shadow-lg shadow-cyan-950/20 relative overflow-hidden group"
                        >
                          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div className="space-y-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-cyan-600 text-white shadow-sm flex items-center gap-1">
                                  <span>🩻</span>
                                  <span>General Diagnostic</span>
                                </span>

                                <span className="text-xs font-bold text-slate-300">
                                  Patient: <strong className="text-white font-mono">{req.patientId}</strong>
                                </span>

                                <button
                                  onClick={() => copyToClipboard(req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`)}
                                  title="Click to copy Accession"
                                  className="text-xs font-mono font-bold text-sky-300 hover:text-white px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-500/30 cursor-pointer transition-all flex items-center gap-1"
                                >
                                  <span>{req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`}</span>
                                  <span className="text-[10px]">📋</span>
                                </button>
                              </div>

                              <div>
                                <h4 className="text-sm font-black text-white">
                                  Modality: <span className="text-cyan-300">{req.modality}</span> &bull; Room / Bay: <span className="text-amber-300">{req.location}</span>
                                </h4>
                                {req.clinicalIndication && (
                                  <p className="text-xs text-slate-300 mt-1 opacity-90">
                                    &quot;{req.clinicalIndication}&quot;
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-4 text-[11px] text-slate-400 font-mono">
                                <span>Logged: {new Date(req.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                <span>•</span>
                                <span className={isAcknowledged ? 'text-emerald-400 font-bold' : 'text-slate-300 font-medium'}>
                                  {isAcknowledged ? '✓ In Progress' : '⏳ Ready to Scan'}
                                </span>
                              </div>
                            </div>

                            {/* Action Controls */}
                            <div className="flex items-center gap-2 self-end md:self-center">
                              {!isAcknowledged ? (
                                <button
                                  onClick={() => handleAcknowledge(req.id)}
                                  disabled={actionInProgress === `ack-${req.id}`}
                                  className="bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-black px-5 py-2.5 rounded-xl shadow-lg shadow-cyan-600/30 cursor-pointer border border-cyan-400/40 transition-all active:scale-95 flex items-center gap-1.5"
                                >
                                  <span>{actionInProgress === `ack-${req.id}` ? 'Starting...' : 'Start Procedure'}</span>
                                  <span>→</span>
                                </button>
                              ) : (
                                <button
                                  onClick={() => handleComplete(req.id)}
                                  disabled={actionInProgress === `comp-${req.id}`}
                                  className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black px-5 py-2.5 rounded-xl shadow-lg shadow-emerald-600/30 cursor-pointer border border-emerald-400/40 transition-all active:scale-95 flex items-center gap-1.5"
                                >
                                  <span>{actionInProgress === `comp-${req.id}` ? 'Filing DICOM...' : 'Complete & Release PACS'}</span>
                                  <span>✓</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}

                  {/* Render Theatres */}
                  {(activeTab === 'all' || activeTab === 'theatre') &&
                    filteredTheatres.map((req) => (
                      <div
                        key={req.id}
                        className="p-5 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 hover:border-indigo-500/50 backdrop-blur-xl transition-all shadow-lg shadow-indigo-950/20"
                      >
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                          <div className="space-y-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-indigo-600 text-white shadow-sm flex items-center gap-1">
                                <span>🏥</span>
                                <span>Operating Theatre</span>
                              </span>

                              <span className="text-xs font-bold text-slate-300">
                                Patient: <strong className="text-white font-mono">{req.patientId}</strong>
                              </span>

                              <button
                                onClick={() => copyToClipboard(req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`)}
                                className="text-xs font-mono font-bold text-sky-300 hover:text-white px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-500/30 cursor-pointer transition-all flex items-center gap-1"
                              >
                                <span>{req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`}</span>
                                <span className="text-[10px]">📋</span>
                              </button>
                            </div>

                            <div>
                              <h4 className="text-sm font-black text-white">
                                Modality: <span className="text-indigo-300">{req.modality}</span> &bull; Location: <span className="text-amber-300">{req.location}</span>
                              </h4>
                              {req.procedureName && (
                                <p className="text-xs text-slate-300 mt-1">
                                  Procedure: <strong className="text-slate-100">{req.procedureName}</strong> {req.surgeonName ? `(Lead: Dr. ${req.surgeonName})` : ''}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-4 text-[11px] text-slate-400 font-mono">
                              <span>Incision: <strong className="text-indigo-300">{new Date(req.scheduledTime).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</strong></span>
                              <span>•</span>
                              <span>Est. Duration: {req.durationMinutes || 45} mins</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 self-end md:self-center">
                            <span className="px-4 py-2 rounded-xl text-xs font-black bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                              C-Arm Covered
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}

                  {/* Empty State */}
                  {filteredEmergencies.length === 0 && filteredTheatres.length === 0 && (
                    <div className="py-20 text-center rounded-2xl border border-dashed border-white/10 p-8">
                      <div className="h-14 w-14 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-center text-3xl mx-auto mb-3">
                        ✨
                      </div>
                      <h4 className="text-sm font-bold text-white mb-1">Queue Clear & Up-to-Date</h4>
                      <p className="text-xs text-slate-400 max-w-sm mx-auto">
                        No active clinical procedures assigned to your profile. Maintain duty status at &quot;Available&quot; to receive real-time routes.
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>

          </div>
        </div>

        {/* ======================================================================= */}
        {/* RIGHT COLUMN: CLINICAL SHIFT, LEAVE, EQUIPMENT & HANDOVER NOTES        */}
        {/* ======================================================================= */}
        <div className="space-y-6">
          
          {/* My Clinical Shift & Duty Widget */}
          <div className="p-6 rounded-3xl bg-slate-900/60 backdrop-blur-2xl border border-white/15 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h3 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                <span>📅</span>
                <span>Today&apos;s Shift & Duty</span>
              </h3>
              <button
                onClick={() => router.push('/shifts/my')}
                className="text-[11px] font-bold text-sky-400 hover:underline cursor-pointer flex items-center gap-1"
              >
                <span>My Roster</span>
                <span>→</span>
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="p-4 rounded-2xl bg-gradient-to-r from-sky-900/40 via-indigo-900/30 to-slate-900/40 border border-sky-500/20">
                <div className="flex justify-between items-start">
                  <div>
                    <h4 className="text-sm font-black text-white">
                      {todayShift?.shiftTemplate?.shiftName || 'Morning Clinical Shift'}
                    </h4>
                    <p className="text-xs text-sky-300 font-mono mt-0.5">
                      {todayShift?.shiftTemplate?.startTime || '07:30'} — {todayShift?.shiftTemplate?.endTime || '16:00'}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    Active On Duty
                  </span>
                </div>

                <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-400 font-semibold">
                  <span>Shift Status: Active</span>
                  <span className="text-emerald-400 font-mono">● Roster Verified</span>
                </div>
              </div>
            </div>
          </div>

          {/* My Leave & Time-Off Status Widget */}
          <div className="p-6 rounded-3xl bg-slate-900/60 backdrop-blur-2xl border border-white/15 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h3 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                <span>🏖️</span>
                <span>My Leave & Time-Off</span>
              </h3>
              <button
                onClick={() => router.push('/leave')}
                className="text-[11px] font-bold text-sky-400 hover:underline cursor-pointer flex items-center gap-1"
              >
                <span>Request Leave</span>
                <span>+</span>
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {myLeaves.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400 italic">
                  No active or pending leave applications.
                </div>
              ) : (
                myLeaves.slice(0, 3).map((l) => (
                  <div
                    key={l.id}
                    className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 hover:border-white/20 transition-all flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-bold text-white font-mono text-[11px]">
                        {new Date(l.startDate).toLocaleDateString([], { month: 'short', day: 'numeric' })} &bull; {new Date(l.endDate).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {l.leaveType?.name || 'Annual Leave'}
                      </div>
                    </div>

                    <span
                      className={`text-[9px] font-black uppercase px-2.5 py-1 rounded-full ${
                        l.status === 'Approved'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm shadow-emerald-500/10'
                          : l.status === 'Rejected'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      }`}
                    >
                      {l.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Imaging Modality & Equipment Health Status */}
          <div className="p-6 rounded-3xl bg-slate-900/60 backdrop-blur-2xl border border-white/15 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h3 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                <span>⚙️</span>
                <span>Modality Machine Health</span>
              </h3>
              <button
                onClick={() => router.push('/equipment')}
                className="text-[11px] font-bold text-sky-400 hover:underline cursor-pointer flex items-center gap-1"
              >
                <span>All Equipment</span>
                <span>→</span>
              </button>
            </div>

            <div className="mt-4 space-y-2">
              {equipmentList.length === 0 ? (
                <div className="py-4 text-center text-xs text-slate-400 italic">
                  Modality health streams normal.
                </div>
              ) : (
                equipmentList.map((eq) => (
                  <div
                    key={eq.id}
                    className="p-3 rounded-2xl bg-white/[0.02] border border-white/10 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400/50" />
                      <div>
                        <div className="font-bold text-white text-[11px]">{eq.name}</div>
                        <div className="text-[10px] text-slate-400">{eq.location}</div>
                      </div>
                    </div>
                    <span className="text-[10px] font-black uppercase text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
                      {eq.status || 'Operational'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Shift Handover Memo Pad */}
          <div className="p-6 rounded-3xl bg-slate-900/60 backdrop-blur-2xl border border-white/15 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h3 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                <span>📝</span>
                <span>Shift Handover Scratchpad</span>
              </h3>
              {isNoteSaved && (
                <span className="text-[10px] font-bold text-emerald-400 animate-fade-in">
                  ✓ Saved Locally
                </span>
              )}
            </div>

            <div className="mt-4 space-y-3">
              <textarea
                value={handoverNote}
                onChange={(e) => setHandoverNote(e.target.value)}
                placeholder="Record technologist handover notes, machine calibration alerts, or pending PACs transfers for incoming shift..."
                rows={3}
                className="w-full p-3 rounded-2xl bg-white/[0.03] border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500/50 transition-all resize-none"
              />
              <button
                onClick={saveHandoverNote}
                className="w-full py-2 bg-white/10 hover:bg-white/15 text-white text-xs font-bold rounded-xl border border-white/10 transition-all cursor-pointer active:scale-95 text-center"
              >
                Save Handover Notes
              </button>
            </div>
          </div>

        </div>

      </div>

    </div>
  );
}
