import React from 'react';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  options: { label: string; value: string | number }[];
}

export default function Select({
  label,
  error,
  options,
  className = '',
  id,
  ...props
}: SelectProps) {
  const selectId = id || `select-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

  return (
    <div className="w-full flex flex-col gap-1.5">
      {label && (
        <label htmlFor={selectId} className="text-xs font-bold uppercase tracking-wider text-[var(--foreground)] opacity-70">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={`w-full clay-input px-3 py-2.5 text-sm text-[var(--foreground)] outline-none focus:ring-2 focus:ring-hospital-blue/30 ${
          error ? 'border-rose-500/50 focus:ring-rose-500/40' : 'focus:ring-hospital-blue/40'
        } ${className}`}
        {...props}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} className="rf-bg-900 text-[var(--foreground)]">
            {opt.label}
          </option>
        ))}
      </select>
      {error && (
        <span className="text-xs font-semibold text-rose-400 animate-fade-in">
          {error}
        </span>
      )}
    </div>
  );
}
