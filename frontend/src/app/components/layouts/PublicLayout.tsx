import React from 'react';

interface PublicLayoutProps {
  children: React.ReactNode;
}

export default function PublicLayout({ children }: PublicLayoutProps) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 px-4 font-sans text-[var(--foreground)]">
      {/* Premium Glassmorphic Backdrop Elements */}
      <div className="absolute top-1/4 left-1/4 -z-10 h-96 w-96 -translate-x-1/2 rounded-full bg-hospital-blue/15 blur-3xl opacity-60" />
      <div className="absolute bottom-1/4 right-1/4 -z-10 h-[500px] w-[500px] translate-x-1/2 rounded-full bg-teal/10 blur-3xl opacity-50" />
      
      {/* Brand Header */}
      <div className="mb-6 flex flex-col items-center select-none animate-fade-in">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 clay-btn clay-btn-primary flex items-center justify-center cursor-default pointer-events-none">
            <svg className="h-5 w-5 text-[var(--foreground)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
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

      {/* Footer Info */}
      <div className="mt-12 text-center text-[10px] text-[var(--foreground)] opacity-60 font-medium tracking-wider select-none">
        SECURE GATEWAY &bull; CLINICAL GRADE INFRASTRUCTURE
      </div>
    </div>
  );
}
