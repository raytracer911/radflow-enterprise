"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { DEMO_MODE_STORAGE_KEY, installDemoMode, uninstallDemoMode } from '@/utils/demoMode';
import { useAuthStore } from '@/store/authStore';

interface DemoModeContextType {
  isDemoMode: boolean;
  toggleDemoMode: () => void;
  setDemoMode: (enabled: boolean) => void;
}

const DemoModeContext = createContext<DemoModeContextType | undefined>(undefined);

export const DemoModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const user = useAuthStore((state) => state.user);

  const role = user?.role || (user?.roles && user.roles[0]) || '';
  const isAdmin = Boolean(user && (role === 'Administrator' || (user.roles && user.roles.includes('Administrator'))));

  // Restore saved preference only for Administrators
  useEffect(() => {
    const saved = localStorage.getItem(DEMO_MODE_STORAGE_KEY) === 'true';
    if (saved && isAdmin) {
      installDemoMode();
      setIsDemoMode(true);
    } else if (user && !isAdmin) {
      uninstallDemoMode();
      localStorage.removeItem(DEMO_MODE_STORAGE_KEY);
      setIsDemoMode(false);
    }
    setHydrated(true);
  }, [user, isAdmin]);

  // Ensure demo mode is automatically turned off for non-admin users
  useEffect(() => {
    if (user && !isAdmin && isDemoMode) {
      uninstallDemoMode();
      localStorage.removeItem(DEMO_MODE_STORAGE_KEY);
      setIsDemoMode(false);
    }
  }, [user, isAdmin, isDemoMode]);

  const setDemoMode = useCallback((enabled: boolean) => {
    if (!isAdmin && enabled) {
      console.warn('[DemoMode] Access restricted to Administrators only.');
      return;
    }
    if (enabled) installDemoMode();
    else uninstallDemoMode();
    localStorage.setItem(DEMO_MODE_STORAGE_KEY, String(enabled));
    setIsDemoMode(enabled);
    window.location.reload();
  }, [isAdmin]);

  const toggleDemoMode = useCallback(() => {
    if (!isAdmin) return;
    setDemoMode(!isDemoMode);
  }, [isAdmin, isDemoMode, setDemoMode]);

  return (
    <DemoModeContext.Provider value={{ isDemoMode: isAdmin && isDemoMode, toggleDemoMode, setDemoMode }}>
      {children}

      {/* Persistent indicator — only rendered for Admin users when demo mode is active */}
      {hydrated && isAdmin && isDemoMode && (
        <button
          onClick={() => setDemoMode(false)}
          title="Demo data is active. Click to turn it off and return to live data."
          className="fixed bottom-20 left-4 md:bottom-4 z-[55] flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500 text-white text-[10px] font-black uppercase tracking-wider shadow-lg hover:bg-amber-600 transition-colors cursor-pointer"
        >
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-white" />
          </span>
          Demo Data — Not Real
          <span className="opacity-80 font-bold normal-case tracking-normal">(click to disable)</span>
        </button>
      )}
    </DemoModeContext.Provider>
  );
};

export const useDemoMode = () => {
  const context = useContext(DemoModeContext);
  if (context === undefined) {
    throw new Error('useDemoMode must be used within a DemoModeProvider');
  }
  return context;
};
