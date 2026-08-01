import React from 'react';

export interface CardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  hoverable?: boolean;
}

export default function Card({
  children,
  className = '',
  onClick,
  hoverable = false,
}: CardProps) {
  const clickableStyle = onClick ? 'cursor-pointer' : '';
  const hoverStyle = hoverable ? 'clay-card-hoverable' : '';

  return (
    <div
      onClick={onClick}
      className={`clay-card p-6 ${clickableStyle} ${hoverStyle} ${className}`}
    >
      {children}
    </div>
  );
}
