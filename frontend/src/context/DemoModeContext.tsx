"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { DEMO_MODE_STORAGE_KEY, installDemoMode, uninstallDemoMode } from '@/utils/demoMode';

interface DemoModeContextType {
  isDemoMode: boolean;
  toggleDemoMode: () => void;
  setDemoMode: (enabled: boolean) => void;
}

const DemoModeContext = createContext<DemoModeContextType | undefined>(undefined);

export const DemoModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Restore the saved preference and install the interceptor before first paint
  // of any data-driven screen.
  useEffect(() => {
    const saved = localStorage.getItem(DEMO_MODE_STORAGE_KEY) === 'true';
    if (saved) {
      installDemoMode();
      setIsDemoMode(true);
    }
    setHydrated(true);
  }, []);

  const setDemoMode = useCallback((enabled: boolean) => {
    if (enabled) installDemoMode();
    else uninstallDemoMode();
    localStorage.setItem(DEMO_MODE_STORAGE_KEY, String(enabled));
    setIsDemoMode(enabled);
    // Reload so every screen refetches through (or without) the interceptor.
    window.location.reload();
  }, []);

  const toggleDemoMode = useCallback(() => {
    setDemoMode(!isDemoMode);
  }, [isDemoMode, setDemoMode]);

  return (
    <DemoModeContext.Provider value={{ isDemoMode, toggleDemoMode, setDemoMode }}>
      {children}

      {/* Persistent indicator — demo data must never be mistaken for real clinical records. */}
      {hydrated && isDemoMode && (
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
