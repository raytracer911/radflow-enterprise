"use client";

import React, { useState } from 'react';
import { useNotificationStore } from '@/store/notificationStore';
import { useAuthStore } from '@/store/authStore';
import { useAlertAudio } from '@/utils/useAlertAudio';
import { notify } from '@/utils/dialog';

interface NotificationCenterProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function NotificationCenter({ isOpen, onClose }: NotificationCenterProps) {
  const { user } = useAuthStore();
  const {
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    triggerTestAlert,
    acknowledgeNotification
  } = useNotificationStore();

  const { isAlarmActive, stopAllAlerts } = useAlertAudio();
  const [testTriggerSuccess, setTestTriggerSuccess] = useState<string | null>(null);

  const handleTestAlert = async () => {
    try {
      await triggerTestAlert();
      setTestTriggerSuccess('Test alert dispatched successfully!');
      setTimeout(() => setTestTriggerSuccess(null), 4000);
    } catch (err) {
      console.error(err);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end rf-bg-950 backdrop-blur-sm">
      {/* Drawer backdrop closer */}
      <div className="absolute inset-0" onClick={onClose} />
      
      <div className="relative w-full max-w-md rf-bg-900 border-l border-[var(--glass-border)] h-full flex flex-col shadow-2xl animate-slide-in">
        {/* Header */}
        <div className="h-16 flex items-center justify-between px-6 border-b border-[var(--glass-border)] rf-bg-900">
          <div className="flex items-center gap-2">
            <h3 className="text-md font-extrabold text-[var(--foreground)]">Clinical Notifications</h3>
            {unreadCount > 0 && (
              <span className="bg-hospital-blue text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                {unreadCount} New
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="text-[var(--foreground)] opacity-70 hover:text-white p-1 rounded-lg hover:bg-hospital-blue/10 transition-colors"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Alarm Silence Controller */}
        {isAlarmActive && (
          <div className="p-4 bg-rose-500/10 border-b border-rose-500/20 flex items-center justify-between animate-pulse">
            <div className="flex items-center gap-2 text-rose-400">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500"></span>
              </span>
              <span className="text-xs font-bold uppercase tracking-wide">Emergency Alarm Active</span>
            </div>
            <button
              onClick={stopAllAlerts}
              className="bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold px-3.5 py-1.5 rounded-lg transition-all shadow-md shadow-rose-600/30 uppercase tracking-wider cursor-pointer"
            >
              Silence Alarm
            </button>
          </div>
        )}

        {/* Notifications list */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {testTriggerSuccess && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs rounded-xl text-center font-medium">
              {testTriggerSuccess}
            </div>
          )}

          {notifications.length === 0 ? (
            <div className="text-center py-12 text-[var(--foreground)] opacity-60 text-sm font-medium">
              No active clinical notifications.
            </div>
          ) : (
            notifications.map((notif) => {
              // visual handling for SLA breaches / Escalated notifications
              const isEscalated = notif.title.toLowerCase().includes('escalat') ||
                                  notif.message.toLowerCase().includes('escalat') ||
                                  notif.type === 'error'; // map error alerts as high-priority/escalated
              
              const isUnread = !notif.isRead;

              // Parse payload if present (A9)
              let assignmentId: string | null = null;
              let category: string | null = null;
              if (notif.payload) {
                try {
                  const parsed = typeof notif.payload === 'string' ? JSON.parse(notif.payload) : notif.payload;
                  assignmentId = parsed.data?.assignmentId || parsed.assignmentId || parsed.entityId || null;
                  category = parsed.data?.category || parsed.category || null;
                } catch {}
              }

              // Determine if this is an Emergency or Theatre request
              const isEmergencyOrTheatre =
                category === 'EMERGENCY' ||
                category === 'THEATRE' ||
                notif.title.toLowerCase().includes('emergency') ||
                notif.title.toLowerCase().includes('theatre') ||
                notif.message.toLowerCase().includes('emergency') ||
                notif.message.toLowerCase().includes('theatre');

              const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
              const isActionDisabled = isEmergencyOrTheatre && isOffline;

              let borderStyle = 'border-[var(--glass-border)] rf-bg-900 text-[var(--foreground)] opacity-70 hover:bg-hospital-blue/10';
              if (isUnread) {
                if (isEscalated) {
                  borderStyle = 'bg-rose-500/10 border-rose-500/30 text-rose-100 hover:bg-rose-500/15 shadow-md shadow-rose-500/5 ring-1 ring-rose-500/20';
                } else if (notif.type === 'warning') {
                  borderStyle = 'bg-amber-500/10 border-amber-500/30 text-amber-100 hover:bg-amber-500/15';
                } else if (notif.type === 'success') {
                  borderStyle = 'bg-emerald-500/10 border-emerald-500/30 text-emerald-100 hover:bg-emerald-500/15';
                } else {
                  borderStyle = 'bg-hospital-blue/10 border-hospital-blue/30 text-sky-100 hover:bg-hospital-blue/15';
                }
              }

              const handleAction = async (action: 'Accept' | 'Reject') => {
                let reason = undefined;
                if (action === 'Reject') {
                  const input = prompt('Please enter a rejection justification reason:');
                  if (input === null) return; // user cancelled prompt
                  if (input.trim() === '') {
                    notify('Rejection requires a text justification.');
                    return;
                  }
                  reason = input;
                }
                try {
                  await acknowledgeNotification(notif.id, action, reason);
                } catch (err: any) {
                  notify(err.message || 'Action failed');
                }
              };

              return (
                <div
                  key={notif.id}
                  onClick={() => isUnread && !assignmentId && markAsRead(notif.id)}
                  className={`p-5 rounded-2xl border transition-all duration-200 relative overflow-hidden shadow-[inset_0_2px_4px_rgba(255,255,255,0.05),0_8px_16px_-6px_rgba(0,0,0,0.4)] backdrop-blur-md ${borderStyle}`}
                >
                  {/* Flashing visual banner indicator for escalated notifications */}
                  {isEscalated && isUnread && (
                    <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-rose-500 via-red-500 to-rose-500 animate-pulse" />
                  )}

                  <div className="flex justify-between items-start gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h4 className="text-xs font-bold text-[var(--foreground)] truncate max-w-[200px]">{notif.title}</h4>
                      {isEscalated && isUnread && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[8px] font-black bg-rose-600 text-white uppercase tracking-wider animate-bounce">
                          Escalation Indicator
                        </span>
                      )}
                    </div>
                    <span className="text-[9px] text-[var(--foreground)] opacity-60 font-semibold whitespace-nowrap">
                      {new Date(notif.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs opacity-90 leading-relaxed text-[var(--foreground)] opacity-80">{notif.message}</p>
                  
                  {/* Accept/Reject controls for pending dispatch alerts (A9) */}
                  {assignmentId && isUnread && (
                    <div className="mt-4 pt-3 border-t border-[var(--glass-border)]">
                      {isActionDisabled && (
                        <p className="text-[10px] text-amber-500 font-semibold mb-2 flex items-center gap-1">
                          <svg className="h-3 w-3 inline" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                          </svg>
                          Accept/Reject disabled offline for critical cases
                        </p>
                      )}
                      <div className="flex gap-2">
                        <button
                          disabled={isActionDisabled}
                          onClick={() => handleAction('Accept')}
                          className="flex-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 disabled:hover:bg-emerald-600 text-white text-[11px] font-bold py-2 px-3 rounded-xl transition-all duration-200 shadow-[inset_0_2px_4px_rgba(255,255,255,0.3),0_4px_12px_rgba(16,185,129,0.2)] active:scale-95 cursor-pointer text-center"
                        >
                          Accept
                        </button>
                        <button
                          disabled={isActionDisabled}
                          onClick={() => handleAction('Reject')}
                          className="flex-1 bg-rose-600 hover:bg-rose-500 disabled:opacity-30 disabled:hover:bg-rose-600 text-white text-[11px] font-bold py-2 px-3 rounded-xl transition-all duration-200 shadow-[inset_0_2px_4px_rgba(255,255,255,0.3),0_4px_12px_rgba(244,63,94,0.2)] active:scale-95 cursor-pointer text-center"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  )}

                  {isUnread && !assignmentId && (
                    <div className="mt-2 flex justify-end">
                      <span className="text-[9px] text-hospital-blue font-bold hover:underline">
                        Mark read
                      </span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Actions Footer */}
        <div className="p-4 border-t border-[var(--glass-border)] rf-bg-950 space-y-2">
          <button
            onClick={markAllAsRead}
            disabled={unreadCount === 0}
            className="w-full text-center text-xs font-bold py-2.5 rf-bg-800 hover:bg-slate-700 disabled:opacity-50 text-white rounded-lg transition-all cursor-pointer"
          >
            Mark All as Read
          </button>
          
          {user?.roles.includes('Administrator') && (
            <button
              onClick={handleTestAlert}
              className="w-full text-center text-xs font-bold py-2.5 bg-hospital-blue hover:bg-sky-500 text-white rounded-lg transition-all cursor-pointer"
            >
              Dispatch System Test Notification
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
