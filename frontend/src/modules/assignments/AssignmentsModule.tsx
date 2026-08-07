"use client";

import React, { useEffect, useState, useCallback } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useAssignmentStore } from '@/store/assignmentStore';
import { notify } from '@/utils/dialog';

interface AssignmentsModuleProps {
  personalOnly?: boolean;
}

interface StaffProfile {
  id: string;
  firstName: string;
  lastName: string;
  userId: string | null;
  status: string;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export default function AssignmentsModule({ personalOnly = false }: AssignmentsModuleProps) {
  const { user, accessToken } = useAuthStore();
  const { assignments, isLoading, fetchAssignments, updateAssignmentStatus } = useAssignmentStore();

  const [, setStaffList] = useState<StaffProfile[]>([]);
  const [myStaffId, setMyStaffId] = useState<string | null>(null);
  const [onlineStatus, setOnlineStatus] = useState<boolean>(true);
  const [filterStatus, setFilterStatus] = useState<string>('all');

  // Sync online status changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setOnlineStatus(navigator.onLine);
    const goOnline = () => setOnlineStatus(true);
    const goOffline = () => setOnlineStatus(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Fetch staff profile list to find my ID
  const fetchStaff = useCallback(async () => {
    if (!accessToken) return;
    try {
      const res = await fetch(`${API_URL}/staff`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data.data) ? data.data : Array.isArray(data) ? data : [];
        setStaffList(list);

        const matching = list.find((s: StaffProfile) => s.userId === user?.id);
        if (matching) {
          setMyStaffId(matching.id);
        }
      }
    } catch (e) {
      console.error('Failed to load staff list', e);
    }
  }, [accessToken, user?.id]);

  useEffect(() => {
    if (accessToken) {
      fetchStaff();
      fetchAssignments();
    }
  }, [accessToken, fetchStaff, fetchAssignments]);

  // Handle live updates
  useEffect(() => {
    const handleUpdate = () => {
      fetchAssignments();
      fetchStaff();
    };
    window.addEventListener('assignment_updated', handleUpdate);
    window.addEventListener('emergency_request_updated', handleUpdate);
    window.addEventListener('theatre_request_updated', handleUpdate);
    return () => {
      window.removeEventListener('assignment_updated', handleUpdate);
      window.removeEventListener('emergency_request_updated', handleUpdate);
      window.removeEventListener('theatre_request_updated', handleUpdate);
    };
  }, [fetchAssignments, fetchStaff]);

  // Action runner with safety checks
  const runAction = async (assignmentId: string, action: 'Accept' | 'Reject' | 'Start' | 'Complete', category: string) => {
    // A9: Disable Accept/Reject offline for Emergency and Theatre
    const isCritical = category === 'EMERGENCY' || category === 'THEATRE';
    if (isCritical && !onlineStatus && (action === 'Accept' || action === 'Reject')) {
      notify('Network connection required. Offline accept/reject is disabled for Emergency and Theatre requests.');
      return;
    }

    let reason = undefined;
    if (action === 'Reject') {
      const input = prompt('Please enter a rejection justification reason:');
      if (input === null) return; // cancelled
      if (input.trim() === '') {
        notify('Rejection justification is mandatory.');
        return;
      }
      reason = input;
    }

    try {
      const targetStatusMap = {
        Accept: 'Accepted',
        Reject: 'Rejected',
        Start: 'In Progress',
        Complete: 'Completed',
      };
      const status = targetStatusMap[action] as any;
      await updateAssignmentStatus(assignmentId, status, reason);
      notify(`Assignment successfully transitioned: ${action}ed`);
    } catch (err: any) {
      notify(err.message || 'Action failed');
    }
  };

  // Filtering assignments
  const activeAssignments = assignments.filter((a) => {
    // If personal only, show only my assignments
    if (personalOnly) {
      if (!myStaffId) return false;
      // Depending on API mapping, check assignedStaffId or staff.id
      const matchesStaff = a.assignedStaffId === myStaffId || (a as any).staff?.id === myStaffId;
      if (!matchesStaff) return false;
    }

    const upperStatus = (a.status || '').toUpperCase();
    if (filterStatus === 'all') {
      return upperStatus !== 'COMPLETED' && upperStatus !== 'CANCELLED' && upperStatus !== 'CLOSED';
    } else if (filterStatus === 'history') {
      return upperStatus === 'COMPLETED' || upperStatus === 'CANCELLED' || upperStatus === 'CLOSED';
    } else {
      return upperStatus === filterStatus.toUpperCase();
    }
  });

  return (
    <div className="space-y-6">
      {/* Filters band */}
      <div className="flex flex-wrap justify-between items-center gap-4 rf-bg-900 border border-[var(--glass-border)] p-4 rounded-2xl backdrop-blur-md shadow-[inset_0_2px_4px_rgba(255,255,255,0.02)]">
        <div className="flex gap-2">
          <button
            onClick={() => setFilterStatus('all')}
            className={`px-4 py-1.5 rounded-xl text-xs font-extrabold tracking-wide transition-all ${
              filterStatus === 'all'
                ? 'bg-hospital-blue text-white shadow-[inset_0_2px_4px_rgba(255,255,255,0.3),0_4px_12px_rgba(14,165,233,0.3)]'
                : 'rf-bg-950 text-[var(--foreground)] opacity-70 border border-[var(--glass-border)] hover:bg-hospital-blue/10'
            }`}
          >
            Active Dispatches
          </button>
          <button
            onClick={() => setFilterStatus('Sent')}
            className={`px-4 py-1.5 rounded-xl text-xs font-extrabold tracking-wide transition-all ${
              filterStatus === 'Sent'
                ? 'bg-indigo-600 text-white shadow-[inset_0_2px_4px_rgba(255,255,255,0.3),0_4px_12px_rgba(79,70,229,0.3)]'
                : 'rf-bg-950 text-[var(--foreground)] opacity-70 border border-[var(--glass-border)] hover:bg-hospital-blue/10'
            }`}
          >
            Pending Action
          </button>
          <button
            onClick={() => setFilterStatus('history')}
            className={`px-4 py-1.5 rounded-xl text-xs font-extrabold tracking-wide transition-all ${
              filterStatus === 'history'
                ? 'rf-bg-800 text-[var(--foreground)] shadow-[inset_0_2px_4px_rgba(255,255,255,0.2)]'
                : 'rf-bg-950 text-[var(--foreground)] opacity-70 border border-[var(--glass-border)] hover:bg-hospital-blue/10'
            }`}
          >
            Historical Completed
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] uppercase font-black tracking-wider text-[var(--foreground)] opacity-60">Network:</span>
          <span
            className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
              onlineStatus
                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                : 'bg-amber-500/10 border-amber-500/20 text-amber-400 animate-pulse'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${onlineStatus ? 'bg-emerald-500' : 'bg-amber-500'}`} />
            {onlineStatus ? 'Live Online' : 'Offline Mode'}
          </span>
        </div>
      </div>

      {/* Grid List */}
      {isLoading ? (
        <div className="text-center py-20 text-[var(--foreground)] opacity-60 font-semibold">Syncing assignments database...</div>
      ) : activeAssignments.length === 0 ? (
        <div className="py-16 text-center text-[var(--foreground)] opacity-60 border border-dashed border-[var(--glass-border)] rounded-2xl rf-bg-950">
          No dispatch tasks matching filter selection found.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {activeAssignments.map((a) => {
            const priority = (a.priority || 'Routine').toUpperCase();
            const isCritical = priority === 'CRITICAL' || priority === 'HIGH';
            const category = isCritical ? 'EMERGENCY' : 'ROUTINE'; // Simple taxonomy fallback

            const statusUpper = (a.status as string || '').toUpperCase();
            const isPendingState = statusUpper === 'SENT' || statusUpper === 'ASSIGNED' || statusUpper === 'PENDING';
            const isAcceptedState = statusUpper === 'ACCEPTED';
            const isInProgressState = statusUpper === 'IN_PROGRESS' || statusUpper === 'PROCESSING' || statusUpper === 'IN PROGRESS';
            const isCompletedState = statusUpper === 'COMPLETED';

            const isOfflineDisabled = isCritical && !onlineStatus && isPendingState;

            // Clay style border pairs based on state
            let borderStyle = 'border-[var(--glass-border)] rf-bg-900 shadow-[inset_0_2px_4px_rgba(255,255,255,0.02)]';
            if (isPendingState) {
              borderStyle = isCritical
                ? 'bg-rose-500/5 border-rose-500/20 shadow-[inset_0_2px_4px_rgba(255,255,255,0.05),0_8px_16px_rgba(244,63,94,0.05)] ring-1 ring-rose-500/10'
                : 'bg-indigo-500/5 border-indigo-500/20 shadow-[inset_0_2px_4px_rgba(255,255,255,0.05),0_8px_16px_rgba(99,102,241,0.05)]';
            } else if (isAcceptedState) {
              borderStyle = 'bg-sky-500/5 border-sky-500/20 shadow-[inset_0_2px_4px_rgba(255,255,255,0.05)]';
            } else if (isInProgressState) {
              borderStyle = 'bg-emerald-500/5 border-emerald-500/20 shadow-[inset_0_2px_4px_rgba(255,255,255,0.05)]';
            }

            return (
              <div
                key={a.id}
                className={`p-6 rounded-2xl border transition-all duration-300 relative overflow-hidden flex flex-col justify-between min-h-[190px] backdrop-blur-md hover:translate-y-[-2px] ${borderStyle}`}
              >
                <div>
                  <div className="flex justify-between items-start gap-4 mb-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-md border ${
                          isCritical
                            ? 'bg-rose-500/10 border-rose-500/20 text-rose-400'
                            : 'bg-indigo-500/10 border-indigo-500/20 text-hospital-blue'
                        }`}
                      >
                        {priority}
                      </span>
                      <span className="text-[10px] text-[var(--foreground)] opacity-60 font-mono">ID: {a.id.substring(0, 8)}</span>
                    </div>

