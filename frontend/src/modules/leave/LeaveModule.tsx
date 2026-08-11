"use client";

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuthStore } from '@/store/authStore';
import { getApiBaseUrl, getAuthToken } from '@/utils/apiUrl';
import { customFetch } from '@/utils/offlineFetch';
import { notify, confirmDialog } from '@/utils/dialog';
import { extractArrayData } from '@/utils/responseHelper';

interface Department {
  name: string;
}

interface Staff {
  id: string;
  firstName: string;
  lastName: string;
  employeeNumber: string;
  userId?: string | null;
  department?: Department | null;
}

interface LeaveType {
  id: string;
  name: string;
}

interface ApprovedByUser {
  id: string;
  username: string;
}

interface LeaveRequest {
  id: string;
  staffId: string;
  startDate: string;
  endDate: string;
  status: string;
  reason?: string | null;
  staff: Staff;
  leaveType: LeaveType;
  approvedByUser?: ApprovedByUser | null;
  approvedAt?: string | null;
  createdAt?: string;
}

const LEAVE_TYPES = [
  { id: 'Annual Leave', name: 'Annual Vacation Leave' },
  { id: 'Sick Leave', name: 'Medical / Sick Leave' },
  { id: 'Emergency Leave', name: 'Emergency / Compassionate' },
  { id: 'Study Leave', name: 'Study & CPD Training' },
  { id: 'Maternity Leave', name: 'Maternity / Paternity' },
  { id: 'Unpaid Leave', name: 'Unpaid / Personal Time-Off' },
];

const REJECTION_PRESETS = [
  'Institutional minimum floor coverage breach in department',
  'Clinician rostered on published active emergency/theatre shift',
  'Critical trauma/emergency imaging coverage required',
  'Insufficient advance notice period provided (< 14 days)',
  'Exceeds allocated annual leave entitlement balance',
];

