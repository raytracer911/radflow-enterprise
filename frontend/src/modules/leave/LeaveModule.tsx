import React, { useState, useEffect, useCallback } from 'react';
import { useAuthStore } from '@/store/authStore';

interface Department {
  name: string;
}

interface Staff {
  id: string;
  firstName: string;
  lastName: string;
  employeeNumber: string;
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
}

export default function LeaveModule() {
  const { user, accessToken } = useAuthStore();
  const [activeTab, setActiveTab] = useState<'list' | 'calendar' | 'request'>('list');

  // Leave Requests Data
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [calendarLeaves, setCalendarLeaves] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Form State
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');

  // Calendar State
  const [currentDate, setCurrentDate] = useState(new Date());

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
  const isSupervisorOrAdmin = user?.role === 'Administrator' || user?.role === 'Supervisor';

  // Fetch all leave requests (for list tab)
  const fetchRequests = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const headers = {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      };
      const res = await fetch(`${API_URL}/leave?limit=100`, { headers });
      if (!res.ok) throw new Error('Failed to fetch leave requests');
      const result = await res.json();
      const data = result.data || result;
      setRequests(Array.isArray(data) ? data : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error loading leave requests');
    } finally {
      setLoading(false);
    }
  }, [accessToken, API_URL]);

  // Fetch approved leaves (for calendar tab)
  const fetchCalendarLeaves = useCallback(async () => {
    try {
      setError(null);
      const headers = {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      };
      // Fetch leaves for a wide range around current calendar year/month
      const start = new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1).toISOString().split('T')[0];
      const end = new Date(currentDate.getFullYear(), currentDate.getMonth() + 2, 0).toISOString().split('T')[0];
      
      const res = await fetch(`${API_URL}/leave/calendar?startDate=${start}&endDate=${end}`, { headers });
      if (!res.ok) throw new Error('Failed to fetch leave calendar');
      const raw = await res.json();
      const data = raw.data || raw;
      setCalendarLeaves(Array.isArray(data) ? data : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error loading calendar data');
    }
  }, [accessToken, API_URL, currentDate]);

  useEffect(() => {
    if (accessToken) {
      if (activeTab === 'list') {
        fetchRequests();
      } else if (activeTab === 'calendar') {
        fetchCalendarLeaves();
      }
    }
  }, [activeTab, accessToken, fetchRequests, fetchCalendarLeaves]);

  // Submit Leave Request
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate || !endDate) {
      setError('Please provide both start date and end date');
      return;
    }

    try {
      setLoading(true);
      setError(null);
      setSuccess(null);

      const headers = {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      };

      const res = await fetch(`${API_URL}/leave`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          startDate,
          endDate,
          reason,
          // If the default 'Annual Leave' is used, backend will automatically handle it,
          // or we can let backend assign it.
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.message || 'Failed to submit leave request');
      }

      setSuccess('Leave request submitted successfully as "Submitted" status.');
      setStartDate('');
      setEndDate('');
      setReason('');
      setActiveTab('list');
      fetchRequests();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error submitting leave request');
    } finally {
      setLoading(false);
    }
  };

  // Transition status actions
  const handleTransitionStatus = async (id: string, action: 'review' | 'approve' | 'reject') => {
    try {
      setLoading(true);
      setError(null);
      setSuccess(null);

      const headers = {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      };

      const res = await fetch(`${API_URL}/leave/${id}/${action}`, {
        method: 'PATCH',
        headers,
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.message || `Failed to ${action} leave request`);
      }

      setSuccess(`Leave request successfully ${action}ed.`);
      fetchRequests();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error executing action');
    } finally {
      setLoading(false);
    }
  };

  // Calendar rendering helpers
  const getDaysInMonth = (date: Date) => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const days = new Date(year, month + 1, 0).getDate();
    return days;
  };

  const getFirstDayOfMonth = (date: Date) => {
    const year = date.getFullYear();
    const month = date.getMonth();
    return new Date(year, month, 1).getDay(); // 0 is Sunday, 1 is Monday, etc.
  };

  const handlePrevMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
  };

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
      <div className="rf-bg-950 rounded-2xl border border-[var(--glass-border)] p-6">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-lg font-bold text-[var(--foreground)] uppercase tracking-wider">
            {monthNames[currentDate.getMonth()]} {currentDate.getFullYear()}
          </h3>
          <div className="flex gap-2">
            <button
              onClick={handlePrevMonth}
              className="px-3 py-1.5 rounded-lg rf-bg-900 border border-[var(--glass-border)] text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] transition text-xs font-semibold cursor-pointer"
            >
              Previous
            </button>
            <button
              onClick={handleNextMonth}
              className="px-3 py-1.5 rounded-lg rf-bg-900 border border-[var(--glass-border)] text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] transition text-xs font-semibold cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-2 mb-2 text-center text-xs font-bold text-[var(--foreground)] opacity-60 uppercase tracking-widest">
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
              return <div key={`blank-${idx}`} className="h-28 rf-bg-900 border border-[var(--glass-border)] rounded-xl" />;
            }

            const cellDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), day);
            
            // Find approved leaves covering this date
            const activeLeaves = calendarLeaves.filter(leave => {
              const start = new Date(leave.startDate);
              const end = new Date(leave.endDate);
              // Normalize dates to midnight for clean comparison
              start.setHours(0, 0, 0, 0);
              end.setHours(0, 0, 0, 0);
              cellDate.setHours(0, 0, 0, 0);
              return cellDate >= start && cellDate <= end;
            });

            return (
              <div
                key={`day-${day}`}
                className="h-28 rf-bg-900 border border-[var(--glass-border)] rounded-xl p-2 flex flex-col justify-between overflow-hidden relative group hover:border-[var(--glass-border)] transition"
              >
                <span className="text-xs font-bold text-[var(--foreground)] opacity-70 group-hover:text-[var(--foreground)] transition">
                  {day}
                </span>
                <div className="flex flex-col gap-1 overflow-y-auto max-h-[80px] no-scrollbar">
                  {activeLeaves.map(leave => (
                    <div
                      key={leave.id}
                      className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-semibold truncate cursor-default"
                      title={`${leave.staff.firstName} ${leave.staff.lastName}: ${leave.leaveType.name} (${leave.reason || 'No reason'})`}
                    >
                      {leave.staff.firstName} {leave.staff.lastName[0]}.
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
    <div className="rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-8 relative overflow-hidden backdrop-blur-md">
      <div className="absolute top-0 right-0 -z-10 h-32 w-32 rounded-full bg-hospital-blue/15 blur-3xl" />
      
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-extrabold text-[var(--foreground)] uppercase tracking-wider">
            Leave & Time-Off Roster
          </h2>
          <p className="text-[var(--foreground)] opacity-70 text-xs mt-1">
            Submit clinical leave requests, review pending supervisor ledger actions, and analyze approved time-off schedules.
          </p>
        </div>

        {/* Tab Controls */}
        <div className="flex rounded-lg rf-bg-950 p-1 border border-[var(--glass-border)]">
          <button
            onClick={() => setActiveTab('list')}
            className={`px-4 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
              activeTab === 'list' ? 'bg-hospital-blue text-white shadow' : 'text-[var(--foreground)] opacity-70 hover:text-white'
            }`}
          >
            Requests List
          </button>
          <button
            onClick={() => setActiveTab('calendar')}
            className={`px-4 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
              activeTab === 'calendar' ? 'bg-hospital-blue text-white shadow' : 'text-[var(--foreground)] opacity-70 hover:text-white'
            }`}
          >
            Calendar View
          </button>
          <button
            onClick={() => setActiveTab('request')}
            className={`px-4 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
              activeTab === 'request' ? 'bg-hospital-blue text-white shadow' : 'text-[var(--foreground)] opacity-70 hover:text-white'
            }`}
          >
            New Request
          </button>
        </div>
      </div>

      {/* Notifications */}
      {error && (
        <div className="mb-6 p-4 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400 font-medium animate-pulse">
          {error}
        </div>
      )}
      {success && (
        <div className="mb-6 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-400 font-medium">
          {success}
        </div>
      )}

      {/* List Tab */}
      {activeTab === 'list' && (
        <div className="overflow-x-auto">
          {loading && requests.length === 0 ? (
            <p className="text-xs text-[var(--foreground)] opacity-70 animate-pulse">Loading leave requests...</p>
          ) : requests.length === 0 ? (
            <p className="text-xs text-[var(--foreground)] opacity-70 py-4">No leave requests found.</p>
          ) : (
            <table className="w-full text-left border-collapse text-xs text-[var(--foreground)]">
              <thead>
                <tr className="border-b border-[var(--glass-border)] text-[var(--foreground)] opacity-70 font-bold uppercase tracking-wider">
                  <th className="pb-3 pr-4">Clinician</th>
                  <th className="pb-3 pr-4">Department</th>
                  <th className="pb-3 pr-4">Leave Period</th>
                  <th className="pb-3 pr-4">Type</th>
                  <th className="pb-3 pr-4">Reason</th>
                  <th className="pb-3 pr-4">Status</th>
                  {isSupervisorOrAdmin && <th className="pb-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {requests.map(req => {
                  const startStr = new Date(req.startDate).toLocaleDateString();
                  const endStr = new Date(req.endDate).toLocaleDateString();
                  return (
                    <tr key={req.id} className="border-b border-[var(--glass-border)] hover:bg-[var(--glass-bg)] transition">
                      <td className="py-3 pr-4 font-semibold text-[var(--foreground)]">
                        {req.staff?.firstName} {req.staff?.lastName}
                      </td>
                      <td className="py-3 pr-4 text-[var(--foreground)] opacity-70">
                        {req.staff?.department?.name || 'Unassigned'}
                      </td>
                      <td className="py-3 pr-4 font-medium">
                        {startStr} - {endStr}
                      </td>
                      <td className="py-3 pr-4">
                        <span className="px-2 py-0.5 rounded clay-badge-neutral text-[10px]">
                          {req.leaveType?.name || 'Annual'}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-[var(--foreground)] opacity-70 italic max-w-[150px] truncate" title={req.reason || ''}>
                        {req.reason || 'Not specified'}
                      </td>
                      <td className="py-3 pr-4">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          req.status === 'Approved' ? 'clay-badge-success' :
                          req.status === 'Rejected' ? 'clay-badge-danger' :
                          req.status === 'Pending Review' ? 'clay-badge-warning' :
                          'clay-badge-info'
                        }`}>
                          {req.status}
                        </span>
                      </td>
                      {isSupervisorOrAdmin && (
                        <td className="py-3 text-right flex justify-end gap-1.5">
                          {req.status === 'Submitted' && (
                            <button
                              disabled={loading}
                              onClick={() => handleTransitionStatus(req.id, 'review')}
                              className="clay-btn clay-btn-outline text-[10px] px-2.5 py-1 text-amber-600"
                            >
                              Review
                            </button>
                          )}
                          {req.status === 'Pending Review' && (
                            <>
                              <button
                                disabled={loading}
                                onClick={() => handleTransitionStatus(req.id, 'approve')}
                                className="clay-btn clay-btn-success text-[10px] px-2.5 py-1"
                              >
                                Approve
                              </button>
                              <button
                                disabled={loading}
                                onClick={() => handleTransitionStatus(req.id, 'reject')}
                                className="clay-btn clay-btn-danger text-[10px] px-2.5 py-1"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Calendar View Tab */}
      {activeTab === 'calendar' && renderCalendar()}

      {/* New Request Tab */}
      {activeTab === 'request' && (
        <form onSubmit={handleSubmit} className="max-w-md clay-card p-6 flex flex-col gap-4">
          <h3 className="text-sm font-bold text-[var(--foreground)] uppercase tracking-wider border-b border-[var(--glass-border)] pb-2">
            Submit Time-Off Request
          </h3>
          
          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-[var(--foreground)] opacity-70 uppercase tracking-widest">
              Start Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full clay-input p-2.5 text-xs text-[var(--foreground)]"
              required
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-[var(--foreground)] opacity-70 uppercase tracking-widest">
              End Date
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full clay-input p-2.5 text-xs text-[var(--foreground)]"
              required
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-[var(--foreground)] opacity-70 uppercase tracking-widest">
              Reason / Notes
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="E.g. annual vacation plan..."
              className="w-full rf-bg-900 border border-[var(--glass-border)] rounded-lg p-2.5 text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue transition resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-2 w-full py-2.5 rounded-lg bg-hospital-blue hover:bg-hospital-blue/90 text-xs font-bold text-white transition cursor-pointer"
          >
            {loading ? 'Submitting...' : 'Submit Request'}
          </button>
        </form>
      )}
    </div>
  );
}
