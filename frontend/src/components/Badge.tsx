import React from 'react';

export interface BadgeProps {
  variant?: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  children: React.ReactNode;
  className?: string;
}

export default function Badge({
  variant = 'neutral',
  children,
  className = '',
}: BadgeProps) {
  const baseStyle = 'inline-flex items-center px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider select-none';

  const variants = {
    success: 'clay-badge-success',
    warning: 'clay-badge-warning',
    danger: 'clay-badge-danger',
    info: 'clay-badge-info',
    neutral: 'clay-badge-neutral',
  };

  return (
    <span className={`${baseStyle} ${variants[variant]} ${className}`}>
      {children}
    </span>
  );
}
