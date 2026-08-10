import React, { useState, useEffect, useCallback } from 'react';
import { useAuthStore } from '@/store/authStore';
import { getApiBaseUrl, getAuthToken } from '@/utils/apiUrl';

interface ShiftsModuleProps {
  personalOnly?: boolean;
}

interface Department {
  id: string;
  name: string;
  description?: string | null;
}

interface ShiftTemplate {
  id: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  durationHours: number;
  active: boolean;
  isSeasonal: boolean;
  isRamadan: boolean;
  departmentId?: string | null;
}

interface Staff {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  mobileNumber: string;
  isActive: boolean;
  status: string;
  availability: string;
  departmentId: string;
  department?: Department | null;
  userId?: string | null;
}

interface StaffShift {
  id: string;
  staffId: string;
  staff?: Staff | null;
  shiftTemplateId: string;
  shiftTemplate?: ShiftTemplate | null;
  shiftDate: string;
  assignedBy: string;
  createdAt: string;
  isSeasonal: boolean;
  isRamadan: boolean;
  departmentId?: string | null;
  department?: Department | null;
  status: string;
  startTime?: string | null;
  endTime?: string | null;
  durationHours?: number | null;
}

export default function ShiftsModule({ personalOnly = false }: ShiftsModuleProps) {
  const { user, accessToken } = useAuthStore();
  const [activeTab, setActiveTab] = useState<'roster' | 'assign' | 'templates' | 'publish'>('roster');
  
  // Data State
  const [shifts, setShifts] = useState<StaffShift[]>([]);
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Filters State
  const [filterDate, setFilterDate] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');

  // Template Form State
  const [templateName, setTemplateName] = useState('');
  const [templateStart, setTemplateStart] = useState('07:00');
  const [templateEnd, setTemplateEnd] = useState('15:00');
  const [templateDuration, setTemplateDuration] = useState(8);
  const [templateIsSeasonal, setTemplateIsSeasonal] = useState(false);
  const [templateIsRamadan, setTemplateIsRamadan] = useState(false);
  const [templateDepartmentId, setTemplateDepartmentId] = useState('');

  // Assign Form State
  const [assignStaffId, setAssignStaffId] = useState('');
  const [assignTemplateId, setAssignTemplateId] = useState('');
  const [assignDate, setAssignDate] = useState('');
  const [assignIsSeasonal, setAssignIsSeasonal] = useState(false);
  const [assignIsRamadan, setAssignIsRamadan] = useState(false);
  const [assignDepartmentId, setAssignDepartmentId] = useState('');

  // Publish Form State
  const [publishStart, setPublishStart] = useState('');
  const [publishEnd, setPublishEnd] = useState('');
  const [publishDepartmentId, setPublishDepartmentId] = useState('');

  // Supervisor Intervention Modals / Dropdowns State
  const [editingShift, setEditingShift] = useState<StaffShift | null>(null);
  const [editStartTime, setEditStartTime] = useState('');
  const [editEndTime, setEditEndTime] = useState('');
  const [editDurationHours, setEditDurationHours] = useState('');

  const [movingShift, setMovingShift] = useState<StaffShift | null>(null);
  const [moveDepartmentId, setMoveDepartmentId] = useState('');

  const [extendingShift, setExtendingShift] = useState<StaffShift | null>(null);
  const [extendMinutes, setExtendMinutes] = useState(30);

  const [replacingShift, setReplacingShift] = useState<StaffShift | null>(null);
  const [replacementStaffId, setReplacementStaffId] = useState('');

  // Personal Mode Clock-In Telemetry Mock State
  const [personalClockedIn, setPersonalClockedIn] = useState(false);
  const [personalClockInTime, setPersonalClockInTime] = useState<string | null>(null);

  const isSupervisorOrAdmin = user?.role === 'Administrator' || user?.role === 'Supervisor';

  const getHeaders = useCallback(() => {
    const token = accessToken || getAuthToken();
    return {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'Content-Type': 'application/json',
    };
  }, [accessToken]);

  // Fetch shifts method
  const fetchShifts = useCallback(async () => {
    try {
      const headers = getHeaders();
      const baseUrl = getApiBaseUrl();
      
      let queryUrl = `${baseUrl}/shifts`;
      const params = new URLSearchParams();
      if (filterDate) params.append('date', filterDate);
      if (filterStatus) params.append('status', filterStatus);
      if (params.toString()) {
        queryUrl += `?${params.toString()}`;
      }

      const shiftsRes = await fetch(queryUrl, { headers });
      if (!shiftsRes.ok) throw new Error('Failed to fetch shifts roster');
      const shiftsData = await shiftsRes.json();
      setShifts(shiftsData.data || shiftsData || []);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Error updating shifts list';
      console.warn('Error fetching shifts:', errMsg);
    }
  }, [getHeaders, filterDate, filterStatus]);

  // Fetch all supervisor data
  const fetchAllData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = getHeaders();
      const baseUrl = getApiBaseUrl();

      // 1. Fetch Staff List
      try {
        const staffRes = await fetch(`${baseUrl}/staff`, { headers });
        if (staffRes.ok) {
          const staffData = await staffRes.json();
          const sList = staffData.data || staffData;
          setStaffList(Array.isArray(sList) ? sList : []);
        }
      } catch (e) {
        console.warn('Staff fetch failed:', e);
      }

      // 2. Fetch Departments
      try {
        const deptRes = await fetch(`${baseUrl}/staff/departments`, { headers });
        if (deptRes.ok) {
          const deptData = await deptRes.json();
          setDepartments(Array.isArray(deptData.data) ? deptData.data : Array.isArray(deptData) ? deptData : []);
        }
      } catch (e) {
        console.warn('Dept fetch failed:', e);
      }

      // 3. Fetch Templates
      try {
        const templateRes = await fetch(`${baseUrl}/shifts/templates`, { headers });
        if (templateRes.ok) {
          const templateData = await templateRes.json();
          setTemplates(Array.isArray(templateData.data) ? templateData.data : Array.isArray(templateData) ? templateData : []);
        }
      } catch (e) {
        console.warn('Template fetch failed:', e);
      }

      // 4. Fetch Shifts
      await fetchShifts();
    } catch (err: unknown) {
      console.error(err);
      const errMsg = err instanceof Error ? err.message : 'Error loading system configuration data.';
      setError(errMsg);
    } finally {
      setLoading(false);
    }
  }, [getHeaders, fetchShifts]);

  // Fetch clinician personal data
  const fetchPersonalData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = getHeaders();
      const baseUrl = getApiBaseUrl();

      // Fetch staff to find this user's profile
      const staffRes = await fetch(`${baseUrl}/staff`, { headers });
      if (!staffRes.ok) throw new Error('Failed to fetch staff profiles');
      const staffData = await staffRes.json();
      const sList: Staff[] = staffData.data || staffData;

      const myStaff = Array.isArray(sList) ? sList.find((s: Staff) => s.userId === user?.id) : null;
      if (myStaff) {
        // Fetch personal rotation schedules
        const res = await fetch(`${baseUrl}/shifts/staff/${myStaff.id}`, { headers });
        if (!res.ok) throw new Error('Failed to fetch personal shifts');
        const data = await res.json();
        setShifts(data.data || data || []);

        // Fetch departments as fallback info
        const deptRes = await fetch(`${baseUrl}/staff/departments`, { headers });
        if (deptRes.ok) {
          const deptData = await deptRes.json();
          setDepartments(Array.isArray(deptData.data) ? deptData.data : Array.isArray(deptData) ? deptData : []);
        }
      } else {
        setShifts([]);
        setError('No staff profile associated with your user session.');
      }
    } catch (err: unknown) {
      console.error(err);
      const errMsg = err instanceof Error ? err.message : 'Error loading personal schedule';
      setError(errMsg);
    } finally {
      setLoading(false);
    }
  }, [getHeaders, user]);

  useEffect(() => {
    if (personalOnly) {
      fetchPersonalData();
    } else {
      fetchAllData();
    }
  }, [personalOnly, fetchPersonalData, fetchAllData]);

  // Alert Auto-dismiss
  useEffect(() => {
    if (success || error) {
      const timer = setTimeout(() => {
        setSuccess(null);
        setError(null);
      }, 7000);
      return () => clearTimeout(timer);
    }
  }, [success, error]);

  // Form Handlers
  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      const headers = getHeaders();
      const baseUrl = getApiBaseUrl();
      const response = await fetch(`${baseUrl}/shifts/templates`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          shiftName: templateName,
          startTime: templateStart,
          endTime: templateEnd,
          durationHours: Number(templateDuration),
          isSeasonal: templateIsSeasonal,
          isRamadan: templateIsRamadan,
          departmentId: templateDepartmentId || undefined,
        }),
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.message || 'Failed to create template');
      }

      setSuccess(`Shift template "${templateName}" created successfully!`);
      setTemplateName('');
      setTemplateStart('07:00');
      setTemplateEnd('15:00');
      setTemplateDuration(8);
      setTemplateIsSeasonal(false);
      setTemplateIsRamadan(false);
      setTemplateDepartmentId('');

      await fetchAllData();
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Failed to create shift template';
      setError(errMsg);
    }
  };

  const handleAssignShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!assignStaffId || !assignTemplateId || !assignDate) {
      setError('Staff member, Shift Template, and Target Date are required.');
      return;
    }
    try {
      const headers = getHeaders();
      const baseUrl = getApiBaseUrl();
      const response = await fetch(`${baseUrl}/shifts/assign`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          staffId: assignStaffId,
          shiftTemplateId: assignTemplateId,
          shiftDate: assignDate,
          isSeasonal: assignIsSeasonal,
          isRamadan: assignIsRamadan,
          departmentId: assignDepartmentId || undefined,
          status: 'Draft',
        }),
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.message || 'Failed to assign shift');
      }

      setSuccess('Daily shift draft assignment committed successfully!');
      setAssignStaffId('');
      setAssignTemplateId('');
      setAssignDate('');
      setAssignIsSeasonal(false);
      setAssignIsRamadan(false);
      setAssignDepartmentId('');

      await fetchAllData();
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Failed to assign shift';
      setError(errMsg);
    }
  };

  const handlePublishSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!publishStart || !publishEnd) {
      setError('Start date and End date are required for publishing.');
      return;
    }
    try {
      const headers = getHeaders();
      const baseUrl = getApiBaseUrl();
      const response = await fetch(`${baseUrl}/shifts/publish`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          startDate: publishStart,
          endDate: publishEnd,
          departmentId: publishDepartmentId || undefined,
        }),
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.message || 'Failed to publish schedule');
      }

      const resData = await response.json();
      const count = resData.data?.count ?? resData.count ?? 0;
      setSuccess(`Successfully published ${count} drafted shifts!`);
      setPublishStart('');
      setPublishEnd('');
      setPublishDepartmentId('');

      await fetchAllData();
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Failed to publish schedule';
      setError(errMsg);
    }
  };

  // Supervisor Actions Handlers
  const handleEditTimes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingShift) return;
    setError(null);
    setSuccess(null);
    try {
      const headers = getHeaders();
      const baseUrl = getApiBaseUrl();
      const response = await fetch(`${baseUrl}/shifts/${editingShift.id}/times`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          startTime: editStartTime,
          endTime: editEndTime,
          durationHours: editDurationHours ? Number(editDurationHours) : undefined,
        }),
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.message || 'Failed to update shift times');
      }

      setSuccess('Shift working hours updated successfully!');
      setEditingShift(null);
      await fetchShifts();
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Failed to update shift times';
      setError(errMsg);
    }
  };

  const handleMoveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movingShift) return;
    setError(null);
    setSuccess(null);
    try {
      const headers = getHeaders();
      const baseUrl = getApiBaseUrl();
      const response = await fetch(`${baseUrl}/shifts/${movingShift.id}/move`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          departmentId: moveDepartmentId,
        }),
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.message || 'Failed to reallocate department');
      }

      setSuccess('Technologist shift department line reallocated mid-shift!');
      setMovingShift(null);
      await fetchShifts();
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Failed to reallocate department';
      setError(errMsg);
    }
  };

  const handleExtendShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendingShift) return;
    setError(null);
    setSuccess(null);
    try {
      const headers = getHeaders();
      const baseUrl = getApiBaseUrl();
      const response = await fetch(`${baseUrl}/shifts/${extendingShift.id}/extend`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          extendMinutes: Number(extendMinutes),
        }),
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.message || 'Failed to extend shift duration');
      }

      setSuccess(`Shift extended successfully by ${extendMinutes} minutes!`);
      setExtendingShift(null);
      await fetchShifts();
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Failed to extend shift duration';
      setError(errMsg);
    }
  };

  const handleReplaceStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replacingShift || !replacementStaffId) return;
    setError(null);
    setSuccess(null);
    try {
      const headers = getHeaders();
      const baseUrl = getApiBaseUrl();
      const response = await fetch(`${baseUrl}/shifts/${replacingShift.id}/replace`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          replacementStaffId,
        }),
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.message || 'Failed to hot-swap staff clinician');
      }

      setSuccess('Clinician replaced successfully. Active assignments on this date have been cascade updated.');
      setReplacingShift(null);
      setReplacementStaffId('');
      await fetchShifts();
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Failed to hot-swap staff clinician';
      setError(errMsg);
    }
  };

  // Helper Formats
  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString(undefined, {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  };

  const formatTime = (dateStr: string | Date | null | undefined) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return '';
    const hours = String(date.getUTCHours()).padStart(2, '0');
    const minutes = String(date.getUTCMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
  };

  return (
    <div className="space-y-6">
      {/* 1. Header Block */}
      <div className="relative p-8 clay-card overflow-hidden shadow-premium">
        <div className="absolute top-0 right-0 -z-10 h-36 w-36 rounded-full bg-hospital-blue/15 blur-3xl" />
        <div className="absolute bottom-0 left-10 -z-10 h-28 w-28 rounded-full bg-teal-500/10 blur-3xl" />
        
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h2 className="text-2xl font-extrabold text-[var(--foreground)] uppercase tracking-wider mb-2">
              {personalOnly ? 'My Operations Rotation Schedule' : 'Clinical Shift & Rotations Planner'}
            </h2>
            <p className="text-[var(--foreground)] opacity-70 text-sm max-w-2xl leading-relaxed font-medium">
              {personalOnly 
                ? 'Check your assigned morning/night rotations, clock-in telemetries, and review Ramadan seasonal schedule parameters.'
                : 'Configure rotation templates, pair clinicians with daily rosters, toggle Ramadan patterns, and trigger overrides.'}
            </p>
          </div>
          {personalOnly && (
            <div className="flex items-center gap-4 rf-bg-950 p-4 rounded-xl border border-[var(--glass-border)]">
              <div className="relative flex h-3 w-3">
                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${personalClockedIn ? 'bg-emerald-400' : 'bg-amber-400'}`}></span>
                <span className={`relative inline-flex rounded-full h-3 w-3 ${personalClockedIn ? 'bg-emerald-500' : 'bg-amber-500'}`}></span>
              </div>
              <div>
                <span className="text-xs text-[var(--foreground)] opacity-70 block font-semibold uppercase tracking-wider">Telemetry State</span>
                <span className="text-sm font-bold text-[var(--foreground)] block">
                  {personalClockedIn ? `Clocked In (${personalClockInTime})` : 'Off Duty / Idle'}
                </span>
              </div>
              <button
                onClick={() => {
                  const now = new Date().toLocaleTimeString();
                  setPersonalClockedIn(!personalClockedIn);
                  setPersonalClockInTime(!personalClockedIn ? now : null);
                }}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  personalClockedIn 
                    ? 'bg-rose-500/10 border border-rose-500/30 text-rose-400 hover:bg-rose-500/20' 
                    : 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20'
                }`}
              >
                {personalClockedIn ? 'Clock Out' : 'Clock In'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 2. Notifications System */}
      {success && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm flex items-center gap-3 shadow-premium-glow">
          <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span className="font-medium">{success}</span>
        </div>
      )}
      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm flex items-center gap-3">
          <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <span className="font-medium">{error}</span>
        </div>
      )}

      {/* 3. Operational Navigation Tabs */}
      {!personalOnly && (
        <div className="flex border-b border-[var(--glass-border)] gap-6 overflow-x-auto">
          <button 
            onClick={() => setActiveTab('roster')} 
            className={`pb-3 font-semibold text-sm transition-all relative ${
              activeTab === 'roster' 
                ? 'text-hospital-blue border-b-2 border-hospital-blue font-bold' 
                : 'text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] hover:opacity-90'
            }`}
          >
            Rotations Roster
          </button>
          {isSupervisorOrAdmin && (
            <>
              <button 
                onClick={() => setActiveTab('assign')} 
                className={`pb-3 font-semibold text-sm transition-all relative ${
                  activeTab === 'assign' 
                    ? 'text-hospital-blue border-b-2 border-hospital-blue font-bold' 
                    : 'text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] hover:opacity-90'
                }`}
              >
                Assign Shift
              </button>
              <button 
                onClick={() => setActiveTab('templates')} 
                className={`pb-3 font-semibold text-sm transition-all relative ${
                  activeTab === 'templates' 
                    ? 'text-hospital-blue border-b-2 border-hospital-blue font-bold' 
                    : 'text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] hover:opacity-90'
                }`}
              >
                Template Builder
              </button>
              <button 
                onClick={() => setActiveTab('publish')} 
                className={`pb-3 font-semibold text-sm transition-all relative ${
                  activeTab === 'publish' 
                    ? 'text-hospital-blue border-b-2 border-hospital-blue font-bold' 
                    : 'text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] hover:opacity-90'
                }`}
              >
                Bulk Publisher
              </button>
            </>
          )}
        </div>
      )}

      {/* 4. Display Content Area */}
      {loading ? (
        <div className="flex justify-center items-center py-16">
          <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-hospital-blue" />
        </div>
      ) : (
        <>
          {/* A. Roster Tab / Personal Tab */}
          {(activeTab === 'roster' || personalOnly) && (
            <div className="space-y-6 animate-fadeIn">
              {/* Roster Filters */}
              {!personalOnly && (
                <div className="flex flex-wrap gap-4 items-end clay-card p-4">
                  <div className="flex-1 min-w-[200px]">
                    <label className="block text-xs font-bold text-[var(--foreground)] opacity-80 uppercase tracking-wider mb-1">Filter by Date</label>
                    <input 
                      type="date" 
                      value={filterDate}
                      onChange={(e) => setFilterDate(e.target.value)}
                      className="w-full clay-input px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="flex-1 min-w-[200px]">
                    <label className="block text-xs font-bold text-[var(--foreground)] opacity-80 uppercase tracking-wider mb-1">Filter by Status</label>
                    <select 
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value)}
                      className="w-full clay-input px-3 py-2 text-sm"
                    >
                      <option value="">All Statuses</option>
                      <option value="Draft">Draft</option>
                      <option value="Published">Published</option>
                    </select>
                  </div>
                  <button
                    onClick={fetchShifts}
                    className="clay-btn clay-btn-primary px-5 py-2.5 text-sm"
                  >
                    Apply Filter
                  </button>
                </div>
              )}

              {/* Roster Grid Table */}
              <div className="clay-card overflow-hidden">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[var(--glass-border)] bg-[var(--background)]/40 font-bold text-[var(--foreground)] opacity-80">
                      <th className="p-4">Date</th>
                      {!personalOnly && <th className="p-4">Technologist</th>}
                      <th className="p-4">Template / Name</th>
                      <th className="p-4">Working Hours</th>
                      <th className="p-4">Department</th>
                      <th className="p-4">Modes</th>
                      <th className="p-4">Status</th>
                      {!personalOnly && isSupervisorOrAdmin && <th className="p-4 text-right">Interventions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--glass-border)] text-[var(--foreground)]">
                    {shifts.length === 0 ? (
                      <tr>
                        <td colSpan={personalOnly ? 7 : 8} className="p-8 text-center text-[var(--foreground)] opacity-60 text-sm font-medium">
                          No scheduled rotations matches found for the active timeline.
                        </td>
                      </tr>
                    ) : (
                      shifts.map((s) => {
                        const hasOverrides = s.startTime !== null && s.startTime !== undefined;
                        const sTime = s.startTime ? formatTime(s.startTime) : formatTime(s.shiftTemplate?.startTime);
                        const eTime = s.endTime ? formatTime(s.endTime) : formatTime(s.shiftTemplate?.endTime);
                        const duration = s.durationHours ? Number(s.durationHours) : (s.shiftTemplate ? Number(s.shiftTemplate.durationHours) : 8);
                        const isRamadanActive = s.isRamadan || s.shiftTemplate?.isRamadan;
                        const isSeasonalActive = s.isSeasonal || s.shiftTemplate?.isSeasonal;
                        const deptName = s.department?.name || departments.find(d => d.id === s.departmentId)?.name || 'General';

                        return (
                          <tr key={s.id} className="hover:bg-hospital-blue/10 transition-all">
                            <td className="p-4 font-semibold text-[var(--foreground)] whitespace-nowrap">{formatDate(s.shiftDate)}</td>
                            {!personalOnly && (
                              <td className="p-4 font-bold text-[var(--foreground)]">
                                {s.staff ? `${s.staff.firstName} ${s.staff.lastName}` : 'Unassigned'}
                                <span className="block font-mono text-[10px] text-[var(--foreground)] opacity-60 font-normal">
                                  {s.staff?.employeeNumber}
                                </span>
                              </td>
                            )}
                            <td className="p-4">{s.shiftTemplate?.shiftName || 'Custom'}</td>
                            <td className="p-4 whitespace-nowrap">
                              <span className="text-[var(--foreground)] font-semibold">{sTime} - {eTime}</span>
                              <span className="text-[var(--foreground)] opacity-60 text-xs block font-normal">
                                {duration} hours {hasOverrides && <span className="text-teal font-medium">*Overridden*</span>}
                              </span>
                            </td>
                            <td className="p-4 whitespace-nowrap">{deptName}</td>
                            <td className="p-4 whitespace-nowrap">
                              <div className="flex gap-1.5">
                                {isRamadanActive && (
                                  <span className="px-2 py-0.5 rounded bg-teal-500/10 text-teal border border-teal-500/20 text-[10px] font-bold uppercase">
                                    Ramadan 6h
                                  </span>
                                )}
                                {isSeasonalActive && (
                                  <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 text-[10px] font-bold uppercase">
                                    Seasonal
                                  </span>
                                )}
                                {!isRamadanActive && !isSeasonalActive && (
                                  <span className="text-[var(--foreground)] opacity-60 text-xs">-</span>
                                )}
                              </div>
                            </td>
                            <td className="p-4 whitespace-nowrap">
                              <span className={`px-2 py-0.5 rounded-md border text-xs font-semibold ${
                                s.status === 'Published'
                                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                  : 'rf-bg-800 text-[var(--foreground)] opacity-80 border-[var(--glass-border)]'
                              }`}>
                                {s.status}
                              </span>
                            </td>
                            {!personalOnly && isSupervisorOrAdmin && (
                              <td className="p-4 text-right whitespace-nowrap">
                                <div className="inline-flex rounded-lg border border-[var(--glass-border)] rf-bg-950 p-1">
                                  <button
                                    title="Edit Hours"
                                    onClick={() => {
                                      setEditingShift(s);
                                      setEditStartTime(sTime);
                                      setEditEndTime(eTime);
                                      setEditDurationHours(String(duration));
                                    }}
                                    className="p-1.5 text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] transition-all rounded"
                                  >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                                    </svg>
                                  </button>
                                  <button
                                    title="Extend Duration"
                                    onClick={() => {
                                      setExtendingShift(s);
                                      setExtendMinutes(30);
                                    }}
                                    className="p-1.5 text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] transition-all rounded"
                                  >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                                    </svg>
                                  </button>
                                  <button
                                    title="Reallocate Department"
                                    onClick={() => {
                                      setMovingShift(s);
                                      setMoveDepartmentId(s.departmentId || '');
                                    }}
                                    className="p-1.5 text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] transition-all rounded"
                                  >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                                    </svg>
                                  </button>
                                  <button
                                    title="Hot-Swap Clinician"
                                    onClick={() => {
                                      setReplacingShift(s);
                                      setReplacementStaffId('');
                                    }}
                                    className="p-1.5 text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] transition-all rounded"
                                  >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                                    </svg>
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* B. Assign Shift Tab */}
          {!personalOnly && activeTab === 'assign' && isSupervisorOrAdmin && (
            <div className="rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6 shadow-premium max-w-2xl mx-auto animate-fadeIn">
              <h3 className="text-lg font-bold text-[var(--foreground)] mb-4 uppercase tracking-wider">Commit Daily Shift Draft</h3>
              <form onSubmit={handleAssignShift} className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-[var(--foreground)] opacity-70 mb-1">Select Clinician</label>
                  <select
                    value={assignStaffId}
                    onChange={(e) => setAssignStaffId(e.target.value)}
                    className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                  >
                    <option value="">-- Choose active technologist --</option>
                    {staffList.filter(s => s.isActive && s.status === 'Active').map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.firstName} {s.lastName} ({s.employeeNumber}) - {s.department?.name || 'General'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-[var(--foreground)] opacity-70 mb-1">Select Shift Template</label>
                  <select
                    value={assignTemplateId}
                    onChange={(e) => setAssignTemplateId(e.target.value)}
                    className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                  >
                    <option value="">-- Choose shift config block --</option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.shiftName} ({formatTime(t.startTime)} - {formatTime(t.endTime)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-[var(--foreground)] opacity-70 mb-1">Target Roster Date</label>
                  <input
                    type="date"
                    value={assignDate}
                    onChange={(e) => setAssignDate(e.target.value)}
                    className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-[var(--foreground)] opacity-70 mb-1">Department Overriding Line (Optional)</label>
                  <select
                    value={assignDepartmentId}
                    onChange={(e) => setAssignDepartmentId(e.target.value)}
                    className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                  >
                    <option value="">-- Use default template department --</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-6 py-2">
                  <label className="flex items-center gap-2 text-sm text-[var(--foreground)] opacity-80 select-none cursor-pointer">
                    <input
                      type="checkbox"
                      checked={assignIsSeasonal}
                      onChange={(e) => setAssignIsSeasonal(e.target.checked)}
                      className="w-4 h-4 rounded border-[var(--glass-border)] rf-bg-950 text-hospital-blue focus:ring-0 focus:ring-offset-0"
                    />
                    Seasonal Overrides
                  </label>
                  <label className="flex items-center gap-2 text-sm text-[var(--foreground)] opacity-80 select-none cursor-pointer">
                    <input
                      type="checkbox"
                      checked={assignIsRamadan}
                      onChange={(e) => setAssignIsRamadan(e.target.checked)}
                      className="w-4 h-4 rounded border-[var(--glass-border)] rf-bg-950 text-hospital-blue focus:ring-0 focus:ring-offset-0"
                    />
                    Compressed Ramadan Pattern
                  </label>
                </div>
                <button
                  type="submit"
                  className="w-full bg-hospital-blue hover:bg-hospital-blue/90 text-white font-bold py-2.5 rounded-lg transition-all uppercase tracking-wider text-sm mt-2"
                >
                  Commit Draft Assignment
                </button>
              </form>
            </div>
          )}

          {/* C. Template Builder Tab */}
          {!personalOnly && activeTab === 'templates' && isSupervisorOrAdmin && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-fadeIn">
              {/* Form Col */}
              <div className="lg:col-span-1 rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6 shadow-premium h-fit">
                <h3 className="text-lg font-bold text-[var(--foreground)] mb-4 uppercase tracking-wider">Build Master Template</h3>
                <form onSubmit={handleCreateTemplate} className="space-y-4">
                  <div>
                    <label className="block text-sm font-semibold text-[var(--foreground)] opacity-70 mb-1">Template Label Name</label>
                    <input
                      type="text"
                      placeholder="e.g. ED Morning Block"
                      value={templateName}
                      onChange={(e) => setTemplateName(e.target.value)}
                      className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue placeholder-slate-600"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-[var(--foreground)] opacity-70 mb-1">Start (HH:MM)</label>
                      <input
                        type="text"
                        placeholder="07:00"
                        value={templateStart}
                        onChange={(e) => setTemplateStart(e.target.value)}
                        className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue placeholder-slate-600"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-[var(--foreground)] opacity-70 mb-1">End (HH:MM)</label>
                      <input
                        type="text"
                        placeholder="15:00"
                        value={templateEnd}
                        onChange={(e) => setTemplateEnd(e.target.value)}
                        className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue placeholder-slate-600"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-[var(--foreground)] opacity-70 mb-1">Duration (Hours)</label>
                    <input
                      type="number"
                      value={templateDuration}
                      onChange={(e) => setTemplateDuration(Number(e.target.value))}
                      className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-[var(--foreground)] opacity-70 mb-1">Target Department Line</label>
                    <select
                      value={templateDepartmentId}
                      onChange={(e) => setTemplateDepartmentId(e.target.value)}
                      className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                    >
                      <option value="">-- Apply system-wide --</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-4 py-1 flex-col">
                    <label className="flex items-center gap-2 text-sm text-[var(--foreground)] opacity-80 select-none cursor-pointer">
                      <input
                        type="checkbox"
                        checked={templateIsSeasonal}
                        onChange={(e) => setTemplateIsSeasonal(e.target.checked)}
                        className="w-4 h-4 rounded border-[var(--glass-border)] rf-bg-950 text-hospital-blue focus:ring-0"
                      />
                      Active for Seasonal Rosters
                    </label>
                    <label className="flex items-center gap-2 text-sm text-[var(--foreground)] opacity-80 select-none cursor-pointer">
                      <input
                        type="checkbox"
                        checked={templateIsRamadan}
                        onChange={(e) => setTemplateIsRamadan(e.target.checked)}
                        className="w-4 h-4 rounded border-[var(--glass-border)] rf-bg-950 text-hospital-blue focus:ring-0"
                      />
                      6-Hour Ramadan Pattern
                    </label>
                  </div>
                  <button
                    type="submit"
                    className="w-full bg-hospital-blue hover:bg-hospital-blue/90 text-white font-bold py-2.5 rounded-lg transition-all uppercase tracking-wider text-sm mt-2"
                  >
                    Save Template
                  </button>
                </form>
              </div>

              {/* List Col */}
              <div className="lg:col-span-2 border border-[var(--glass-border)] rounded-2xl overflow-hidden rf-bg-950 p-6">
                <h3 className="text-lg font-bold text-[var(--foreground)] mb-4 uppercase tracking-wider">Active Rotation Templates</h3>
                <div className="space-y-4">
                  {templates.length === 0 ? (
                    <div className="text-center py-12 text-[var(--foreground)] opacity-60">No shift templates created yet.</div>
                  ) : (
                    templates.map((t) => {
                      const dept = departments.find(d => d.id === t.departmentId);
                      return (
                        <div key={t.id} className="p-4 rounded-xl border border-[var(--glass-border)] rf-bg-900 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                          <div>
                            <span className="text-[var(--foreground)] font-extrabold block text-base">{t.shiftName}</span>
                            <span className="text-[var(--foreground)] opacity-70 text-sm block">
                              Hours: {formatTime(t.startTime)} - {formatTime(t.endTime)} ({Number(t.durationHours)} hrs)
                            </span>
                            {dept && (
                              <span className="inline-block mt-2 px-2 py-0.5 rounded rf-bg-800 text-[var(--foreground)] opacity-70 text-[10px] font-semibold">
                                {dept.name} Line
                              </span>
                            )}
                          </div>
                          <div className="flex gap-2">
                            {t.isRamadan && (
                              <span className="px-2 py-1 rounded bg-teal-500/10 text-teal border border-teal-500/20 text-xs font-bold uppercase">
                                Ramadan 6h
                              </span>
                            )}
                            {t.isSeasonal && (
                              <span className="px-2 py-1 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 text-xs font-bold uppercase">
                                Seasonal
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {/* D. Bulk Publisher Tab */}
          {!personalOnly && activeTab === 'publish' && isSupervisorOrAdmin && (
            <div className="rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6 shadow-premium max-w-2xl mx-auto animate-fadeIn">
              <h3 className="text-lg font-bold text-[var(--foreground)] mb-4 uppercase tracking-wider">Transactionally Commit Draft Range</h3>
              <p className="text-[var(--foreground)] opacity-70 text-sm mb-6 leading-relaxed">
                Approve and publish all technologists shifts scheduled in a date block to make them active. Once published, clinicians will receive push notifications and their schedules are locked.
              </p>
              <form onSubmit={handlePublishSchedule} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-[var(--foreground)] opacity-70 mb-1">Publication Start Date</label>
                    <input
                      type="date"
                      value={publishStart}
                      onChange={(e) => setPublishStart(e.target.value)}
                      className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-[var(--foreground)] opacity-70 mb-1">Publication End Date</label>
                    <input
                      type="date"
                      value={publishEnd}
                      onChange={(e) => setPublishEnd(e.target.value)}
                      className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-[var(--foreground)] opacity-70 mb-1">Filter Department Line (Optional)</label>
                  <select
                    value={publishDepartmentId}
                    onChange={(e) => setPublishDepartmentId(e.target.value)}
                    className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                  >
                    <option value="">-- Publish all departments --</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="w-full bg-hospital-blue hover:bg-hospital-blue/90 text-white font-bold py-2.5 rounded-lg transition-all uppercase tracking-wider text-sm mt-4 shadow-premium-glow"
                >
                  Publish Draft Schedules
                </button>
              </form>
            </div>
          )}
        </>
      )}

      {/* 5. Modals / Intervention Panels */}
      {/* 5.1 Edit Times Modal */}
      {editingShift && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 rf-bg-950 backdrop-blur-sm">
          <div className="w-full max-w-md rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6 shadow-premium relative">
            <h4 className="text-lg font-bold text-[var(--foreground)] mb-2 uppercase tracking-wider">Edit Shift Working Hours</h4>
            <p className="text-[var(--foreground)] opacity-70 text-xs mb-4">
              Override scheduled times for {editingShift.staff?.firstName} {editingShift.staff?.lastName} on {formatDate(editingShift.shiftDate)}.
            </p>
            <form onSubmit={handleEditTimes} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--foreground)] opacity-70 mb-1">Start (HH:MM)</label>
                  <input
                    type="text"
                    value={editStartTime}
                    onChange={(e) => setEditStartTime(e.target.value)}
                    className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--foreground)] opacity-70 mb-1">End (HH:MM)</label>
                  <input
                    type="text"
                    value={editEndTime}
                    onChange={(e) => setEditEndTime(e.target.value)}
                    className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--foreground)] opacity-70 mb-1">Duration Override Hours (Optional)</label>
                <input
                  type="text"
                  placeholder="8"
                  value={editDurationHours}
                  onChange={(e) => setEditDurationHours(e.target.value)}
                  className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingShift(null)}
                  className="px-4 py-2 rounded-lg text-sm text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-hospital-blue hover:bg-hospital-blue/90 text-white font-bold px-4 py-2 rounded-lg text-sm transition-all"
                >
                  Save Override
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5.2 Move Department Modal */}
      {movingShift && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 rf-bg-950 backdrop-blur-sm">
          <div className="w-full max-w-md rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6 shadow-premium relative">
            <h4 className="text-lg font-bold text-[var(--foreground)] mb-2 uppercase tracking-wider">Reallocate Department Line</h4>
            <p className="text-[var(--foreground)] opacity-70 text-xs mb-4">
              Move {movingShift.staff?.firstName} {movingShift.staff?.lastName} to another specialty line mid-shift.
            </p>
            <form onSubmit={handleMoveDepartment} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--foreground)] opacity-70 mb-1">Target Department</label>
                <select
                  value={moveDepartmentId}
                  onChange={(e) => setMoveDepartmentId(e.target.value)}
                  className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                >
                  <option value="">-- Choose destination department --</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setMovingShift(null)}
                  className="px-4 py-2 rounded-lg text-sm text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-hospital-blue hover:bg-hospital-blue/90 text-white font-bold px-4 py-2 rounded-lg text-sm transition-all"
                >
                  Move Department
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5.3 Extend Shift Modal */}
      {extendingShift && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 rf-bg-950 backdrop-blur-sm">
          <div className="w-full max-w-md rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6 shadow-premium relative">
            <h4 className="text-lg font-bold text-[var(--foreground)] mb-2 uppercase tracking-wider">Extend Shift Duration</h4>
            <p className="text-[var(--foreground)] opacity-70 text-xs mb-4">
              Extend end time for clinician {extendingShift.staff?.firstName} {extendingShift.staff?.lastName} on {formatDate(extendingShift.shiftDate)}.
            </p>
            <form onSubmit={handleExtendShift} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--foreground)] opacity-70 mb-1">Extension Time (Minutes)</label>
                <select
                  value={extendMinutes}
                  onChange={(e) => setExtendMinutes(Number(e.target.value))}
                  className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                >
                  <option value={15}>15 Minutes</option>
                  <option value={30}>30 Minutes</option>
                  <option value={60}>60 Minutes (1 Hour)</option>
                  <option value={120}>120 Minutes (2 Hours)</option>
                  <option value={240}>240 Minutes (4 Hours)</option>
                </select>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setExtendingShift(null)}
                  className="px-4 py-2 rounded-lg text-sm text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-hospital-blue hover:bg-hospital-blue/90 text-white font-bold px-4 py-2 rounded-lg text-sm transition-all"
                >
                  Extend Shift
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5.4 Replace Staff Clinician Modal */}
      {replacingShift && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 rf-bg-950 backdrop-blur-sm">
          <div className="w-full max-w-md rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6 shadow-premium relative">
            <h4 className="text-lg font-bold text-[var(--foreground)] mb-2 uppercase tracking-wider">Hot-Swap Technologist Clinician</h4>
            <p className="text-[var(--foreground)] opacity-70 text-xs mb-4">
              Select a substitute technologist to replace {replacingShift.staff?.firstName} {replacingShift.staff?.lastName} on {formatDate(replacingShift.shiftDate)}. Active assignments will automatically cascade to the new technologist.
            </p>
            <form onSubmit={handleReplaceStaff} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--foreground)] opacity-70 mb-1">Select Replacement Staff</label>
                <select
                  value={replacementStaffId}
                  onChange={(e) => setReplacementStaffId(e.target.value)}
                  className="w-full rf-bg-950 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                >
                  <option value="">-- Choose active technologist --</option>
                  {staffList
                    .filter(s => s.id !== replacingShift.staffId && s.isActive && s.status === 'Active')
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.firstName} {s.lastName} ({s.employeeNumber}) - {s.department?.name || 'General'}
                      </option>
                    ))}
                </select>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setReplacingShift(null)}
                  className="px-4 py-2 rounded-lg text-sm text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!replacementStaffId}
                  className="bg-hospital-blue hover:bg-hospital-blue/90 disabled:opacity-50 text-white font-bold px-4 py-2 rounded-lg text-sm transition-all"
                >
                  Swap & Cascade
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
