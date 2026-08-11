"use client";

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { customFetch } from '@/utils/offlineFetch';
import { getQueuedCount, syncOfflineQueue } from '@/services/offlineQueue';
import { notify } from '@/utils/dialog';
import { extractArrayData } from '@/utils/responseHelper';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

// Helper to normalize modality strings for exact and cross-system matching
const normalizeModality = (m?: string): string => {
  const upper = (m || '').toUpperCase().trim();
  if (!upper) return '';
  if (upper === 'XR' || upper === 'XRAY' || upper === 'X-RAY' || upper.includes('GENERAL X-RAY') || upper === 'GENERAL_X_RAY') return 'X-RAY';
  if (upper === 'CT' || upper.includes('COMPUTED TOMOGRAPHY')) return 'CT';
  if (upper === 'MRI' || upper.includes('MAGNETIC RESONANCE')) return 'MRI';
  if (upper === 'US' || upper === 'ULTRASOUND') return 'ULTRASOUND';
  if (upper === 'C-ARM' || upper === 'CARM' || upper === 'THEATRE' || upper.includes('SURGICAL')) return 'C-ARM';
  if (upper === 'PORTABLE' || upper.includes('MOBILE')) return 'PORTABLE';
  if (upper === 'MG' || upper === 'MAMMOGRAPHY') return 'MAMMOGRAPHY';
  return upper;
};

interface StaffQualificationItem {
  id?: string;
  qualificationId?: string;
  qualification?: {
    id?: string;
    name?: string;
    code?: string;
  } | null;
}

interface StaffProfile {
  id: string;
  employeeNumber?: string;
  firstName: string;
  lastName: string;
  availability: string;
  status: string;
  designation?: string;
  departmentId?: string;
  department?: { id: string; name: string } | null;
  staffQualifications?: StaffQualificationItem[];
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

  // Extract the logged-in staff profile
  const activeProfile = useMemo(() => {
    if (!staffList.length) return null;
    return staffList.find((s) => s.id === selectedStaffId) || staffList[0];
  }, [staffList, selectedStaffId]);

  // Compute Modality Competencies / Qualifications for the active user
  const userAssignedModalities = useMemo<string[]>(() => {
    if (!activeProfile) return [];
    
    // 1. Extract from relational staffQualifications
    const quals = activeProfile.staffQualifications || [];
    const fromQuals = quals
      .map((sq) => normalizeModality(sq.qualification?.code || sq.qualification?.name))
      .filter(Boolean);

    // 2. Extract from staff designation if present (e.g. "CT Technologist", "MRI Specialist")
    const fromDesignation: string[] = [];
    if (activeProfile.designation) {
      const d = activeProfile.designation.toUpperCase();
      if (d.includes('CT')) fromDesignation.push('CT');
      if (d.includes('MRI')) fromDesignation.push('MRI');
      if (d.includes('X-RAY') || d.includes('XR') || d.includes('GENERAL')) fromDesignation.push('X-RAY');
      if (d.includes('C-ARM') || d.includes('THEATRE') || d.includes('SURGICAL')) fromDesignation.push('C-ARM');
      if (d.includes('ULTRASOUND') || d.includes('SONO') || d.includes('US')) fromDesignation.push('ULTRASOUND');
      if (d.includes('MAMMO')) fromDesignation.push('MAMMOGRAPHY');
    }

    const merged = Array.from(new Set([...fromQuals, ...fromDesignation]));
    return merged;
  }, [activeProfile]);

  // Check if a modality matches the user's assigned qualifications
  const isModalityAllowedForUser = useCallback(
    (modalityName?: string): boolean => {
      // If user has defined modality qualifications, strictly allow ONLY those modalities
      if (userAssignedModalities.length > 0) {
        const norm = normalizeModality(modalityName);
        return userAssignedModalities.includes(norm);
      }
      // If no qualifications entered at all in the database, allow all by default so user is not blocked
      return true;
    },
    [userAssignedModalities]
  );

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    try {
      // 1. Fetch Staff Profiles with qualifications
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
        setEquipmentList(equipData);
      }

