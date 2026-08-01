import React from 'react';

export default function EmergencyModule() {
  return (
    <div className="bg-slate-900/40 border border-slate-800 rounded-2xl p-8 relative overflow-hidden backdrop-blur-md">
      <div className="absolute top-0 right-0 -z-10 h-32 w-32 rounded-full bg-rose-500/10 blur-3xl animate-pulse" />
      <h2 className="text-xl font-extrabold text-white mb-4 uppercase tracking-wider text-rose-500 flex items-center gap-2">
        <span className="relative flex h-3 w-3">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-3 w-3 bg-rose-500"></span>
        </span>
        ED Trauma Triage Board
      </h2>
      <p className="text-slate-400 text-sm mb-6 max-w-xl">
        Monitor real-time incoming trauma alerts, manage high-priority emergency modality routing, and override queue limitations when needed.
      </p>
      <div className="p-4 bg-rose-950/20 rounded-xl border border-rose-900/40 text-xs text-rose-300">
        <strong className="block mb-1">Trauma Bypass Rule Online</strong>
        Emergency cases skip standard scheduling queues and trigger immediate auto-routing processes.
      </div>
    </div>
  );
}