                    <span
                      className={`text-[10px] font-extrabold px-2 py-0.5 rounded-lg border ${
                        isPendingState
                          ? 'bg-indigo-950/30 text-hospital-blue border-indigo-900/30 animate-pulse'
                          : isAcceptedState
                          ? 'bg-sky-950/30 text-sky-400 border-sky-900/30'
                          : isInProgressState
                          ? 'bg-emerald-950/30 text-emerald-400 border-emerald-900/30'
                          : 'rf-bg-950 text-[var(--foreground)] opacity-60 border-[var(--glass-border)]'
                      }`}
                    >
                      {a.status}
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-[var(--foreground)] mb-1">
                    {a.clinicalRequestTitle || `Imaging Modality Case: ${a.modalityName || 'CT Scan'}`}
                  </h3>

                  <p className="text-xs text-[var(--foreground)] opacity-70 leading-relaxed mb-4">
                    Assigned Clinician: <strong className="text-[var(--foreground)] opacity-80">{a.assignedStaffName || 'Matched Clinician'}</strong>
                    {a.manualOverride && (
                      <span className="block mt-1 text-[10px] text-amber-500 font-semibold italic">
                        * Supervisor Overridden: {a.overrideReason}
                      </span>
                    )}
                  </p>
                </div>

                {/* Workflow Buttons */}
                <div className="pt-3 border-t border-[var(--glass-border)] flex flex-col gap-2">
                  {isPendingState && (
                    <>
                      {isOfflineDisabled && (
                        <p className="text-[10px] text-amber-500 font-semibold flex items-center gap-1 mb-1">
                          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                          </svg>
                          Accept/Reject disabled offline for Emergency/Theatre
                        </p>
                      )}
                      <div className="flex gap-2">
                        <button
                          disabled={isOfflineDisabled}
                          onClick={() => runAction(a.id, 'Accept', category)}
                          className="flex-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 disabled:hover:bg-emerald-600 text-white text-xs font-bold py-2.5 rounded-xl transition-all shadow-[inset_0_2px_4px_rgba(255,255,255,0.3),0_4px_12px_rgba(16,185,129,0.2)] active:scale-95 cursor-pointer text-center"
                        >
                          Accept Dispatch
                        </button>
                        <button
                          disabled={isOfflineDisabled}
                          onClick={() => runAction(a.id, 'Reject', category)}
                          className="flex-1 bg-rose-600 hover:bg-rose-500 disabled:opacity-30 disabled:hover:bg-rose-600 text-white text-xs font-bold py-2.5 rounded-xl transition-all shadow-[inset_0_2px_4px_rgba(255,255,255,0.3),0_4px_12px_rgba(244,63,94,0.2)] active:scale-95 cursor-pointer text-center"
                        >
                          Reject
                        </button>
                      </div>
                    </>
                  )}

                  {isAcceptedState && (
                    <button
                      onClick={() => runAction(a.id, 'Start', category)}
                      className="w-full bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold py-2.5 rounded-xl transition-all shadow-[inset_0_2px_4px_rgba(255,255,255,0.3),0_4px_12px_rgba(14,165,233,0.2)] active:scale-95 cursor-pointer text-center"
                    >
                      Start Scan / Procedure
                    </button>
                  )}

                  {isInProgressState && (
                    <button
                      onClick={() => runAction(a.id, 'Complete', category)}
                      className="w-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold py-2.5 rounded-xl transition-all shadow-[inset_0_2px_4px_rgba(255,255,255,0.3),0_4px_12px_rgba(16,185,129,0.2)] active:scale-95 cursor-pointer text-center"
                    >
                      Complete Procedure & Release Availability
                    </button>
                  )}

                  {(isCompletedState || statusUpper === 'CANCELLED' || statusUpper === 'CLOSED') && (
                    <div className="text-[10px] text-[var(--foreground)] opacity-60 font-mono text-center pt-1.5 uppercase">
                      Timeline closed on: {new Date(a.updatedAt || a.createdAt).toLocaleDateString()}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
