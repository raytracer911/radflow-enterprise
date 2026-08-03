import React from 'react';

export interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  position?: 'left' | 'right';
  widthClassName?: string;
}

export default function Drawer({
  isOpen,
  onClose,
  title,
  children,
  position = 'right',
  widthClassName = 'max-w-md',
}: DrawerProps) {
  if (!isOpen) return null;

  const positionStyles = position === 'left' ? 'left-0' : 'right-0';

  return (
    <div className="fixed inset-0 z-50 flex overflow-hidden animate-fade-in">
      <div 
        className="absolute inset-0 bg-black/60 backdrop-blur-xs transition-opacity" 
        onClick={onClose} 
      />
      <div className={`absolute inset-y-0 ${positionStyles} flex w-full ${widthClassName} bg-[var(--clay-bg)] border-l border-[var(--glass-border)] shadow-2xl backdrop-blur-md z-10 flex-col overflow-y-auto`}>
        <div className="flex h-16 items-center justify-between px-6 border-b border-[var(--glass-border)]">
          <h2 className="text-lg font-bold text-[var(--foreground)] tracking-wide">
            {title}
          </h2>
          <button 
            onClick={onClose} 
            className="clay-btn clay-btn-ghost p-1 cursor-pointer"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="flex-1 p-6">{children}</div>
      </div>
    </div>
  );
}
