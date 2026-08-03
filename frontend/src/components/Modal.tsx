import React from 'react';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  className?: string;
}

export default function Modal({
  isOpen,
  onClose,
  title,
  children,
  className = '',
}: ModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div 
        className="fixed inset-0" 
        onClick={onClose} 
      />
      <div className={`relative w-full max-w-lg bg-[var(--glass-bg)] border border-[var(--glass-border)] rounded-2xl shadow-2xl p-6 backdrop-blur-md z-10 ${className}`}>
        {title && (
          <div className="flex items-center justify-between border-b border-[var(--glass-border)] pb-4 mb-4">
            <h3 className="text-lg font-bold text-[var(--foreground)] tracking-wide">
              {title}
            </h3>
            <button 
              onClick={onClose} 
              className="p-1 rounded-lg text-[var(--foreground)] opacity-50 hover:opacity-100 hover:bg-hospital-blue/10 transition-all cursor-pointer"
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        )}
        <div>{children}</div>
      </div>
    </div>
  );
}
