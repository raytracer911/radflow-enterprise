"use client";

import React from 'react';
import { useTheme } from '@/context/ThemeContext';

interface PublicLayoutProps {
  children: React.ReactNode;
}

export default function PublicLayout({ children }: PublicLayoutProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden rf-auth-bg px-4 font-sans text-[var(--foreground)]">
      {/* Premium Glassmorphic Backdrop Elements */}
      <div className="absolute top-1/4 left-1/4 -z-10 h-96 w-96 -translate-x-1/2 rounded-full bg-hospital-blue/15 blur-3xl opacity-60" />
      <div className="absolute bottom-1/4 right-1/4 -z-10 h-[500px] w-[500px] translate-x-1/2 rounded-full bg-teal/10 blur-3xl opacity-50" />

      {/* Theme Toggle */}
      <button
        onClick={toggleTheme}
        aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        className="absolute top-6 right-6 z-20 p-2.5 rounded-xl border border-[var(--glass-border)] bg-[var(--clay-bg)] text-[var(--foreground)] opacity-70 hover:opacity-100 hover:text-hospital-blue transition-all shadow-sm cursor-pointer"
      >
        {theme === 'dark' ? (
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
          </svg>
        ) : (
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
          </svg>
        )}
      </button>

      {/* Brand Header */}
      <div className="mb-6 flex flex-col items-center select-none animate-fade-in">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 clay-btn clay-btn-primary flex items-center justify-center cursor-default pointer-events-none">
            <svg className="h-5 w-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <span className="text-2xl font-black tracking-wider text-[var(--foreground)]">
            RADFLOW<span className="text-hospital-blue">.</span>
          </span>
        </div>
      </div>

      {/* Children Wrapper */}
      <div className="w-full max-w-md">
        {children}
      </div>

      {/* Developer Credit Footer */}
      <footer className="mt-12 text-center text-xs text-[var(--foreground)] opacity-70 font-medium tracking-wide select-none">
        RADFLOW &copy; 2026 &bull; Developed by Alif Muhammed &amp; Amin Baiju
      </footer>
    </div>
  );
}
