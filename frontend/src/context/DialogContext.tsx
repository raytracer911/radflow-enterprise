"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { registerDialogHandlers } from '@/utils/dialog';

type ToastVariant = 'success' | 'error' | 'info';

interface Toast {
  id: number;
  message: string;
  variant: ToastVariant;
}

interface ConfirmState {
  isOpen: boolean;
  message: string;
  danger: boolean;
}

interface DialogContextType {
  /** Replacement for window.alert() — shows a non-blocking in-app toast. */
  notify: (message: string, variant?: ToastVariant) => void;
  /** Replacement for window.confirm() — resolves true/false. Must be awaited. */
  confirm: (message: string) => Promise<boolean>;
}

const DialogContext = createContext<DialogContextType | undefined>(undefined);

const SUCCESS_PATTERN =
  /success|successfully|updated|created|assigned|revoked|saved|completed|approved|linked|sent|deleted|cancelled|canceled|acknowledged/i;
const ERROR_PATTERN =
  /error|fail|failed|unable|invalid|cannot|can't|denied|required|missing|not found|please (fill|enter|select)|must be/i;

const inferVariant = (message: string): ToastVariant => {
  // Errors take precedence: "Failed to update successfully" is still an error.
  if (ERROR_PATTERN.test(message)) return 'error';
  if (SUCCESS_PATTERN.test(message)) return 'success';
  return 'info';
};

const DESTRUCTIVE_PATTERN = /delete|remove|revoke|cancel|permanently|terminate|retire|purge/i;

export const DialogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState>({
    isOpen: false,
    message: '',
    danger: false,
  });
  const resolverRef = useRef<((value: boolean) => void) | null>(null);
  const nextId = useRef(0);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, variant?: ToastVariant) => {
      const id = nextId.current++;
      const resolved = variant ?? inferVariant(message);
      setToasts((prev) => [...prev, { id, message, variant: resolved }]);
      // Errors linger a little longer so they can be read.
      const ttl = resolved === 'error' ? 6000 : 4000;
      setTimeout(() => dismissToast(id), ttl);
    },
    [dismissToast],
  );

  const confirm = useCallback((message: string): Promise<boolean> => {
    setConfirmState({ isOpen: true, message, danger: DESTRUCTIVE_PATTERN.test(message) });
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  const settleConfirm = useCallback((result: boolean) => {
    setConfirmState((s) => ({ ...s, isOpen: false }));
    const resolve = resolverRef.current;
    resolverRef.current = null;
    if (resolve) resolve(result);
  }, []);

  // Expose the same handlers to the module-level bridge in utils/dialog,
  // so non-hook call sites can use notify()/confirmDialog().
  useEffect(() => {
    registerDialogHandlers(notify, confirm);
  }, [notify, confirm]);

  return (
    <DialogContext.Provider value={{ notify, confirm }}>
      {children}

      {/* Toasts */}
      <div className="fixed top-4 right-4 z-[60] flex flex-col gap-2 w-[min(22rem,calc(100vw-2rem))] pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            // Inline border: .clay-card sets a `border` shorthand in plain CSS, which
            // outranks Tailwind's layered border-l-* utilities and would erase the accent.
            style={{
              borderLeftWidth: '4px',
              borderLeftStyle: 'solid',
              borderLeftColor:
                toast.variant === 'success'
                  ? '#10b981'
                  : toast.variant === 'error'
                    ? '#f43f5e'
                    : '#0284c7',
            }}
            className="pointer-events-auto clay-card px-4 py-3 flex items-start gap-3 shadow-xl animate-fade-in"
          >
            <span
              className={`shrink-0 mt-0.5 ${
                toast.variant === 'success'
                  ? 'text-emerald-500'
                  : toast.variant === 'error'
                    ? 'text-rose-500'
                    : 'text-hospital-blue'
              }`}
            >
              {toast.variant === 'success' ? (
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              ) : toast.variant === 'error' ? (
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              ) : (
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              )}
            </span>
            <p className="flex-1 text-xs font-medium text-[var(--foreground)] leading-relaxed break-words">
              {toast.message}
            </p>
            <button
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="shrink-0 p-0.5 rounded text-[var(--foreground)] opacity-40 hover:opacity-100 transition-opacity cursor-pointer"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        ))}
      </div>

      {/* Confirm dialog */}
      {confirmState.isOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="fixed inset-0" onClick={() => settleConfirm(false)} />
          <div
            role="alertdialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-md clay-card p-6 shadow-2xl"
          >
            <div className="flex items-start gap-3 mb-5">
              <span className={`shrink-0 ${confirmState.danger ? 'text-rose-500' : 'text-hospital-blue'}`}>
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[var(--foreground)] mb-1">
                  {confirmState.danger ? 'Please confirm' : 'Confirm action'}
                </h3>
                <p className="text-sm text-[var(--foreground)] opacity-80 leading-relaxed break-words">
                  {confirmState.message}
                </p>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => settleConfirm(false)}
                className="flex-1 clay-btn clay-btn-outline text-xs px-4 py-2.5"
                autoFocus
              >
                Cancel
              </button>
              <button
                onClick={() => settleConfirm(true)}
                className={`flex-1 text-white text-xs font-bold px-4 py-2.5 rounded-lg transition-colors cursor-pointer ${
                  confirmState.danger
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-hospital-blue hover:bg-sky-500'
                }`}
              >
                {confirmState.danger ? 'Yes, continue' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </DialogContext.Provider>
  );
};

export const useDialog = () => {
  const context = useContext(DialogContext);
  if (context === undefined) {
    throw new Error('useDialog must be used within a DialogProvider');
  }
  return context;
};
