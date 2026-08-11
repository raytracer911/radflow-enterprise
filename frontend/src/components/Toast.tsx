import React, { useEffect } from 'react';

export interface ToastProps {
  message: string;
  type?: 'success' | 'warning' | 'danger' | 'info';
  onClose: () => void;
  duration?: number;
}

export default function Toast({
  message,
  type = 'info',
  onClose,
  duration = 4000,
}: ToastProps) {
  useEffect(() => {
    const timer = setTimeout(onClose, duration);
    return () => clearTimeout(timer);
  }, [onClose, duration]);

  const borderStyles = {
    success: 'border-emerald-500/50 bg-emerald-950/20 text-emerald-300',
    warning: 'border-amber-500/50 bg-amber-950/20 text-amber-300',
    danger: 'border-rose-500/50 bg-rose-950/20 text-rose-300',
    info: 'border-sky-500/50 bg-sky-950/20 text-sky-300',
  };

  return (
    <div className={`fixed bottom-6 right-6 z-50 flex items-center justify-between gap-3 px-4 py-3 rounded-xl border backdrop-blur-md shadow-2xl ${borderStyles[type]}`}>
      <span className="text-sm font-semibold tracking-wide">{message}</span>
      <button 
        onClick={onClose} 
        className="opacity-50 hover:opacity-100 transition-all font-bold text-xs px-1 cursor-pointer"
      >
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
      </button>
    </div>
  );
}
