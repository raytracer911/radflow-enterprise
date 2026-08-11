"use client";

import React, { useState, useEffect } from 'react';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import { useNotificationStore } from '@/store/notificationStore';
import { useAuthStore } from '@/store/authStore';
import { useAlertAudio } from '@/utils/useAlertAudio';
import { notify } from '@/utils/dialog';

export default function NotificationsPage() {
  const { user } = useAuthStore();
  const {
    notifications,
    unreadCount,
    isLoading,
    fetchNotifications,
    markAsRead,
    markAllAsRead,
    triggerTestAlert,
    acknowledgeNotification,
  } = useNotificationStore();

  const {
    isAlarmActive,
    volumeMultiplier,
    setVolumeMultiplier,
    playAlert,
    stopAllAlerts,
  } = useAlertAudio();

  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'UNREAD' | 'CRITICAL' | 'ROSTER' | 'ARCHIVED'>('ALL');
  const [isTestSubmitting, setIsTestSubmitting] = useState(false);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  const handleTestAlert = async () => {
    try {
      setIsTestSubmitting(true);
      await triggerTestAlert();
      notify('Test notification broadcasted successfully!');
    } catch (err: any) {
      notify(err.message || 'Failed to dispatch test notification');
    } finally {
      setIsTestSubmitting(false);
    }
  };

  const criticalCount = notifications.filter(
    (n) =>
      n.type === 'error' ||
      n.category === 'CRITICAL' ||
      n.title.toLowerCase().includes('emergency') ||
      n.title.toLowerCase().includes('escalat')
  ).length;

  const rosterCount = notifications.filter(
    (n) =>
      n.title.toLowerCase().includes('leave') ||
      n.title.toLowerCase().includes('shift') ||
      n.title.toLowerCase().includes('theatre')
  ).length;

  const filteredNotifications = notifications.filter((notif) => {
    // Search match
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      const matchTitle = notif.title.toLowerCase().includes(q);
      const matchBody = notif.message.toLowerCase().includes(q);
      if (!matchTitle && !matchBody) return false;
    }

    // Filter match
    if (activeFilter === 'UNREAD') return !notif.isRead;
    if (activeFilter === 'CRITICAL') {
      return (
        notif.type === 'error' ||
        notif.category === 'CRITICAL' ||
        notif.title.toLowerCase().includes('emergency') ||
        notif.title.toLowerCase().includes('escalat')
      );
    }
    if (activeFilter === 'ROSTER') {
      return (
        notif.title.toLowerCase().includes('leave') ||
        notif.title.toLowerCase().includes('shift') ||
        notif.title.toLowerCase().includes('theatre') ||
        notif.title.toLowerCase().includes('assignment')
      );
    }
    if (activeFilter === 'ARCHIVED') return notif.isRead;

    return true;
  });

  return (
    <AuthenticatedLayout>
      <div className="space-y-6 pb-12">
        {/* Top Header Card */}
        <div className="relative p-8 rounded-3xl rf-bg-900 rf-bg-950 backdrop-blur-2xl border border-white/10 shadow-2xl overflow-hidden">
          {/* Luminous background glow */}
          <div className="absolute top-0 right-0 -z-10 h-64 w-64 rounded-full bg-sky-500/15 blur-3xl" />
          <div className="absolute bottom-0 left-0 -z-10 h-48 w-48 rounded-full bg-indigo-500/15 blur-3xl" />

          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <span className="p-2.5 rounded-2xl bg-sky-500/20 border border-sky-400/30 text-sky-400 text-xl shadow-inner">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" /></svg>
                </span>
                <h1 className="text-2xl font-black text-[var(--foreground)] tracking-tight">
                  Clinical Notifications & Alert Center
                </h1>
              </div>
              <p className="text-[var(--foreground)] opacity-80 text-sm max-w-2xl leading-relaxed">
                Centralized real-time telemetry for emergency department alerts, surgical theatre assignments,
                leave request statuses, and clinical roster schedule updates.
              </p>
            </div>

            {/* Quick Actions */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={markAllAsRead}
                disabled={unreadCount === 0}
                className="px-4 py-2.5 bg-white/10 hover:bg-white/15 disabled:opacity-40 text-[var(--foreground)] text-xs font-bold rounded-xl border border-white/10 transition-all cursor-pointer active:scale-95 shadow-sm"
              >
                Mark All as Read ({unreadCount})
              </button>

              {(user?.roles?.includes('Administrator') || (user as any)?.role?.name === 'Administrator') && (
                <button
                  onClick={handleTestAlert}
                  disabled={isTestSubmitting}
                  className="px-4 py-2.5 bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white text-xs font-black rounded-xl border border-sky-400/30 transition-all shadow-lg shadow-sky-600/25 cursor-pointer active:scale-95 flex items-center gap-2"
                >
                  <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg></span> Dispatch Test Alert
                </button>
              )}
            </div>
          </div>

          {/* Stats Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-8 pt-6 border-t border-white/10">
            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 backdrop-blur-xl">
              <div className="text-xs font-bold uppercase tracking-wider text-[var(--foreground)] opacity-70 mb-1">Total Broadcasts</div>
              <div className="text-2xl font-black text-[var(--foreground)]">{notifications.length}</div>
            </div>
            <div className="p-4 rounded-2xl bg-sky-500/10 border border-sky-500/20 backdrop-blur-xl">
              <div className="text-xs font-bold uppercase tracking-wider text-sky-300 mb-1">Unread Alerts</div>
              <div className="text-2xl font-black text-sky-400">{unreadCount}</div>
            </div>
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 backdrop-blur-xl">
              <div className="text-xs font-bold uppercase tracking-wider text-rose-300 mb-1">Critical / Emergency</div>
              <div className="text-2xl font-black text-rose-400">{criticalCount}</div>
            </div>
            <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 backdrop-blur-xl">
              <div className="text-xs font-bold uppercase tracking-wider text-hospital-blue mb-1">Leave & Shifts</div>
              <div className="text-2xl font-black text-hospital-blue">{rosterCount}</div>
            </div>
          </div>
        </div>

        {/* Audio Volume & Preview Station */}
        <div className="p-6 rounded-3xl rf-bg-900 rf-bg-950 backdrop-blur-2xl border border-white/10 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-sky-500/20 to-indigo-500/20 border border-sky-400/30 flex items-center justify-center text-2xl shadow-inner">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072M12 6.253v11.494m-5.586-3.253H4a1 1 0 01-1-1V10a1 1 0 011-1h2.414l4.293-4.293A1 1 0 0112 5.414v13.172a1 1 0 01-1.707.707L6.414 15z" /></svg>
            </div>
            <div>
              <h3 className="text-sm font-black text-[var(--foreground)] uppercase tracking-wider">
                Auditory Alert Engine & Sound Booster
              </h3>
              <p className="text-xs text-[var(--foreground)] opacity-80">
                Loud hospital-grade multi-tone chime and trauma siren generator with anti-clipping limiter.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            <div className="flex items-center gap-1 bg-white/5 border border-white/10 p-1 rounded-xl">
              <span className="text-[11px] font-bold text-[var(--foreground)] opacity-80 px-2">Volume:</span>
              <button
                onClick={() => setVolumeMultiplier(1.0)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-all ${
                  volumeMultiplier === 1.0
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)]'
                }`}
              >
                1.0x (Standard)
              </button>
              <button
                onClick={() => setVolumeMultiplier(1.4)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-all ${
                  volumeMultiplier === 1.4
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)]'
                }`}
              >
                1.4x (Loud)
              </button>
              <button
                onClick={() => setVolumeMultiplier(1.8)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-all ${
                  volumeMultiplier === 1.8
                    ? 'bg-rose-500 text-white shadow-sm'
                    : 'text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)]'
                }`}
              >
                1.8x (Max Booster)
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => playAlert('emergency')}
                className="py-2 px-3 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
              >
                <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" /></svg></span> Preview Siren
              </button>
              <button
                onClick={() => playAlert('high')}
                className="py-2 px-3 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
              >
                <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" /></svg></span> Preview 4-Chord Chime
              </button>
              <button
                onClick={() => playAlert('info')}
                className="py-2 px-3 bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
              >
                <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg></span> Preview Ping
              </button>
              {isAlarmActive && (
                <button
                  onClick={stopAllAlerts}
                  className="py-2 px-3 bg-rose-600 hover:bg-rose-500 text-white text-xs font-black rounded-xl transition-all shadow-lg shadow-rose-600/30 uppercase tracking-wider cursor-pointer active:scale-95 animate-pulse"
                >
                  Silence 
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          {/* Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto p-1.5 rounded-2xl rf-bg-900 rf-bg-950 backdrop-blur-2xl border border-white/10">
            {[
              { id: 'ALL', label: 'All Notifications', count: notifications.length },
              { id: 'UNREAD', label: 'Unread', count: unreadCount },
              { id: 'CRITICAL', label: 'Critical / Emergency', count: criticalCount, icon: '' },
              { id: 'ROSTER', label: 'Leave & Rota', count: rosterCount, icon: '' },
              { id: 'ARCHIVED', label: 'Archived / Read' },
            ].map((tab) => {
              const isActive = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveFilter(tab.id as any)}
                  className={`px-4 py-2 rounded-xl text-xs font-black transition-all whitespace-nowrap cursor-pointer flex items-center gap-2 ${
                    isActive
                      ? 'bg-sky-500/30 border border-sky-400/40 text-sky-200 shadow-md shadow-sky-500/10'
                      : 'text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] hover:bg-white/5 border border-transparent'
                  }`}
                >
                  {tab.icon && <span>{tab.icon}</span>}
                  <span>{tab.label}</span>
                  {tab.count !== undefined && (
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-black ${
                      isActive ? 'bg-sky-400/30 text-white' : 'bg-white/10 text-[var(--foreground)] opacity-80'
                    }`}>
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Search Input */}
          <div className="relative min-w-[260px]">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notifications..."
              className="w-full pl-10 pr-4 py-2.5 rounded-2xl rf-bg-900 rf-bg-950 backdrop-blur-2xl border border-white/10 text-[var(--foreground)] text-xs placeholder:text-[var(--foreground)] placeholder:opacity-70 focus:outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400 transition-all"
            />
            <svg
              className="h-4 w-4 absolute left-3.5 top-3 text-[var(--foreground)] opacity-70"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
        </div>

        {/* Notifications Feed */}
        {isLoading ? (
          <div className="py-20 text-center text-[var(--foreground)] opacity-70 font-bold text-sm">
            Loading notification feed...
          </div>
        ) : filteredNotifications.length === 0 ? (
          <div className="p-16 rounded-3xl rf-bg-900 rf-bg-950 backdrop-blur-2xl border border-white/10 text-center flex flex-col items-center justify-center">
            <div className="h-16 w-16 rounded-3xl bg-white/[0.03] border border-white/10 flex items-center justify-center text-3xl mb-4 shadow-inner">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
            </div>
            <h3 className="text-base font-bold text-[var(--foreground)] mb-1">No Notifications Found</h3>
            <p className="text-xs text-[var(--foreground)] opacity-70 max-w-sm">
              {searchQuery
                ? `No notifications matched "${searchQuery}".`
                : activeFilter === 'UNREAD'
                ? 'All notifications have been reviewed and acknowledged.'
                : 'No notification records match the active filter criteria.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredNotifications.map((notif) => {
              const isEscalated =
                notif.title.toLowerCase().includes('escalat') ||
                notif.message.toLowerCase().includes('escalat') ||
                notif.type === 'error' ||
                notif.category === 'CRITICAL';

              const isUnread = !notif.isRead;

              let assignmentId: string | null = null;
              if (notif.payload) {
                try {
                  const parsed = typeof notif.payload === 'string' ? JSON.parse(notif.payload) : notif.payload;
                  assignmentId = parsed.data?.assignmentId || parsed.assignmentId || parsed.entityId || null;
                } catch {}
              }

              let cardStyle = 'rf-bg-900 hover:bg-hospital-blue/10 border-white/10 text-[var(--foreground)] opacity-80';
              if (isUnread) {
                if (isEscalated) {
                  cardStyle =
                    'bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/40 text-rose-100 shadow-xl shadow-rose-500/10 ring-1 ring-rose-500/30';
                } else if (notif.type === 'warning' || notif.category === 'HIGH') {
                  cardStyle =
                    'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-100 shadow-xl shadow-amber-500/10';
                } else if (notif.type === 'success' || notif.title.toLowerCase().includes('approved')) {
                  cardStyle =
                    'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-100 shadow-xl shadow-emerald-500/10';
                } else {
                  cardStyle =
                    'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/40 text-sky-100 shadow-xl shadow-sky-500/10';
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
                  onClick={() => isUnread && !assignmentId && markAsRead(notif.id)}
                  className={`p-5 rounded-3xl border backdrop-blur-2xl transition-all duration-300 relative overflow-hidden flex flex-col justify-between group ${
                    isUnread && !assignmentId ? 'cursor-pointer' : ''
                  } ${cardStyle}`}
                >
                  {isEscalated && isUnread && (
                    <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-rose-500 via-red-400 to-rose-500 animate-pulse" />
                  )}

                  <div>
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xl">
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
                        <div>
                          <h4 className="text-sm font-black text-[var(--foreground)] tracking-tight">
                            {notif.title}
                          </h4>
                          <span className="text-[10px] text-[var(--foreground)] opacity-70 font-semibold">
                            {new Date(notif.createdAt).toLocaleDateString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {isEscalated && isUnread && (
                          <span className="px-2 py-0.5 rounded-lg text-[9px] font-black bg-rose-600 text-white uppercase tracking-wider animate-bounce">
                            CRITICAL
                          </span>
                        )}
                        {isUnread && (
                          <span className="h-2.5 w-2.5 rounded-full bg-sky-400 shadow-lg shadow-sky-400/50" />
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-[var(--foreground)] opacity-90 leading-relaxed mt-2 font-normal">
                      {notif.message}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between">
                    <span className="text-[10px] text-[var(--foreground)] opacity-70 font-medium">
                      Status: {notif.isRead ? 'Archived / Read' : 'Unread'}
                    </span>

                    {assignmentId && isUnread ? (
                      <div className="flex gap-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAction('Accept');
                          }}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black py-1.5 px-3 rounded-xl transition-all shadow-md shadow-emerald-600/30 cursor-pointer"
                        >
                          Accept
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAction('Reject');
                          }}
                          className="bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black py-1.5 px-3 rounded-xl transition-all shadow-md shadow-rose-600/30 cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    ) : isUnread ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          markAsRead(notif.id);
                        }}
                        className="text-[11px] text-sky-400 font-bold hover:underline cursor-pointer flex items-center gap-1"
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
            })}
          </div>
        )}
      </div>
    </AuthenticatedLayout>
  );
}