      // Filter active and completed procedures strictly by Staff ID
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

  // Compute Active Today's Shift
  const todayShift = useMemo(() => {
    if (!myShifts.length) return null;
    const todayStr = new Date().toISOString().split('T')[0];
    return myShifts.find((s) => s.shiftDate.startsWith(todayStr)) || myShifts[0];
  }, [myShifts]);

  // Modality-Specific Filtered Task Sets
  const modalityFilteredEmergencies = useMemo(() => {
    return myEmergencies.filter((req) => isModalityAllowedForUser(req.modality));
  }, [myEmergencies, isModalityAllowedForUser]);

  const modalityFilteredCompletedEmergencies = useMemo(() => {
    return completedEmergencies.filter((req) => isModalityAllowedForUser(req.modality));
  }, [completedEmergencies, isModalityAllowedForUser]);

  const modalityFilteredTheatres = useMemo(() => {
    // Only show surgical / theatre cases if user is assigned to C-Arm / Theatre / X-Ray or the case modality
    const canDoTheatre =
      userAssignedModalities.length === 0 ||
      userAssignedModalities.includes('C-ARM') ||
      userAssignedModalities.includes('THEATRE') ||
      userAssignedModalities.includes('X-RAY');

    if (!canDoTheatre) return [];
    return myTheatres.filter((req) => isModalityAllowedForUser(req.modality || 'C-ARM'));
  }, [myTheatres, userAssignedModalities, isModalityAllowedForUser]);

  const modalityFilteredCompletedTheatres = useMemo(() => {
    const canDoTheatre =
      userAssignedModalities.length === 0 ||
      userAssignedModalities.includes('C-ARM') ||
      userAssignedModalities.includes('THEATRE') ||
      userAssignedModalities.includes('X-RAY');

    if (!canDoTheatre) return [];
    return completedTheatres.filter((req) => isModalityAllowedForUser(req.modality || 'C-ARM'));
  }, [completedTheatres, userAssignedModalities, isModalityAllowedForUser]);

  // Split Active In-Queue into Trauma/Emergency vs. General/Routine
  const myTraumaEmergencies = useMemo(() => {
    return modalityFilteredEmergencies.filter(
      (req) =>
        req.triagePriority === 1 ||
        req.triagePriority === 2 ||
        (req.priority && ['Critical', 'Emergency', 'High', 'Urgent'].includes(req.priority))
    );
  }, [modalityFilteredEmergencies]);

  const myGeneralCases = useMemo(() => {
    return modalityFilteredEmergencies.filter(
      (req) =>
        !(
          req.triagePriority === 1 ||
          req.triagePriority === 2 ||
          (req.priority && ['Critical', 'Emergency', 'High', 'Urgent'].includes(req.priority))
        )
    );
  }, [modalityFilteredEmergencies]);

