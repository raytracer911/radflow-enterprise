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
    acknowledgeNotification,
    dismissNotification,
  } = useNotificationStore();

  const {
    isAlarmActive,
    volumeMultiplier,
    setVolumeMultiplier,
    playAlert,
    stopAllAlerts,
  } = useAlertAudio();

  const [activeFilter, setActiveFilter] = useState<'all' | 'unread' | 'critical' | 'roster'>('all');
  const [testTriggerSuccess, setTestTriggerSuccess] = useState<string | null>(null);

  const handleTestAlert = async () => {
    try {
      await triggerTestAlert();
      setTestTriggerSuccess('Test alert dispatched to all active clinical endpoints!');
      setTimeout(() => setTestTriggerSuccess(null), 4500);
    } catch (err: any) {
      notify(err.message || 'Failed to dispatch test alert');
    }
  };

  if (!isOpen) return null;

  // Filter notifications based on tab
  const filteredNotifications = notifications.filter((notif) => {
    if (activeFilter === 'unread') return !notif.isRead;
    if (activeFilter === 'critical') {
      return (
        notif.type === 'error' ||
        notif.category === 'CRITICAL' ||
        notif.title.toLowerCase().includes('emergency') ||
        notif.title.toLowerCase().includes('escalat') ||
        notif.title.toLowerCase().includes('trauma')
      );
    }
    if (activeFilter === 'roster') {
      return (
        notif.title.toLowerCase().includes('leave') ||
        notif.title.toLowerCase().includes('shift') ||
        notif.title.toLowerCase().includes('theatre') ||
        notif.title.toLowerCase().includes('assignment')
      );
    }
    return true;
  });

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-md transition-all duration-300 animate-fade-in">
      {/* Drawer backdrop dismisser */}
      <div className="absolute inset-0 cursor-pointer" onClick={onClose} />

      {/* Glassmorphic Transparent Panel */}
      <div className="relative w-full max-w-lg bg-slate-900/60 dark:bg-slate-950/70 backdrop-blur-2xl border-l border-white/15 shadow-[0_0_60px_rgba(0,0,0,0.8)] h-full flex flex-col z-10 transition-transform transform duration-300">
        
        {/* Luminous ambient top glow */}
        <div className="absolute top-0 right-0 left-0 h-40 bg-gradient-to-b from-sky-500/10 via-indigo-500/5 to-transparent pointer-events-none -z-10" />

        {/* Panel Header */}
        <div className="h-20 flex items-center justify-between px-6 border-b border-white/10 bg-white/[0.04] backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-gradient-to-tr from-sky-500/20 to-indigo-500/20 border border-sky-400/30 text-sky-400 shadow-inner">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-white tracking-wide">
                  Clinical Notifications
                </h3>
                {unreadCount > 0 && (
                  <span className="bg-gradient-to-r from-rose-500 to-red-600 text-white text-[10px] font-black px-2.5 py-0.5 rounded-full shadow-lg shadow-rose-500/30 ring-1 ring-white/20 animate-pulse">
                    {unreadCount} NEW
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-300 font-medium">Real-time trauma & rota alert stream</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition-all cursor-pointer"
            title="Close Panel"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Audio Volume & Sound Preview Station */}
        <div className="px-6 py-3 border-b border-white/10 bg-white/[0.02] backdrop-blur-lg flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
              <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072M12 6.253v11.494m-5.586-3.253H4a1 1 0 01-1-1V10a1 1 0 011-1h2.414l4.293-4.293A1 1 0 0112 5.414v13.172a1 1 0 01-1.707.707L6.414 15z" /></svg></span> Notification Audio Booster
            </span>
            <div className="flex items-center gap-1 bg-white/5 border border-white/10 p-0.5 rounded-lg">
              <button
                onClick={() => setVolumeMultiplier(1.0)}
                className={`px-2 py-0.5 text-[10px] font-bold rounded cursor-pointer transition-all ${
                  volumeMultiplier === 1.0
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                1.0x
              </button>
              <button
                onClick={() => setVolumeMultiplier(1.4)}
                className={`px-2 py-0.5 text-[10px] font-bold rounded cursor-pointer transition-all ${
                  volumeMultiplier === 1.4
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                1.4x (Loud)
              </button>
              <button
                onClick={() => setVolumeMultiplier(1.8)}
                className={`px-2 py-0.5 text-[10px] font-bold rounded cursor-pointer transition-all ${
                  volumeMultiplier === 1.8
                    ? 'bg-rose-500 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                1.8x (Max)
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => playAlert('emergency')}
              className="flex-1 py-1.5 px-2 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/30 text-rose-200 text-[10px] font-bold rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer"
              title="Test Loud Emergency Siren"
            >
              <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" /></svg></span> Test Siren
            </button>
            <button
              onClick={() => playAlert('high')}
              className="flex-1 py-1.5 px-2 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/30 text-amber-200 text-[10px] font-bold rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer"
              title="Test Loud 4-Chord Chime"
            >
              <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" /></svg></span> Test Chime (Long)
            </button>
            <button
              onClick={() => playAlert('info')}
              className="flex-1 py-1.5 px-2 bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/30 text-sky-200 text-[10px] font-bold rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer"
              title="Test Crisp Clinical Ping"
            >
              <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg></span> Test Ping
            </button>
          </div>
        </div>

        {/* Alarm Silence Controller */}
        {isAlarmActive && (
          <div className="p-4 bg-rose-500/20 border-b border-rose-500/30 backdrop-blur-xl flex items-center justify-between animate-pulse">
            <div className="flex items-center gap-2.5 text-rose-300">
              <span className="relative flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-rose-500"></span>
              </span>
              <div>
                <div className="text-xs font-black uppercase tracking-wider text-rose-200">
                  Critical Alarm Sounding
                </div>
                <div className="text-[10px] text-rose-300">Continuous emergency tone active</div>
              </div>
            </div>
            <button
              onClick={stopAllAlerts}
              className="bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white text-[11px] font-black px-4 py-2 rounded-xl transition-all shadow-lg shadow-rose-600/40 uppercase tracking-wider cursor-pointer border border-rose-400/30 active:scale-95"
            >
              Silence Alarm 
            </button>
          </div>
        )}

        {/* Filter Navigation Tabs */}
        <div className="px-6 pt-3 pb-2 border-b border-white/10 bg-white/[0.01] flex items-center gap-1.5 overflow-x-auto">
          {[
            { id: 'all', label: 'All', count: notifications.length },
            { id: 'unread', label: 'Unread', count: unreadCount },
            { id: 'critical', label: 'Critical', icon: '' },
            { id: 'roster', label: 'Leave & Rota', icon: '' },
          ].map((tab) => {
            const isActive = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveFilter(tab.id as any)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-sky-500/25 border border-sky-400/40 text-sky-200 shadow-md shadow-sky-500/10'
                    : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              >
                {tab.icon && <span>{tab.icon}</span>}
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
                    isActive ? 'bg-sky-400/30 text-white' : 'bg-white/10 text-slate-300'
                  }`}>
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Notifications Stream Container */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3.5 custom-scrollbar">
          {testTriggerSuccess && (
            <div className="p-3.5 bg-emerald-500/20 border border-emerald-500/30 text-emerald-200 text-xs rounded-2xl text-center font-bold shadow-lg shadow-emerald-500/10 backdrop-blur-xl animate-fade-in flex items-center justify-center gap-2">
              <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.5 12.75l6 6 9-13.5" /></svg></span> {testTriggerSuccess}
            </div>
          )}

          {filteredNotifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="h-16 w-16 rounded-3xl bg-white/[0.03] border border-white/10 flex items-center justify-center text-3xl mb-4 shadow-inner">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" /></svg>
              </div>
              <h4 className="text-sm font-bold text-white mb-1">No Notifications</h4>
              <p className="text-xs text-slate-400 max-w-xs">
                {activeFilter === 'unread'
                  ? 'All clinical notifications have been reviewed.'
                  : activeFilter === 'critical'
                  ? 'No critical trauma or emergency breaches reported.'
                  : 'Your notification stream is up to date.'}
              </p>
            </div>
          ) : (
            filteredNotifications.map((notif) => {
              const isEscalated =
                notif.title.toLowerCase().includes('escalat') ||
                notif.message.toLowerCase().includes('escalat') ||
                notif.type === 'error' ||
                notif.category === 'CRITICAL';

              const isUnread = !notif.isRead;

              // Parse payload if present
              let assignmentId: string | null = null;
              let category: string | null = notif.category || null;
              if (notif.payload) {
                try {
                  const parsed = typeof notif.payload === 'string' ? JSON.parse(notif.payload) : notif.payload;
                  assignmentId = parsed.data?.assignmentId || parsed.assignmentId || parsed.entityId || null;
                  if (!category) category = parsed.data?.category || parsed.category || null;
                } catch {}
              }

              const isEmergencyOrTheatre =
                category === 'EMERGENCY' ||
                category === 'THEATRE' ||
                notif.title.toLowerCase().includes('emergency') ||
                notif.title.toLowerCase().includes('theatre') ||
                notif.message.toLowerCase().includes('emergency') ||
                notif.message.toLowerCase().includes('theatre');

              const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
              const isActionDisabled = isEmergencyOrTheatre && isOffline;

              // Glass card border styling
              let cardStyle =
                'bg-white/[0.03] hover:bg-white/[0.07] border-white/10 text-slate-300';
              if (isUnread) {
                if (isEscalated) {
                  cardStyle =
                    'bg-rose-500/15 hover:bg-rose-500/20 border-rose-500/40 text-rose-100 shadow-lg shadow-rose-500/10 ring-1 ring-rose-500/30';
                } else if (notif.type === 'warning' || notif.category === 'HIGH') {
                  cardStyle =
                    'bg-amber-500/15 hover:bg-amber-500/20 border-amber-500/40 text-amber-100 shadow-lg shadow-amber-500/10';
                } else if (notif.type === 'success' || notif.title.toLowerCase().includes('approved')) {
                  cardStyle =
                    'bg-emerald-500/15 hover:bg-emerald-500/20 border-emerald-500/40 text-emerald-100 shadow-lg shadow-emerald-500/10';
                } else {
                  cardStyle =
                    'bg-sky-500/15 hover:bg-sky-500/20 border-sky-500/40 text-sky-100 shadow-lg shadow-sky-500/10';
                }
              }

              const handleAction = async (action: 'Accept' | 'Reject') => {
                let reason = undefined;
                if (action === 'Reject') {
                  const input = prompt('Please enter a rejection justification reason:');
                  if (input === null) return;
                  if (input.trim() === '') {
                    notify('Rejection requires a text justification.');
                    return;
                  }
                  reason = input;
                }
                try {
                  await acknowledgeNotification(notif.id, action, reason);
                  notify(`Notification ${action === 'Accept' ? 'Accepted' : 'Rejected'}`);
                } catch (err: any) {
                  notify(err.message || 'Action failed');
                }
              };

              return (
                <div
                  key={notif.id}
                  className={`p-4 rounded-2xl border backdrop-blur-xl transition-all duration-200 relative overflow-hidden group ${cardStyle}`}
                >
                  {/* Flashing visual banner for escalated items */}
                  {isEscalated && isUnread && (
                    <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-rose-500 via-red-400 to-rose-500 animate-pulse" />
                  )}

                  <div className="flex justify-between items-start gap-2 mb-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-base">
                        {isEscalated
                          ? ''
                          : notif.title.toLowerCase().includes('leave')
                          ? ''
                          : notif.title.toLowerCase().includes('shift')
                          ? ''
                          : notif.title.toLowerCase().includes('theatre')
                          ? ''
                          : notif.type === 'success'
                          ? ''
                          : notif.type === 'warning'
                          ? ''
                          : ''}
                      </span>
                      <h4 className="text-xs font-black text-white tracking-tight truncate max-w-[240px]">
                        {notif.title}
                      </h4>
                      {isEscalated && isUnread && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[8px] font-black bg-rose-600 text-white uppercase tracking-wider animate-bounce shadow-sm">
                          CRITICAL
                        </span>
                      )}
                      {isUnread && (
                        <span className="inline-block h-2 w-2 rounded-full bg-sky-400 shadow-sm" />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] text-slate-400 font-semibold whitespace-nowrap bg-white/5 px-2 py-0.5 rounded-md">
                        {new Date(notif.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          dismissNotification(notif.id);
                        }}
                        className="text-slate-400 hover:text-rose-400 p-1 rounded-md hover:bg-white/10 transition-all cursor-pointer"
                        title="Dismiss Notification"
                      >
                        <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-200 leading-relaxed font-normal opacity-95">
                    {notif.message}
                  </p>

                  {/* Accept/Reject controls for pending dispatch alerts */}
                  {assignmentId && isUnread && (
                    <div className="mt-3.5 pt-3 border-t border-white/10">
                      {isActionDisabled && (
                        <p className="text-[10px] text-amber-400 font-semibold mb-2 flex items-center gap-1">
                          <svg className="h-3 w-3 inline" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                          </svg>
                          Action disabled offline for critical safety
                        </p>
                      )}
                      <div className="flex gap-2">
                        <button
                          disabled={isActionDisabled}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAction('Accept');
                          }}
                          className="flex-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white text-[11px] font-black py-2 px-3 rounded-xl transition-all shadow-lg shadow-emerald-600/30 border border-emerald-400/30 active:scale-95 cursor-pointer text-center"
                        >
                          Accept
                        </button>
                        <button
                          disabled={isActionDisabled}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAction('Reject');
                          }}
                          className="flex-1 bg-rose-600 hover:bg-rose-500 disabled:opacity-30 text-white text-[11px] font-black py-2 px-3 rounded-xl transition-all shadow-lg shadow-rose-600/30 border border-rose-400/30 active:scale-95 cursor-pointer text-center"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between">
                    <span className="text-[10px] text-slate-400 font-medium">
                      {isUnread ? 'Status: Unread' : 'Status: Read'}
                    </span>
                    {isUnread && !assignmentId ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          markAsRead(notif.id);
                        }}
                        className="px-2.5 py-1 text-[10px] bg-white/10 hover:bg-white/20 text-sky-300 hover:text-white font-bold rounded-lg border border-white/10 transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                      >
                        <span>Mark as Read</span>
                        <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.5 12.75l6 6 9-13.5" /></svg></span>
                      </button>
                    ) : (
                      <span className="text-[10px] text-emerald-400 font-bold">Read</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Panel Footer Actions */}
        <div className="p-4 border-t border-white/10 bg-white/[0.03] backdrop-blur-2xl space-y-2">
          <button
            onClick={markAllAsRead}
            disabled={unreadCount === 0}
            className="w-full text-center text-xs font-black py-2.5 bg-white/10 hover:bg-white/15 disabled:opacity-40 text-white rounded-xl transition-all cursor-pointer border border-white/10 active:scale-95"
          >
            Mark All as Read ({unreadCount})
          </button>

          {(user?.roles?.includes('Administrator') || (user as any)?.role?.name === 'Administrator') && (
            <button
              onClick={handleTestAlert}
              className="w-full text-center text-xs font-black py-2.5 bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white rounded-xl transition-all cursor-pointer shadow-lg shadow-sky-600/30 border border-sky-400/30 active:scale-95 flex items-center justify-center gap-1.5"
            >
              <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg></span> Dispatch System Test Notification
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
