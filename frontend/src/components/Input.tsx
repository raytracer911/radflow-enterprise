import React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export default function Input({
  label,
  error,
  className = '',
  id,
  ...props
}: InputProps) {
  const inputId = id || `input-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

  return (
    <div className="w-full flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-xs font-bold uppercase tracking-wider text-[var(--foreground)] opacity-70">
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={`w-full clay-input px-3 py-2.5 text-sm text-[var(--foreground)] outline-none focus:ring-2 focus:ring-hospital-blue/30 ${
          error ? 'border-rose-500/50 focus:ring-rose-500/40' : 'focus:ring-hospital-blue/40'
        } ${className}`}
        {...props}
      />
      {error && (
        <span className="text-xs font-semibold text-rose-400 animate-fade-in">
          {error}
        </span>
      )}
    </div>
  );
}
