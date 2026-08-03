"use client";

import React, { useEffect, useState, useCallback } from 'react';
import { useAuthStore } from '@/store/authStore';
import { getQueuedCount, syncOfflineQueue } from '@/services/offlineQueue';

export default function PwaInitializer() {
  const { accessToken } = useAuthStore();
  const [isOnline, setIsOnline] = useState(true);
  const [queuedCount, setQueuedCount] = useState(0);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);

  // Update online status and fetch queued count
  const updateStatus = useCallback(async () => {
    setIsOnline(navigator.onLine);
    const count = await getQueuedCount();
    setQueuedCount(count);
  }, []);

  // Wrap updateStatus in a useEffect so it is stable
  useEffect(() => {
    updateStatus();
  }, [updateStatus]);

  // Sync IndexedDB queue to backend
  const syncQueue = useCallback(async () => {
    if (!accessToken || !navigator.onLine) return;
    const count = await getQueuedCount();
    if (count === 0) return;

    setSyncStatus('Synchronizing cached procedures...');
    const result = await syncOfflineQueue(accessToken, (msg) => {
      setSyncStatus(msg);
    });

    const finalCount = await getQueuedCount();
    setQueuedCount(finalCount);

    if (result.successCount > 0) {
      setSyncStatus(`Sync complete. Uploaded ${result.successCount} actions.`);
      setTimeout(() => setSyncStatus(null), 3000);
    } else {
      setSyncStatus(null);
    }
  }, [accessToken]);

  // Register service worker
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      const register = () => {
        navigator.serviceWorker.register('/sw.js')
          .then((reg) => console.log('[PWA] Service Worker registered:', reg.scope))
          .catch((err) => console.error('[PWA] Service Worker registration failed:', err));
      };

      if (document.readyState === 'complete') {
        register();
      } else {
        window.addEventListener('load', register);
        return () => window.removeEventListener('load', register);
      }
    }
  }, []);

  // Listen to network transitions
  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      await syncQueue();
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Initial check
    updateStatus();

    // Check count periodically every 4 seconds
    const interval = setInterval(async () => {
      await updateStatus();
      if (navigator.onLine) {
        await syncQueue();
      }
    }, 4000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(interval);
    };
  }, [accessToken, updateStatus, syncQueue]);

  // Trigger sync when online and token becomes available
  useEffect(() => {
    if (accessToken && isOnline) {
      syncQueue();
    }
  }, [accessToken, isOnline, syncQueue]);

  if (isOnline && queuedCount === 0 && !syncStatus) {
    return null;
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-sm w-full rf-bg-900 border border-[var(--glass-border)] rounded-xl p-4 shadow-2xl backdrop-blur-md">
      <div className="flex items-center gap-3">
        {!isOnline ? (
          <>
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
            </span>
            <div className="flex-1">
              <p className="text-xs font-bold text-[var(--foreground)]">Offline Mode Active</p>
              <p className="text-[10px] text-[var(--foreground)] opacity-70 mt-0.5">
                Saved {queuedCount} procedure modifications to IndexedDB local cache.
              </p>
            </div>
          </>
        ) : (
          <>
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500"></span>
            </span>
            <div className="flex-1">
              <p className="text-xs font-bold text-[var(--foreground)]">Network RESTORED</p>
              <p className="text-[10px] text-[var(--foreground)] opacity-70 mt-0.5">
                {syncStatus || `Syncing ${queuedCount} stashed procedures...`}
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