export default function LeaveModule() {
  const { user } = useAuthStore();
  const [activeTab, setActiveTab] = useState<'list' | 'calendar' | 'request'>('list');

  // Leave Requests Data
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [calendarLeaves, setCalendarLeaves] = useState<LeaveRequest[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filter & Search states
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Form State
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [selectedLeaveType, setSelectedLeaveType] = useState<string>('Annual Leave');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');

  // Rejection Modal State
  const [rejectingRequest, setRejectingRequest] = useState<LeaveRequest | null>(null);
  const [rejectionReasonText, setRejectionReasonText] = useState<string>('');
  const [isRejectingSubmitting, setIsRejectingSubmitting] = useState<boolean>(false);

  // Calendar State
  const [currentDate, setCurrentDate] = useState(new Date());

  const userRoleName = (
    typeof user?.role === 'object' ? (user?.role as any)?.name : user?.role
  ) || (user?.roles && user?.roles[0]) || (user as any)?.roleName || '';

  const isSupervisorOrAdmin = ['administrator', 'supervisor', 'department administrator'].includes(userRoleName.toLowerCase());

  const currentStaffId = (user as any)?.staffId || (user as any)?.staff?.id || staffList.find(s => s.userId === user?.id)?.id || '';

  const [viewScope, setViewScope] = useState<'all' | 'my'>(isSupervisorOrAdmin ? 'all' : 'my');

  // Calculate day count
  const calculateDays = (start: string, end: string) => {
    if (!start || !end) return 0;
    const s = new Date(start);
    const e = new Date(end);
    const diffTime = e.getTime() - s.getTime();
    if (diffTime < 0) return 0;
    return Math.floor(diffTime / (1000 * 60 * 60 * 24)) + 1;
  };

  // Fetch all leave requests (for list tab)
  const fetchRequests = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const token = getAuthToken();
      const baseUrl = getApiBaseUrl();
      const res = await customFetch(`${baseUrl}/leave?limit=200`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error?.message || errData.message || 'Failed to fetch leave requests');
      }
      const result = await res.json();
      const list = extractArrayData<LeaveRequest>(result);
      setRequests(list);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error loading leave requests');
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch approved leaves (for calendar tab)
  const fetchCalendarLeaves = useCallback(async () => {
    try {
      const token = getAuthToken();
      const baseUrl = getApiBaseUrl();
      const start = new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1).toISOString().split('T')[0];
      const end = new Date(currentDate.getFullYear(), currentDate.getMonth() + 2, 0).toISOString().split('T')[0];
      
      const res = await customFetch(`${baseUrl}/leave/calendar?startDate=${start}&endDate=${end}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error?.message || errData.message || 'Failed to fetch leave calendar');
      }
      const raw = await res.json();
      const list = extractArrayData<LeaveRequest>(raw);
      setCalendarLeaves(list);
    } catch (err: unknown) {
      console.warn('Error loading calendar data:', err);
    }
  }, [currentDate]);

  // Fetch staff list for supervisor dropdown
  const fetchStaffList = useCallback(async () => {
    try {
      const token = getAuthToken();
      const baseUrl = getApiBaseUrl();
      const res = await customFetch(`${baseUrl}/staff?limit=100`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const raw = await res.json();
        const list = extractArrayData<Staff>(raw);
        setStaffList(list);
      }
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    fetchRequests();
    fetchStaffList();
  }, [fetchRequests, fetchStaffList]);

  useEffect(() => {
    if (activeTab === 'calendar') {
      fetchCalendarLeaves();
    }
  }, [activeTab, fetchCalendarLeaves]);

  // Real-time synchronization via WebSockets
  useEffect(() => {
    const handleRealtimeLeave = () => {
      fetchRequests();
      fetchCalendarLeaves();
    };
    window.addEventListener('leave_updated', handleRealtimeLeave);
    return () => {
      window.removeEventListener('leave_updated', handleRealtimeLeave);
    };
  }, [fetchRequests, fetchCalendarLeaves]);

  // Filtered Requests based on viewScope and search
  const myRequests = useMemo(() => {
    return requests.filter((req) => {
      if (currentStaffId && req.staffId === currentStaffId) return true;
      if (user?.id && req.staff?.userId === user.id) return true;
      return false;
    });
  }, [requests, currentStaffId, user?.id]);

  const displayedList = viewScope === 'my' ? myRequests : requests;

  const filteredRequests = useMemo(() => {
    return displayedList.filter((req) => {
      if (selectedStatusFilter !== 'ALL' && req.status.toLowerCase() !== selectedStatusFilter.toLowerCase()) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const staffName = `${req.staff?.firstName || ''} ${req.staff?.lastName || ''}`.toLowerCase();
        const empNo = (req.staff?.employeeNumber || '').toLowerCase();
        const dept = (req.staff?.department?.name || '').toLowerCase();
        const type = (req.leaveType?.name || '').toLowerCase();
        const reasonStr = (req.reason || '').toLowerCase();
        return staffName.includes(q) || empNo.includes(q) || dept.includes(q) || type.includes(q) || reasonStr.includes(q);
      }
      return true;
    });
  }, [displayedList, selectedStatusFilter, searchQuery]);

  // KPI Counts
  const totalCount = displayedList.length;
  const pendingCount = displayedList.filter((r) => r.status === 'Submitted' || r.status === 'Pending Review').length;
  const approvedCount = displayedList.filter((r) => r.status === 'Approved').length;
  const rejectedCount = displayedList.filter((r) => r.status === 'Rejected').length;

  // Submit Leave Request
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate || !endDate) {
      notify('Please provide both start date and end date.', 'error');
      return;
    }

    const days = calculateDays(startDate, endDate);
    if (days <= 0) {
      notify('End date must be on or after start date.', 'error');
      return;
    }

    try {
      setLoading(true);
      const token = getAuthToken();
      const baseUrl = getApiBaseUrl();

      const userStaffId = (user as any)?.staffId || (user as any)?.staff?.id;
      const targetStaffId = selectedStaffId || userStaffId || undefined;

      const res = await customFetch(`${baseUrl}/leave`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          staffId: targetStaffId,
          startDate,
          endDate,
          reason,
          leaveType: selectedLeaveType || 'Annual Leave',
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const msg = errData.error?.message || errData.message || 'Failed to submit leave request';
        throw new Error(msg);
      }

      notify(`Leave request submitted successfully (${days} days)!`, 'success');
      setStartDate('');
      setEndDate('');
      setReason('');
      setSelectedStaffId('');
      setActiveTab('list');
      fetchRequests();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Error submitting leave request', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Review Action with Confirmation
  const handleReview = async (req: LeaveRequest) => {
    const staffName = `${req.staff?.firstName || 'Clinician'} ${req.staff?.lastName || ''}`.trim();
    const days = calculateDays(req.startDate, req.endDate);

    const confirmed = await confirmDialog(
      `Move leave request for ${staffName} (${days} days: ${new Date(req.startDate).toLocaleDateString()} - ${new Date(req.endDate).toLocaleDateString()}) to "Pending Review" status?`
    );

    if (!confirmed) return;

    try {
      setLoading(true);
      const token = getAuthToken();
      const baseUrl = getApiBaseUrl();
      const res = await customFetch(`${baseUrl}/leave/${req.id}/review`, {
        method: 'PATCH',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const msg = errData.error?.message || errData.message || 'Failed to move leave to review';
        throw new Error(msg);
      }

      notify(`Leave request for ${staffName} is now Pending Review.`, 'success');
      fetchRequests();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Error updating leave status', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Approve Action with Detailed Confirmation
  const handleApprove = async (req: LeaveRequest) => {
    const staffName = `${req.staff?.firstName || 'Clinician'} ${req.staff?.lastName || ''}`.trim();
    const days = calculateDays(req.startDate, req.endDate);
    const dept = req.staff?.department?.name || 'Department';

    const confirmed = await confirmDialog(
      `Approve ${days}-day leave request for ${staffName} (${dept}) from ${new Date(req.startDate).toLocaleDateString()} to ${new Date(req.endDate).toLocaleDateString()}? This will verify floor coverage and mark clinician as Off Duty.`
    );

    if (!confirmed) return;

    try {
      setLoading(true);
      const token = getAuthToken();
      const baseUrl = getApiBaseUrl();
      const res = await customFetch(`${baseUrl}/leave/${req.id}/approve`, {
        method: 'PATCH',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const msg = errData.error?.message || errData.message || 'Failed to approve leave request';
        throw new Error(msg);
      }

      notify(`Leave request for ${staffName} successfully APPROVED!`, 'success');
      fetchRequests();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Error approving leave request', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Open Rejection Modal
  const handleOpenRejectModal = (req: LeaveRequest) => {
    setRejectingRequest(req);
    setRejectionReasonText('');
  };

  // Submit Rejection with Notes
  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingRequest) return;

    const staffName = `${rejectingRequest.staff?.firstName || 'Clinician'} ${rejectingRequest.staff?.lastName || ''}`.trim();
    const note = rejectionReasonText.trim();

    try {
      setIsRejectingSubmitting(true);
      const token = getAuthToken();
      const baseUrl = getApiBaseUrl();

      const res = await customFetch(`${baseUrl}/leave/${rejectingRequest.id}/reject`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          rejectionReason: note || 'Departmental coverage conflict',
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const msg = errData.error?.message || errData.message || 'Failed to reject leave request';
        throw new Error(msg);
      }

      notify(`Leave request for ${staffName} has been REJECTED with logged note.`, 'info');
      setRejectingRequest(null);
      setRejectionReasonText('');
      fetchRequests();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Error rejecting leave request', 'error');
    } finally {
      setIsRejectingSubmitting(false);
    }
  };

  // Cancel Request Action (for employee or manager)
  const handleCancelRequest = async (req: LeaveRequest) => {
    const days = calculateDays(req.startDate, req.endDate);
    const confirmed = await confirmDialog(
      `Cancel your ${days}-day leave request (${new Date(req.startDate).toLocaleDateString()} to ${new Date(req.endDate).toLocaleDateString()})? This action cannot be undone.`
    );
    if (!confirmed) return;

    try {
      setLoading(true);
      const token = getAuthToken();
      const baseUrl = getApiBaseUrl();
      const res = await customFetch(`${baseUrl}/leave/${req.id}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error?.message || errData.message || 'Failed to cancel leave request');
      }

      notify('Leave request cancelled successfully.', 'success');
      fetchRequests();
      fetchCalendarLeaves();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Error cancelling leave', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Calendar rendering helpers
  const getDaysInMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const getFirstDayOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1).getDay();

  const handlePrevMonth = () => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
  const handleNextMonth = () => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));

  const renderCalendar = () => {
    const daysInMonth = getDaysInMonth(currentDate);
    const firstDay = getFirstDayOfMonth(currentDate);
    const blanks = Array(firstDay).fill(null);
    const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);
    const calendarCells = [...blanks, ...days];

    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];

    return (
      <div className="clay-card rounded-2xl border border-[var(--glass-border)] p-6 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-hospital-blue/15 border border-hospital-blue/30 text-hospital-blue flex items-center justify-center text-xl font-bold">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
            </div>
            <div>
              <h3 className="text-base font-black text-[var(--foreground)] tracking-tight">
                {monthNames[currentDate.getMonth()]} {currentDate.getFullYear()}
              </h3>
              <p className="text-[11px] text-[var(--foreground)] opacity-70">
                Institutional Approved Time-Off Schedule & Floor Availability
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              onClick={handlePrevMonth}
              className="px-3 py-1.5 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-xs font-bold text-[var(--foreground)] opacity-80 hover:opacity-100 cursor-pointer transition"
            >
              ← Prev
            </button>
            <button
              onClick={() => setCurrentDate(new Date())}
              className="px-3 py-1.5 rounded-xl bg-hospital-blue/15 border border-hospital-blue/30 text-xs font-bold text-hospital-blue cursor-pointer transition"
            >
              Today
            </button>
            <button
              onClick={handleNextMonth}
              className="px-3 py-1.5 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-xs font-bold text-[var(--foreground)] opacity-80 hover:opacity-100 cursor-pointer transition"
            >
              Next →
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-2 text-center text-xs font-black text-[var(--foreground)] opacity-60 uppercase tracking-widest pt-2">
          <div>Sun</div>
          <div>Mon</div>
          <div>Tue</div>
          <div>Wed</div>
          <div>Thu</div>
          <div>Fri</div>
          <div>Sat</div>
        </div>

        <div className="grid grid-cols-7 gap-2">
          {calendarCells.map((day, idx) => {
            if (day === null) {
              return <div key={`blank-${idx}`} className="h-28 bg-[var(--background)]/40 border border-[var(--glass-border)] rounded-xl opacity-30" />;
            }

            const cellDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), day);
            const isToday = new Date().toDateString() === cellDate.toDateString();
            
            // Find approved leaves covering this date
            const activeLeaves = calendarLeaves.filter(leave => {
              const start = new Date(leave.startDate);
              const end = new Date(leave.endDate);
              start.setHours(0, 0, 0, 0);
              end.setHours(0, 0, 0, 0);
              cellDate.setHours(0, 0, 0, 0);
              return cellDate >= start && cellDate <= end;
            });

            return (
              <div
                key={`day-${day}`}
                className={`h-28 rounded-xl p-2 flex flex-col justify-between overflow-hidden relative border transition shadow-sm ${
                  isToday
                    ? 'bg-hospital-blue/10 border-hospital-blue/50 ring-1 ring-hospital-blue/30'
                    : 'bg-[var(--background)]/70 border-[var(--glass-border)] hover:border-[var(--glass-border)]/80'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-bold ${isToday ? 'text-hospital-blue font-black' : 'text-[var(--foreground)] opacity-70'}`}>
                    {day}
                  </span>
                  {activeLeaves.length > 0 && (
                    <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300">
                      {activeLeaves.length} on leave
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-1 overflow-y-auto max-h-[75px] no-scrollbar">
                  {activeLeaves.map(leave => (
                    <div
                      key={leave.id}
                      className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-semibold truncate cursor-default shadow-xs"
                      title={`${leave.staff?.firstName} ${leave.staff?.lastName}: ${leave.leaveType?.name || 'Annual Leave'} (${leave.reason || 'Approved'})`}
                    >
                      {leave.staff?.firstName} {leave.staff?.lastName ? leave.staff.lastName[0] + '.' : ''}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-8 max-w-[1600px] mx-auto pb-16">
      {/* Top Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--glass-border)] pb-6">
        <div>
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-2xl bg-hospital-blue/15 border border-hospital-blue/30 text-hospital-blue flex items-center justify-center text-2xl shadow-lg">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-black text-[var(--foreground)] tracking-tight">
                Leave & Time-Off Control
              </h1>
              <p className="text-xs md:text-sm text-[var(--foreground)] opacity-70 mt-0.5">
                Staff Holiday Submissions, Supervisor Approvals & Roster Coverage Governance
              </p>
            </div>
          </div>
        </div>

        {/* View Switcher Tabs */}
        <div className="inline-flex p-1.5 rounded-2xl bg-[var(--background)]/90 border border-[var(--glass-border)] shadow-xl backdrop-blur-xl gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer transition-all ${
              activeTab === 'list'
                ? 'bg-hospital-blue text-white shadow-lg shadow-hospital-blue/30 scale-102'
                : 'text-[var(--foreground)] opacity-70 hover:opacity-100 hover:bg-white/5'
            }`}
          >
            <span><svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" /></svg></span>
            <span>Requests Ledger ({requests.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('calendar')}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer transition-all ${
              activeTab === 'calendar'
                ? 'bg-hospital-blue text-white shadow-lg shadow-hospital-blue/30 scale-102'
                : 'text-[var(--foreground)] opacity-70 hover:opacity-100 hover:bg-white/5'
            }`}
          >
            <span><svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg></span>
            <span>Calendar View</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('request')}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer transition-all ${
              activeTab === 'request'
                ? 'bg-hospital-blue text-white shadow-lg shadow-hospital-blue/30 scale-102'
                : 'text-[var(--foreground)] opacity-70 hover:opacity-100 hover:bg-white/5'
            }`}
          >
            <span><svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg></span>
            <span>New Request</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {/* Card 1: Total Requests */}
        <div className="clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] border border-[var(--glass-border)] shadow-xl relative overflow-hidden">
          <div className="h-14 w-14 rounded-2xl bg-hospital-blue/15 border border-hospital-blue/30 text-hospital-blue flex items-center justify-center text-2xl shrink-0 shadow-lg">
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
          </div>
          <div>
            <div className="text-[11px] font-black uppercase tracking-wider text-[var(--foreground)] opacity-60">
              Total Submissions
            </div>
            <div className="text-3xl font-black text-[var(--foreground)] tracking-tight mt-0.5">
              {totalCount}
            </div>
            <div className="text-[10px] text-[var(--foreground)] opacity-60 mt-1 font-mono">
              Clinical department roster logs
            </div>
          </div>
        </div>

        {/* Card 2: Pending Supervisor Review */}
        <div className="clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] border border-amber-500/30 bg-gradient-to-b from-amber-500/[0.04] to-transparent shadow-xl relative overflow-hidden">
          <div className="h-14 w-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center text-2xl shrink-0 shadow-lg">
            ⏳
          </div>
          <div>
            <div className="text-[11px] font-black uppercase tracking-wider text-amber-400">
              Pending Supervisor Review
            </div>
            <div className="text-3xl font-black text-amber-300 tracking-tight mt-0.5">
              {pendingCount}
            </div>
            <div className="text-[10px] text-amber-400/80 mt-1 font-mono">
              Awaiting review or decision
            </div>
          </div>
        </div>

        {/* Card 3: Approved & Active */}
        <div className="clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] border border-emerald-500/30 bg-gradient-to-b from-emerald-500/[0.04] to-transparent shadow-xl relative overflow-hidden">
          <div className="h-14 w-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center text-2xl shrink-0 shadow-lg">
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          </div>
          <div>
            <div className="text-[11px] font-black uppercase tracking-wider text-emerald-400">
              Approved Leave
            </div>
            <div className="text-3xl font-black text-emerald-300 tracking-tight mt-0.5">
              {approvedCount}
            </div>
            <div className="text-[10px] text-emerald-400/80 mt-1 font-mono">
              Roster coverage secured
            </div>
          </div>
        </div>

        {/* Card 4: Rejected */}
        <div className="clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] border border-rose-500/30 bg-gradient-to-b from-rose-500/[0.04] to-transparent shadow-xl relative overflow-hidden">
          <div className="h-14 w-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center text-2xl shrink-0 shadow-lg">
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </div>
          <div>
            <div className="text-[11px] font-black uppercase tracking-wider text-rose-400">
              Rejected Requests
            </div>
            <div className="text-3xl font-black text-rose-300 tracking-tight mt-0.5">
              {rejectedCount}
            </div>
            <div className="text-[10px] text-rose-400/80 mt-1 font-mono">
              With logged supervisor notes
            </div>
          </div>
        </div>
      </div>

      {/* Rejection Modal Dialog with Custom & Preset Notes */}
      {rejectingRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="clay-card p-6 md:p-8 rounded-3xl border-2 border-rose-500/50 shadow-2xl space-y-6 max-w-lg w-full bg-[var(--background)] relative overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--glass-border)] pb-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center text-xl font-bold">
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </div>
                <div>
                  <h3 className="text-lg font-black text-[var(--foreground)] tracking-tight">
                    Reject Leave Request
                  </h3>
                  <p className="text-xs text-[var(--foreground)] opacity-70">
                    Log a structured clinical rationale for audit trail and employee notice
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setRejectingRequest(null)}
                className="h-8 w-8 rounded-full bg-[var(--background)]/80 border border-[var(--glass-border)] text-[var(--foreground)] opacity-70 hover:opacity-100 flex items-center justify-center text-sm font-bold cursor-pointer"
              >
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            {/* Request Summary Box */}
            <div className="p-4 rounded-xl bg-[var(--background)]/70 border border-[var(--glass-border)] space-y-2 text-xs">
              <div className="flex justify-between items-center">
                <span className="opacity-70">Clinician:</span>
                <span className="font-bold text-[var(--foreground)]">
                  {rejectingRequest.staff?.firstName} {rejectingRequest.staff?.lastName}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="opacity-70">Leave Period:</span>
                <span className="font-mono font-semibold text-hospital-blue">
                  {new Date(rejectingRequest.startDate).toLocaleDateString()} - {new Date(rejectingRequest.endDate).toLocaleDateString()} ({calculateDays(rejectingRequest.startDate, rejectingRequest.endDate)} Days)
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="opacity-70">Department:</span>
                <span>{rejectingRequest.staff?.department?.name || 'Diagnostic Radiology'}</span>
              </div>
              {rejectingRequest.reason && (
                <div className="pt-1 border-t border-[var(--glass-border)] text-[11px] italic opacity-80">
                  Staff Reason: &quot;{rejectingRequest.reason}&quot;
                </div>
              )}
            </div>

            <form onSubmit={handleConfirmReject} className="space-y-4">
              {/* Quick Preset Chips */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-[var(--foreground)] opacity-80">
                  Select Quick Reason Preset:
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {REJECTION_PRESETS.map((preset) => (
                    <button
                      type="button"
                      key={preset}
                      onClick={() => setRejectionReasonText(preset)}
                      className={`text-[10px] px-2.5 py-1 rounded-lg border transition-all cursor-pointer text-left ${
                        rejectionReasonText === preset
                          ? 'bg-rose-500/20 border-rose-500 text-rose-300 font-bold'
                          : 'bg-[var(--background)]/60 border-[var(--glass-border)] text-[var(--foreground)] opacity-70 hover:opacity-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Rejection Notes Input */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[var(--foreground)] opacity-80">
                  Rejection Reason / Supervisor Notes <span className="text-rose-400">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder="Provide clinical or staffing rationale for the rejection..."
                  value={rejectionReasonText}
                  onChange={(e) => setRejectionReasonText(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-rose-500 resize-none shadow-inner"
                />
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--glass-border)]">
                <button
                  type="button"
                  onClick={() => setRejectingRequest(null)}
                  className="clay-btn clay-btn-outline px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isRejectingSubmitting || !rejectionReasonText.trim()}
                  className="clay-btn text-white bg-rose-600 hover:bg-rose-700 px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer shadow-lg shadow-rose-600/30 transition-all disabled:opacity-50"
                >
                  {isRejectingSubmitting ? 'Rejecting...' : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Tab 1: Requests List */}
      {activeTab === 'list' && (
        <div className="space-y-4">
          {/* Scope Switcher & Filter Toolbar */}
          <div className="clay-card p-5 rounded-2xl border border-[var(--glass-border)] shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            
            {/* View Scope Toggle */}
            <div className="flex items-center gap-2 p-1 rounded-xl bg-[var(--background)]/90 border border-[var(--glass-border)] shrink-0 shadow-inner">
              {isSupervisorOrAdmin && (
                <button
                  type="button"
                  onClick={() => setViewScope('all')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    viewScope === 'all'
                      ? 'bg-hospital-blue text-white shadow-md shadow-hospital-blue/30'
                      : 'text-[var(--foreground)] opacity-70 hover:opacity-100 hover:bg-white/5'
                  }`}
                >
                  <span>All Department Requests</span>
                  <span className="font-mono text-[10px] opacity-80">({requests.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewScope('my')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  viewScope === 'my'
                    ? 'bg-hospital-blue text-white shadow-md shadow-hospital-blue/30'
                    : 'text-[var(--foreground)] opacity-70 hover:opacity-100 hover:bg-white/5'
                }`}
              >
                <span>My Requests</span>
                <span className="font-mono text-[10px] opacity-80">({myRequests.length})</span>
              </button>
            </div>

            {/* Status Filter Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 max-w-full">
              {[
                { id: 'ALL', label: 'All', count: totalCount },
                { id: 'Submitted', label: 'Submitted', count: displayedList.filter((r) => r.status === 'Submitted').length },
                { id: 'Pending Review', label: 'Pending Review', count: displayedList.filter((r) => r.status === 'Pending Review').length },
                { id: 'Approved', label: 'Approved', count: approvedCount },
                { id: 'Rejected', label: 'Rejected', count: rejectedCount },
              ].map((pill) => {
                const isSelected = selectedStatusFilter === pill.id;
                return (
                  <button
                    type="button"
                    key={pill.id}
                    onClick={() => setSelectedStatusFilter(pill.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-hospital-blue text-white shadow-md shadow-hospital-blue/30'
                        : 'bg-[var(--background)]/70 text-[var(--foreground)] opacity-70 hover:opacity-100 border border-[var(--glass-border)]'
                    }`}
                  >
                    <span>{pill.label}</span>
                    <span className="opacity-70 font-mono text-[10px]">({pill.count})</span>
                  </button>
                );
              })}
            </div>

            {/* Search Bar */}
            <div className="relative w-full lg:w-64 shrink-0">
              <input
                type="text"
                placeholder="Search clinician, dept, notes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-2 rounded-xl bg-[var(--background)]/70 border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue w-full shadow-inner"
              />
              <svg className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--foreground)] opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
          </div>

          {/* Requests Table / Cards */}
          <div className="clay-card rounded-2xl border border-[var(--glass-border)] shadow-xl overflow-hidden">
            {loading && requests.length === 0 ? (
              <div className="text-center py-16 text-xs text-[var(--foreground)] opacity-70 animate-pulse">
                Loading clinical leave requests...
              </div>
            ) : filteredRequests.length === 0 ? (
              <div className="text-center py-16 text-xs text-[var(--foreground)] opacity-60 space-y-2">
                <div className="flex justify-center opacity-40"><svg className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg></div>
                <div className="font-bold text-sm">No Leave Requests Found</div>
                <p className="max-w-md mx-auto">
                  {selectedStatusFilter !== 'ALL'
                    ? `No leave requests matching status "${selectedStatusFilter}".`
                    : viewScope === 'my'
                    ? 'You have not submitted any leave requests yet. Click "New Request" above to file for time off.'
                    : 'There are currently no leave requests in the system. Click "New Request" to create one.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs text-[var(--foreground)]">
                  <thead>
                    <tr className="border-b border-[var(--glass-border)] bg-white/[0.02] text-[var(--foreground)] opacity-70 font-black uppercase tracking-wider text-[10px]">
                      <th className="py-3.5 px-4">Clinician & Dept</th>
                      <th className="py-3.5 px-4">Leave Duration</th>
                      <th className="py-3.5 px-4">Type</th>
                      <th className="py-3.5 px-4">Employee Reason</th>
                      <th className="py-3.5 px-4">Status & Feedback</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--glass-border)]">
                    {filteredRequests.map((req) => {
                      const days = calculateDays(req.startDate, req.endDate);
                      const startStr = new Date(req.startDate).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
                      const endStr = new Date(req.endDate).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
                      const isApproved = req.status === 'Approved';
                      const isRejected = req.status === 'Rejected';
                      const isPendingReview = req.status === 'Pending Review';
                      const isSubmitted = req.status === 'Submitted';
                      const isOwner = (currentStaffId && req.staffId === currentStaffId) || (user?.id && req.staff?.userId === user.id);

                      return (
                        <tr key={req.id} className="hover:bg-[var(--glass-bg)] transition-colors">
                          {/* Clinician */}
                          <td className="py-4 px-4 font-semibold">
                            <div className="font-bold text-[var(--foreground)]">
                              {req.staff?.firstName} {req.staff?.lastName}
                              {isOwner && (
                                <span className="ml-2 px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-hospital-blue/20 text-hospital-blue border border-hospital-blue/30">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--foreground)] opacity-60 flex items-center gap-1.5 mt-0.5">
                              <span>{req.staff?.department?.name || 'Diagnostic Radiology'}</span>
                              <span>•</span>
                              <span className="font-mono">{req.staff?.employeeNumber || 'STAFF'}</span>
                            </div>
                          </td>

                          {/* Duration */}
                          <td className="py-4 px-4">
                            <div className="font-mono font-bold text-hospital-blue">
                              {startStr} → {endStr}
                            </div>
                            <div className="text-[11px] text-[var(--foreground)] opacity-60 font-semibold mt-0.5">
                              {days} Day{days !== 1 ? 's' : ''} Time-Off
                            </div>
                          </td>

                          {/* Leave Type */}
                          <td className="py-4 px-4">
                            <span className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white/10 text-[var(--foreground)] border border-[var(--glass-border)] inline-flex items-center gap-1">
                              <span>{req.leaveType?.name || 'Annual Leave'}</span>
                            </span>
                          </td>

                          {/* Reason */}
                          <td className="py-4 px-4 max-w-[200px]">
                            <p className="text-[11px] text-[var(--foreground)] opacity-80 truncate" title={req.reason || ''}>
                              {req.reason || <span className="opacity-40 italic">Not specified</span>}
                            </p>
                          </td>

                          {/* Status & Reviewers */}
                          <td className="py-4 px-4">
                            {isApproved ? (
                              <div className="space-y-1">
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 inline-flex items-center gap-1">
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                                  APPROVED
                                </span>
                                {req.approvedByUser && (
                                  <div className="text-[10px] text-[var(--foreground)] opacity-60">
                                    By @{req.approvedByUser.username}
                                  </div>
                                )}
                              </div>
                            ) : isRejected ? (
                              <div className="space-y-1">
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-500/20 text-rose-300 border border-rose-500/40 inline-flex items-center gap-1">
                                  <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                                  REJECTED
                                </span>
                                {req.reason && (
                                  <div className="text-[10px] text-rose-300/90 font-medium bg-rose-500/10 border border-rose-500/20 rounded p-1.5 max-w-[200px] mt-0.5">
                                    {req.reason}
                                  </div>
                                )}
                              </div>
                            ) : isPendingReview ? (
                              <div className="space-y-1">
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/40 inline-flex items-center gap-1">
                                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
                                  PENDING REVIEW
                                </span>
                                <div className="text-[10px] text-amber-400/80 font-mono">
                                  Under supervisor review
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-sky-500/20 text-sky-300 border border-sky-500/40 inline-flex items-center gap-1">
                                  <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                                  SUBMITTED
                                </span>
                                <div className="text-[10px] text-sky-400/80 font-mono">
                                  Queued for decision
                                </div>
                              </div>
                            )}
                          </td>

                          {/* Actions */}
                          <td className="py-4 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              {isSupervisorOrAdmin && isSubmitted && (
                                <button
                                  type="button"
                                  onClick={() => handleReview(req)}
                                  className="px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 transition-all cursor-pointer shadow-xs"
                                  title="Move to Pending Review"
                                >
                                  Review
                                </button>
                              )}

                              {isSupervisorOrAdmin && (isSubmitted || isPendingReview) && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleApprove(req)}
                                    className="px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider bg-emerald-600 hover:bg-emerald-500 text-white transition-all cursor-pointer shadow-md shadow-emerald-600/20"
                                    title="Approve Leave Request"
                                  >
                                    Approve
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleOpenRejectModal(req)}
                                    className="px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/30 transition-all cursor-pointer"
                                    title="Reject with Notes"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}

                              {/* Clinician Cancel button for pending requests */}
                              {isOwner && (isSubmitted || isPendingReview) && (
                                <button
                                  type="button"
                                  onClick={() => handleCancelRequest(req)}
                                  className="px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 transition-all cursor-pointer"
                                  title="Cancel and withdraw this leave request"
                                >
                                  Cancel
                                </button>
                              )}

                              {(isApproved || isRejected) && !isSupervisorOrAdmin && (
                                <span className="text-[10px] font-mono text-[var(--foreground)] opacity-40">
                                  Resolved
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Calendar View */}
      {activeTab === 'calendar' && renderCalendar()}

      {/* Tab 3: New Request Form */}
      {activeTab === 'request' && (
        <div className="clay-card p-6 md:p-8 rounded-3xl border border-[var(--glass-border)] shadow-xl max-w-2xl mx-auto space-y-6">
          <div className="border-b border-[var(--glass-border)] pb-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-hospital-blue/20 text-hospital-blue flex items-center justify-center text-xl font-bold">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
            </div>
            <div>
              <h3 className="text-lg font-black text-[var(--foreground)] tracking-tight">
                Submit New Time-Off Request
              </h3>
              <p className="text-xs text-[var(--foreground)] opacity-70">
                Book scheduled leave for clinical floor coverage review and institutional tracking
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Staff Selector (for Supervisor/Admin) */}
            {isSupervisorOrAdmin && staffList.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[var(--foreground)] opacity-80">
                  Select Staff Member (Optional - leave unselected for yourself)
                </label>
                <select
                  value={selectedStaffId}
                  onChange={(e) => setSelectedStaffId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                >
                  <option value="">-- Apply for Myself ({user?.username}) --</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName} ({s.department?.name || 'Radiology'} - {s.employeeNumber})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Leave Type Selector Chips */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-[var(--foreground)] opacity-80">
                Leave Type Category
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {LEAVE_TYPES.map((lt) => {
                  const isSelected = selectedLeaveType === lt.id;
                  return (
                    <button
                      type="button"
                      key={lt.id}
                      onClick={() => setSelectedLeaveType(lt.id)}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                        isSelected
                          ? 'bg-hospital-blue/20 border-hospital-blue text-white shadow-sm scale-101'
                          : 'bg-[var(--background)]/60 border-[var(--glass-border)] text-[var(--foreground)] opacity-70 hover:opacity-100'
                      }`}
                    >
                      <span className="text-xs font-bold truncate">{lt.name.split('/')[0]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Date Range Picker */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[var(--foreground)] opacity-80">
                  Start Date <span className="text-rose-400">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[var(--foreground)] opacity-80">
                  End Date <span className="text-rose-400">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue font-mono"
                />
              </div>
            </div>

            {/* Duration Indicator */}
            {startDate && endDate && (
              <div className="p-3.5 rounded-xl bg-hospital-blue/10 border border-hospital-blue/30 flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--foreground)]">Requested Duration:</span>
                <span className="font-mono font-black text-hospital-blue text-sm">
                  {calculateDays(startDate, endDate)} Day{calculateDays(startDate, endDate) !== 1 ? 's' : ''}
                </span>
              </div>
            )}

            {/* Reason */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[var(--foreground)] opacity-80">
                Reason / Clinical Notes (Optional)
              </label>
              <textarea
                rows={3}
                placeholder="Provide notes or justification for this leave request..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue resize-none"
              />
            </div>

            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={loading || !startDate || !endDate}
                className="clay-btn clay-btn-primary w-full py-3 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-hospital-blue/30 transition-all disabled:opacity-50"
              >
                {loading ? 'Submitting...' : 'Submit Leave Request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
