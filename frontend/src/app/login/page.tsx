"use client";

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import PublicLayout from '@/app/components/layouts/PublicLayout';
import { requestPwaPermissions } from '@/utils/pwaPermissions';

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login, error, isLoading, user, initializeAuth } = useAuthStore();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    initializeAuth();
  }, [initializeAuth]);

  useEffect(() => {
    if (user) {
      router.push('/');
    }
  }, [user, router]);

  // Handle URL parameters for quick role auto-login (e.g., ?role=admin or ?user=radiographer)
  useEffect(() => {
    const roleParam = searchParams.get('role') || searchParams.get('user');
    const autoParam = searchParams.get('auto');

    const roleMap: Record<string, { u: string; p: string }> = {
      admin: { u: 'admin', p: 'Password123!' },
      supervisor: { u: 'supervisor', p: 'Password123!' },
      radiographer: { u: 'radiographer', p: 'Password123!' },
      er: { u: 'er_user', p: 'Password123!' },
      theatre: { u: 'theatre_user', p: 'Password123!' },
      dept_admin: { u: 'dept_admin', p: 'Password123!' },
      auditor: { u: 'auditor', p: 'Password123!' },
    };

    if (roleParam && roleMap[roleParam.toLowerCase()]) {
      const creds = roleMap[roleParam.toLowerCase()];
      setUsername(creds.u);
      setPassword(creds.p);

      if (autoParam === '1' || autoParam === 'true') {
        login(creds.u, creds.p, true)
          .then(() => {
            requestPwaPermissions().catch(() => {});
            router.push('/');
          })
          .catch(() => {});
      }
    }
  }, [searchParams, login, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username || !password) {
      setLocalError('Please enter both username and password.');
      return;
    }
    setLocalError(null);
    try {
      await login(username, password, rememberMe);
      await requestPwaPermissions().catch((err) => console.warn('PWA Permissions request failed:', err));
      router.push('/');
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Unknown login error';
      console.log('Login failed:', errorMsg);
    }
  };

  const handleQuickLogin = async (u: string, p: string) => {
    setUsername(u);
    setPassword(p);
    setLocalError(null);
    try {
      await login(u, p, rememberMe);
      await requestPwaPermissions().catch(() => {});
      router.push('/');
    } catch (err) {
      console.error('Quick login failed:', err);
    }
  };

  const getValidationMessage = () => {
    const activeError = localError || error;
    if (!activeError) return null;

    const lower = activeError.toLowerCase();
    if (lower.includes('locked')) {
      return {
        title: 'Account Locked',
        desc: 'This account has been locked due to too many failed login attempts or administrator action.',
        type: 'locked',
      };
    }
    if (lower.includes('disabled') || lower.includes('inactive')) {
      return {
        title: 'Account Disabled',
        desc: 'This account is currently disabled. Please contact your department supervisor.',
        type: 'disabled',
      };
    }
    if (lower.includes('credentials') || lower.includes('invalid') || lower.includes('unauthorized')) {
      return {
        title: 'Invalid Credentials',
        desc: 'The username or password entered is incorrect. Please try again.',
        type: 'invalid',
      };
    }
    return {
      title: 'Authentication Error',
      desc: activeError,
      type: 'generic',
    };
  };

  const validation = getValidationMessage();

  const PRESET_ACCOUNTS = [
    { label: '👑 Admin', user: 'admin', pass: 'Password123!', role: 'System Admin' },
    { label: '🛡️ Supervisor', user: 'supervisor', pass: 'Password123!', role: 'Shift Supervisor' },
    { label: '🩻 Technologist', user: 'radiographer', pass: 'Password123!', role: 'Radiology Tech' },
    { label: '🚨 ER User', user: 'er_user', pass: 'Password123!', role: 'Emergency Room' },
    { label: '🏥 Theatre', user: 'theatre_user', pass: 'Password123!', role: 'Operation Suite' },
    { label: '🏢 Dept Admin', user: 'dept_admin', pass: 'Password123!', role: 'Dept Admin' },
  ];

  return (
    <PublicLayout>
      <div className="clay-card p-8 max-w-md mx-auto">
        <div className="mb-6 text-center animate-fade-in">
          <h2 className="text-3xl font-black tracking-tight text-[var(--foreground)]">
            RADFLOW ACCESS
          </h2>
          <p className="mt-2 text-sm text-[var(--foreground)] opacity-70">
            Sign in to access your clinical console
          </p>
        </div>

        {/* Validation Errors */}
        {validation && (
          <div
            className={`mb-6 p-4 rounded-xl border flex gap-3 transition-all duration-300 ${
              validation.type === 'invalid'
                ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/20 dark:border-rose-900/30 dark:text-rose-200'
                : validation.type === 'locked'
                ? 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/20 dark:border-amber-900/30 dark:text-amber-200'
                : 'bg-zinc-50 border-zinc-200 text-zinc-800 dark:bg-zinc-950/20 dark:border-zinc-900/30 dark:text-zinc-200'
            }`}
          >
            <div className="mt-0.5">
              {validation.type === 'invalid' && (
                <svg className="h-5 w-5 text-rose-600 dark:text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              )}
              {validation.type === 'locked' && (
                <svg className="h-5 w-5 text-amber-600 dark:text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
              )}
              {validation.type === 'disabled' && (
                <svg className="h-5 w-5 text-zinc-600 dark:text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                </svg>
              )}
              {validation.type === 'generic' && (
                <svg className="h-5 w-5 text-hospital-blue" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              )}
            </div>
            <div>
              <h4 className="font-semibold text-sm leading-tight">{validation.title}</h4>
              <p className="mt-1 text-xs opacity-90 leading-normal">{validation.desc}</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--foreground)] opacity-70 mb-1.5">
              Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter your username"
              className="w-full clay-input px-4 py-2.5 text-sm text-[var(--foreground)] placeholder-[var(--foreground)]/40"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--foreground)] opacity-70 mb-1.5">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full clay-input px-4 py-2.5 text-sm text-[var(--foreground)] placeholder-[var(--foreground)]/40"
            />
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--glass-border)] bg-[var(--glass-bg)] text-hospital-blue focus:ring-hospital-blue/20"
              />
              <span className="text-xs text-[var(--foreground)] opacity-70 font-medium">Remember me</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full clay-btn clay-btn-primary py-3 text-sm disabled:opacity-50 font-bold"
          >
            {isLoading ? (
              <div className="flex items-center justify-center gap-2">
                <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                <span>Signing in...</span>
              </div>
            ) : (
              'Sign In'
            )}
          </button>
        </form>

        {/* Quick Role Switcher Presets */}
        <div className="mt-8 pt-6 border-t border-[var(--glass-border)]">
          <div className="text-center mb-3">
            <span className="text-[11px] font-black uppercase tracking-widest text-[var(--foreground)] opacity-60">
              ⚡ Quick Role Auto-Login
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {PRESET_ACCOUNTS.map((acc) => (
              <button
                key={acc.user}
                type="button"
                onClick={() => handleQuickLogin(acc.user, acc.pass)}
                disabled={isLoading}
                className="p-2 rounded-xl bg-[var(--glass-bg)] border border-[var(--glass-border)] hover:bg-hospital-blue/10 hover:border-hospital-blue/30 text-left transition-all cursor-pointer group"
              >
                <div className="text-xs font-black text-[var(--foreground)] group-hover:text-hospital-blue">
                  {acc.label}
                </div>
                <div className="text-[10px] text-[var(--foreground)] opacity-50 font-mono">
                  {acc.user}
                </div>
              </button>
            ))}
          </div>
        </div>

      </div>
    </PublicLayout>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <PublicLayout>
        <div className="clay-card p-8 text-center text-sm font-semibold opacity-70">
          Loading login portal...
        </div>
      </PublicLayout>
    }>
      <LoginContent />
    </Suspense>
  );
}