  // Search & Modality Pill Filters
  const filteredEmergencies = useMemo(() => {
    return modalityFilteredEmergencies.filter((item) => {
      if (modalityFilter !== 'ALL' && normalizeModality(item.modality) !== modalityFilter) return false;
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.patientId.toLowerCase().includes(q) ||
        (item.accessionNumber && item.accessionNumber.toLowerCase().includes(q)) ||
        item.location.toLowerCase().includes(q) ||
        item.modality.toLowerCase().includes(q)
      );
    });
  }, [modalityFilteredEmergencies, modalityFilter, searchQuery]);

  const filteredTraumaEmergencies = useMemo(() => {
    return myTraumaEmergencies.filter((item) => {
      if (modalityFilter !== 'ALL' && normalizeModality(item.modality) !== modalityFilter) return false;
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
      if (modalityFilter !== 'ALL' && normalizeModality(item.modality) !== modalityFilter) return false;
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
    return modalityFilteredTheatres.filter((item) => {
      if (modalityFilter !== 'ALL' && normalizeModality(item.modality || 'C-ARM') !== modalityFilter) return false;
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
  }, [modalityFilteredTheatres, modalityFilter, searchQuery]);

  // Equipment List Filtered by User's Assigned Modalities
  const filteredEquipmentList = useMemo(() => {
    return equipmentList
      .filter((eq) => isModalityAllowedForUser(eq.modality))
      .slice(0, 4);
  }, [equipmentList, isModalityAllowedForUser]);

  // Allowed Modality Pills for Search Bar
  const allowedFilterPills = useMemo(() => {
    if (userAssignedModalities.length > 0) {
      return ['ALL', ...userAssignedModalities];
    }
    return ['ALL', 'CT', 'MRI', 'X-RAY', 'C-ARM', 'ULTRASOUND'];
  }, [userAssignedModalities]);

  const allActiveTasksCount = modalityFilteredEmergencies.length + modalityFilteredTheatres.length;
  const totalCompletedCount = modalityFilteredCompletedEmergencies.length + modalityFilteredCompletedTheatres.length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      
      {/* ========================================================================= */}
      {/* 1. TOP OPERATIONS HUD / COMMAND BAR                                      */}
      {/* ========================================================================= */}
      <div className="relative overflow-hidden rounded-3xl rf-bg-900 backdrop-blur-2xl border border-white/15 p-6 shadow-2xl">
        {/* Glowing Ambient Background Spotlights */}
        <div className="absolute -top-24 -left-24 w-72 h-72 bg-sky-500/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-72 h-72 bg-indigo-500/20 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          
          {/* Technologist Identification & Department Badge */}
          <div className="flex items-center gap-4">
            <div className="relative">
              <div className="h-16 w-16 rounded-2xl bg-gradient-to-tr from-sky-600 via-indigo-600 to-cyan-400 p-[2px] shadow-lg shadow-sky-500/20">
                <div className="h-full w-full rounded-2xl rf-bg-950 flex items-center justify-center text-2xl font-black text-[var(--foreground)]">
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
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--foreground)] flex items-center gap-2">
                  <span>{activeProfile ? `${activeProfile.firstName} ${activeProfile.lastName}` : 'Technologist Console'}</span>
                </h1>
                
                {/* Role Badge */}
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-sky-500/20 text-sky-300 border border-sky-500/30">
                  Radiology Technician
                </span>

                {/* Assigned Modality Tags */}
                {userAssignedModalities.map((mod) => (
                  <span
                    key={mod}
                    className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm shadow-cyan-500/10"
                  >
                    {mod}
                  </span>
                ))}
              </div>
              
              <p className="text-xs text-[var(--foreground)] opacity-70 font-medium mt-0.5 flex items-center gap-2">
                <span>Badge ID: <strong className="text-[var(--foreground)] opacity-90 font-mono">{activeProfile?.employeeNumber || 'RAD-8842'}</strong></span>
                <span>•</span>
                <span>Dept: <strong className="text-[var(--foreground)] opacity-90">{activeProfile?.department?.name || 'Diagnostic Radiology'}</strong></span>
              </p>
            </div>
          </div>

          {/* Live Clock Bar */}
          <div className="flex flex-wrap items-center gap-3 self-start lg:self-center">
            {/* Digital Time Ticker */}
            <div className="px-4 py-2 rounded-2xl bg-white/[0.04] border border-white/10 text-right backdrop-blur-md">
              <div className="text-[10px] font-bold uppercase tracking-widest text-[var(--foreground)] opacity-70">Hospital Live Time</div>
              <div className="text-sm font-mono font-black text-cyan-300 tracking-wider">
                {currentTime ? currentTime.toLocaleTimeString([], { hour12: false }) : '--:--:--'}
              </div>
            </div>
          </div>

        </div>

        {/* Availability Status Current Display */}
        <div className="relative z-10 mt-6 pt-5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--foreground)] opacity-70">Duty Status:</span>
            
            {/* Active Status Display Badge */}
            {(() => {
              const currentStatus = activeProfile?.availability || 'Available';
              const statusConfig: Record<string, { label: string; icon: string; bg: string; text: string; border: string; glow: string }> = {
                'Available': { label: 'Available', icon: '', bg: 'bg-emerald-500/20', text: 'text-emerald-300', border: 'border-emerald-500/40', glow: 'shadow-emerald-500/20' },
                'In Procedure': { label: 'In Procedure', icon: '', bg: 'bg-purple-500/20', text: 'text-purple-300', border: 'border-purple-500/40', glow: 'shadow-purple-500/20' },
                'Break': { label: 'On Break', icon: '', bg: 'bg-amber-500/20', text: 'text-amber-300', border: 'border-amber-500/40', glow: 'shadow-amber-500/20' },
                'Off Duty': { label: 'Off Duty', icon: '', bg: 'bg-slate-500/20', text: 'text-[var(--foreground)] opacity-80', border: 'border-slate-500/40', glow: 'shadow-slate-500/20' },
              };
              const activeCfg = statusConfig[currentStatus] || statusConfig['Available'];

              return (
                <div className={`flex items-center gap-2 px-3.5 py-1.5 rounded-2xl ${activeCfg.bg} ${activeCfg.text} border ${activeCfg.border} shadow-lg ${activeCfg.glow} backdrop-blur-md`}>
                  <span className="text-xs">{activeCfg.icon}</span>
                  <span className="text-xs font-black tracking-wide uppercase">{activeCfg.label}</span>
                </div>
              );
            })()}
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
      {/* 2. TELEMETRY STATS & METRICS ROW (4 OPERATIONAL METRICS)                  */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Metric 1: Emergency Trauma Queue */}
        <div className="p-5 rounded-3xl rf-bg-900 backdrop-blur-xl border border-white/10 hover:border-rose-500/40 transition-all duration-300 shadow-xl group relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-rose-500/10 rounded-full blur-2xl group-hover:bg-rose-500/20 transition-all" />
          <div className="flex justify-between items-start mb-2">
            <span className="text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-70">Trauma / Emergency</span>
            <span className="h-8 w-8 rounded-xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center text-rose-400 text-sm">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" /></svg>
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-[var(--foreground)]">{myTraumaEmergencies.length}</span>
            <span className="text-xs font-bold text-rose-400">Active Trauma</span>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-[var(--foreground)] opacity-70 font-medium">
            <span className={myTraumaEmergencies.length > 0 ? 'text-rose-400 font-bold animate-pulse' : 'text-[var(--foreground)] opacity-60'}>
              {myTraumaEmergencies.length > 0 ? 'Immediate Action' : 'No urgent alerts'}
            </span>
          </div>
        </div>

        {/* Metric 2: General Cases Queue */}
        <div className="p-5 rounded-3xl rf-bg-900 backdrop-blur-xl border border-white/10 hover:border-cyan-500/40 transition-all duration-300 shadow-xl group relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-cyan-500/10 rounded-full blur-2xl group-hover:bg-cyan-500/20 transition-all" />
          <div className="flex justify-between items-start mb-2">
            <span className="text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-70">General Cases</span>
            <span className="h-8 w-8 rounded-xl bg-cyan-500/20 border border-cyan-500/30 flex items-center justify-center text-cyan-300 text-sm">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M22 12h-4l-3 9L9 3l-3 9H2" /></svg>
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-[var(--foreground)]">{myGeneralCases.length}</span>
            <span className="text-xs font-bold text-cyan-300">Routine & OPD</span>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-[var(--foreground)] opacity-70 font-medium">
            <span className={myGeneralCases.length > 0 ? 'text-cyan-300 font-bold' : 'text-[var(--foreground)] opacity-60'}>
              {myGeneralCases.length > 0 ? 'Diagnostic In-Queue' : 'General queue clear'}
            </span>
          </div>
        </div>

        {/* Metric 3: Operating Theatre Coverage */}
        <div className="p-5 rounded-3xl rf-bg-900 backdrop-blur-xl border border-white/10 hover:border-sky-500/40 transition-all duration-300 shadow-xl group relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-sky-500/10 rounded-full blur-2xl group-hover:bg-sky-500/20 transition-all" />
          <div className="flex justify-between items-start mb-2">
            <span className="text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-70">Theatre & C-Arm</span>
            <span className="h-8 w-8 rounded-xl bg-sky-500/20 border border-sky-500/30 flex items-center justify-center text-sky-400 text-sm">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-[var(--foreground)]">{modalityFilteredTheatres.length}</span>
            <span className="text-xs font-bold text-sky-400">Cases Scheduled</span>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-[var(--foreground)] opacity-70 font-medium">
            <span>Fluoroscopy assigned</span>
          </div>
        </div>

        {/* Metric 4: Completed Scans */}
        <div className="p-5 rounded-3xl rf-bg-900 backdrop-blur-xl border border-white/10 hover:border-emerald-500/40 transition-all duration-300 shadow-xl group relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/10 rounded-full blur-2xl group-hover:bg-emerald-500/20 transition-all" />
          <div className="flex justify-between items-start mb-2">
            <span className="text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-70">Completed Today</span>
            <span className="h-8 w-8 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 text-sm">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.5 12.75l6 6 9-13.5" /></svg>
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-[var(--foreground)]">{totalCompletedCount}</span>
            <span className="text-xs font-bold text-emerald-400">Scans Filed</span>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-[var(--foreground)] opacity-70 font-medium">
            <span>PACS verified</span>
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
          <div className="p-6 rounded-3xl rf-bg-900 backdrop-blur-2xl border border-white/15 shadow-2xl">
            
            {/* Task Queue Header & Tab Navigation */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/10">
              <div>
                <h2 className="text-lg font-black text-[var(--foreground)] flex items-center gap-2">
                  <span>Active Clinical Procedure Queue</span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-sky-500/20 text-sky-300 border border-sky-500/30">
                    {allActiveTasksCount} Active
                  </span>
                </h2>
                <p className="text-xs text-[var(--foreground)] opacity-70 mt-0.5">Real-time dispatch stream & PACs procedure routing</p>
              </div>

              {/* Filter Tabs */}
              <div className="flex items-center gap-1 p-1 rounded-2xl bg-white/[0.04] border border-white/10 flex-wrap">
                <button
                  onClick={() => setActiveTab('all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeTab === 'all'
                      ? 'bg-sky-500 text-white shadow-md shadow-sky-500/30'
                      : 'text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)]'
                  }`}
                >
                  All ({allActiveTasksCount})
                </button>
                <button
                  onClick={() => setActiveTab('emergency')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                    activeTab === 'emergency'
                      ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30'
                      : 'text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)]'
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
                      : 'text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)]'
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
                      : 'text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)]'
                  }`}
                >
                  Theatre ({modalityFilteredTheatres.length})
                </button>
                <button
                  onClick={() => setActiveTab('completed')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeTab === 'completed'
                      ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                      : 'text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)]'
                  }`}
                >
                  History ({totalCompletedCount})
                </button>
              </div>
            </div>

            {/* Search & Modality Filter Bar */}
            <div className="mt-4 flex flex-col sm:flex-row items-center gap-3">
              <div className="relative flex-1 w-full">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--foreground)] opacity-70 text-xs"><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg></span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by Patient ID, Accession, Location, Modality..."
                  className="w-full pl-9 pr-4 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-[var(--foreground)] placeholder-slate-500 focus:outline-none focus:border-sky-500/50 transition-all"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] text-xs cursor-pointer"
                  >
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                  </button>
                )}
              </div>

              {/* Modality Filter Pills (Strictly limited to assigned modalities) */}
              <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
                {allowedFilterPills.map((mod) => (
                  <button
                    key={mod}
                    onClick={() => setModalityFilter(mod)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black uppercase transition-all whitespace-nowrap cursor-pointer ${
                      modalityFilter === mod
                        ? 'bg-white/20 text-[var(--foreground)] border border-white/30'
                        : 'bg-white/[0.03] text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] border border-white/5'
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
                <div className="py-20 text-center text-[var(--foreground)] opacity-70 text-xs font-semibold animate-pulse">
                  Scanning active DICOM and hospital dispatch channels...
                </div>
              ) : activeTab === 'completed' ? (
                // Completed Procedures Tab
                modalityFilteredCompletedEmergencies.length === 0 && modalityFilteredCompletedTheatres.length === 0 ? (
                  <div className="py-16 text-center text-[var(--foreground)] opacity-70 text-xs rounded-2xl border border-dashed border-white/10">
                    No completed procedures logged yet during this shift.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {[...modalityFilteredCompletedEmergencies, ...modalityFilteredCompletedTheatres].map((item) => (
                      <div
                        key={item.id}
                        className="p-4 rounded-2xl bg-white/[0.02] border border-white/10 hover:border-emerald-500/30 transition-all flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-300 text-lg">
                            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.5 12.75l6 6 9-13.5" /></svg>
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-black text-[var(--foreground)]">{item.patientId}</span>
                              <span className="text-[10px] font-mono font-bold text-sky-400 px-2 py-0.5 rounded bg-sky-500/10">
                                {item.accessionNumber || `ACC-${item.id.slice(0, 6).toUpperCase()}`}
                              </span>
                            </div>
                            <p className="text-xs text-[var(--foreground)] opacity-70 mt-0.5">
                              Modality: <strong className="text-[var(--foreground)] opacity-90">{item.modality}</strong> @ {item.location}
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
                                  <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" /></svg></span>
                                  <span>Trauma Priority {req.triagePriority || 1}</span>
                                </span>

                                <span className="text-xs font-bold text-[var(--foreground)] opacity-80">
                                  Patient: <strong className="text-[var(--foreground)] font-mono">{req.patientId}</strong>
                                </span>

                                <button
                                  onClick={() => copyToClipboard(req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`)}
                                  title="Click to copy Accession"
                                  className="text-xs font-mono font-bold text-sky-300 hover:text-white px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-500/30 cursor-pointer transition-all flex items-center gap-1"
                                >
                                  <span>{req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`}</span>
                                  <span className="text-[10px]"><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg></span>
                                </button>
                              </div>

                              <div>
                                <h4 className="text-sm font-black text-[var(--foreground)]">
                                  Modality: <span className="text-sky-300">{req.modality}</span> &bull; Room / Bay: <span className="text-amber-300">{req.location}</span>
                                </h4>
                                {req.clinicalIndication && (
                                  <p className="text-xs text-[var(--foreground)] opacity-80 mt-1 italic opacity-90">
                                    &quot;{req.clinicalIndication}&quot;
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-4 text-[11px] text-[var(--foreground)] opacity-70 font-mono">
                                <span>Logged: {new Date(req.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                <span>•</span>
                                <span className={isAcknowledged ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                                  {isAcknowledged ? 'In Progress' : '⏳ Awaiting Response'}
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
                                  <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.5 12.75l6 6 9-13.5" /></svg></span>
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
                                  <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M22 12h-4l-3 9L9 3l-3 9H2" /></svg></span>
                                  <span>General Diagnostic</span>
                                </span>

                                <span className="text-xs font-bold text-[var(--foreground)] opacity-80">
                                  Patient: <strong className="text-[var(--foreground)] font-mono">{req.patientId}</strong>
                                </span>

                                <button
                                  onClick={() => copyToClipboard(req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`)}
                                  title="Click to copy Accession"
                                  className="text-xs font-mono font-bold text-sky-300 hover:text-white px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-500/30 cursor-pointer transition-all flex items-center gap-1"
                                >
                                  <span>{req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`}</span>
                                  <span className="text-[10px]"><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg></span>
                                </button>
                              </div>

                              <div>
                                <h4 className="text-sm font-black text-[var(--foreground)]">
                                  Modality: <span className="text-cyan-300">{req.modality}</span> &bull; Room / Bay: <span className="text-amber-300">{req.location}</span>
                                </h4>
                                {req.clinicalIndication && (
                                  <p className="text-xs text-[var(--foreground)] opacity-80 mt-1 opacity-90">
                                    &quot;{req.clinicalIndication}&quot;
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-4 text-[11px] text-[var(--foreground)] opacity-70 font-mono">
                                <span>Logged: {new Date(req.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                <span>•</span>
                                <span className={isAcknowledged ? 'text-emerald-400 font-bold' : 'text-[var(--foreground)] opacity-80 font-medium'}>
                                  {isAcknowledged ? 'In Progress' : '⏳ Ready to Scan'}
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
                                  <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.5 12.75l6 6 9-13.5" /></svg></span>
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
                                <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg></span>
                                <span>Operating Theatre</span>
                              </span>

                              <span className="text-xs font-bold text-[var(--foreground)] opacity-80">
                                Patient: <strong className="text-[var(--foreground)] font-mono">{req.patientId}</strong>
                              </span>

                              <button
                                onClick={() => copyToClipboard(req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`)}
                                className="text-xs font-mono font-bold text-sky-300 hover:text-white px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-500/30 cursor-pointer transition-all flex items-center gap-1"
                              >
                                <span>{req.accessionNumber || `ACC-${req.id.slice(0, 8).toUpperCase()}`}</span>
                                <span className="text-[10px]"><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg></span>
                              </button>
                            </div>

                            <div>
                              <h4 className="text-sm font-black text-[var(--foreground)]">
                                Modality: <span className="text-hospital-blue">{req.modality}</span> &bull; Location: <span className="text-amber-300">{req.location}</span>
                              </h4>
                              {req.procedureName && (
                                <p className="text-xs text-[var(--foreground)] opacity-80 mt-1">
                                  Procedure: <strong className="text-[var(--foreground)]">{req.procedureName}</strong> {req.surgeonName ? `(Lead: Dr. ${req.surgeonName})` : ''}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-4 text-[11px] text-[var(--foreground)] opacity-70 font-mono">
                              <span>Incision: <strong className="text-hospital-blue">{new Date(req.scheduledTime).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</strong></span>
                              <span>•</span>
                              <span>Est. Duration: {req.durationMinutes || 45} mins</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 self-end md:self-center">
                            <span className="px-4 py-2 rounded-xl text-xs font-black bg-indigo-500/20 text-hospital-blue border border-indigo-500/30">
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
                        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" /></svg>
                      </div>
                      <h4 className="text-sm font-bold text-[var(--foreground)] mb-1">Queue Clear & Up-to-Date</h4>
                      <p className="text-xs text-[var(--foreground)] opacity-70 max-w-sm mx-auto">
                        {userAssignedModalities.length > 0 ? (
                          <>
                            No active clinical procedures assigned for your authorized modalities (
                            <strong className="text-cyan-300 font-mono">{userAssignedModalities.join(', ')}</strong>
                            ). Maintain duty status at &quot;Available&quot; to receive real-time routes.
                          </>
                        ) : (
                          'No active clinical procedures assigned to your profile. Maintain duty status at "Available" to receive real-time routes.'
                        )}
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
          <div className="p-6 rounded-3xl rf-bg-900 backdrop-blur-2xl border border-white/15 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h3 className="text-xs font-black uppercase tracking-wider text-[var(--foreground)] flex items-center gap-1.5">
                <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg></span>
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
                    <h4 className="text-sm font-black text-[var(--foreground)]">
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

                <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-between text-[11px] text-[var(--foreground)] opacity-70 font-semibold">
                  <span>Shift Status: Active</span>
                  <span className="text-emerald-400 font-mono">● Roster Verified</span>
                </div>
              </div>
            </div>
          </div>

          {/* My Leave & Time-Off Status Widget */}
          <div className="p-6 rounded-3xl rf-bg-900 backdrop-blur-2xl border border-white/15 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h3 className="text-xs font-black uppercase tracking-wider text-[var(--foreground)] flex items-center gap-1.5">
                <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg></span>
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
                <div className="py-6 text-center text-xs text-[var(--foreground)] opacity-70 italic">
                  No active or pending leave applications.
                </div>
              ) : (
                myLeaves.slice(0, 3).map((l) => (
                  <div
                    key={l.id}
                    className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 hover:border-white/20 transition-all flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-bold text-[var(--foreground)] font-mono text-[11px]">
                        {new Date(l.startDate).toLocaleDateString([], { month: 'short', day: 'numeric' })} &bull; {new Date(l.endDate).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                      </div>
                      <div className="text-[10px] text-[var(--foreground)] opacity-70 mt-0.5">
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

          {/* Imaging Modality & Equipment Health Status (Modality-Specific) */}
          <div className="p-6 rounded-3xl rf-bg-900 backdrop-blur-2xl border border-white/15 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h3 className="text-xs font-black uppercase tracking-wider text-[var(--foreground)] flex items-center gap-1.5">
                <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /></svg></span>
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
              {filteredEquipmentList.length === 0 ? (
                <div className="py-4 text-center text-xs text-[var(--foreground)] opacity-70 italic">
                  {userAssignedModalities.length > 0
                    ? `No machinery online for assigned modalities (${userAssignedModalities.join(', ')}).`
                    : 'Modality health streams normal.'}
                </div>
              ) : (
                filteredEquipmentList.map((eq) => (
                  <div
                    key={eq.id}
                    className="p-3 rounded-2xl bg-white/[0.02] border border-white/10 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400/50" />
                      <div>
                        <div className="font-bold text-[var(--foreground)] text-[11px]">{eq.name}</div>
                        <div className="text-[10px] text-[var(--foreground)] opacity-70">{eq.location} &bull; <span className="text-cyan-300 font-mono">{eq.modality}</span></div>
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
          <div className="p-6 rounded-3xl rf-bg-900 backdrop-blur-2xl border border-white/15 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h3 className="text-xs font-black uppercase tracking-wider text-[var(--foreground)] flex items-center gap-1.5">
                <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg></span>
                <span>Shift Handover Scratchpad</span>
              </h3>
              {isNoteSaved && (
                <span className="text-[10px] font-bold text-emerald-400 animate-fade-in">
                  Saved Locally
                </span>
              )}
            </div>

            <div className="mt-4 space-y-3">
              <textarea
                value={handoverNote}
                onChange={(e) => setHandoverNote(e.target.value)}
                placeholder="Record technologist handover notes, machine calibration alerts, or pending PACs transfers for incoming shift..."
                rows={3}
                className="w-full p-3 rounded-2xl bg-white/[0.03] border border-white/10 text-xs text-[var(--foreground)] placeholder-slate-500 focus:outline-none focus:border-sky-500/50 transition-all resize-none"
              />
              <button
                onClick={saveHandoverNote}
                className="w-full py-2 bg-white/10 hover:bg-white/15 text-[var(--foreground)] text-xs font-bold rounded-xl border border-white/10 transition-all cursor-pointer active:scale-95 text-center"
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
