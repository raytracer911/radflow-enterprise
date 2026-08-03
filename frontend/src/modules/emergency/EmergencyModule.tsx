import React, { useState } from 'react';

interface EmergencyCase {
  id: string;
  patientId: string;
  urgency: 'STAT Trauma' | 'Critical CT' | 'Urgent X-Ray';
  modality: string;
  location: string;
  elapsedMinutes: number;
  slaMinutes: number;
  status: 'Unassigned' | 'In Dispatch' | 'Acknowledged';
}

export default function EmergencyModule() {
  const [cases, setCases] = useState<EmergencyCase[]>([
    { id: 'EMG-8941', patientId: 'PAT-90812', urgency: 'STAT Trauma', modality: 'CT Body Trauma', location: 'ED Resus Room 1', elapsedMinutes: 3, slaMinutes: 10, status: 'Unassigned' },
    { id: 'EMG-8942', patientId: 'PAT-77123', urgency: 'Critical CT', modality: 'CT Brain Non-Contrast', location: 'ED Room 4', elapsedMinutes: 8, slaMinutes: 15, status: 'In Dispatch' },
    { id: 'EMG-8943', patientId: 'PAT-44120', urgency: 'Urgent X-Ray', modality: 'Chest Portable', location: 'ICU Bed 12', elapsedMinutes: 14, slaMinutes: 30, status: 'Acknowledged' },
  ]);

  const handleDispatch = (caseId: string) => {
    setCases((prev) =>
      prev.map((c) => (c.id === caseId ? { ...c, status: 'In Dispatch' } : c))
    );
  };

  return (
    <div className="space-y-6">
      {/* Module Header Card */}
      <div className="rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-8 relative overflow-hidden backdrop-blur-md shadow-2xl">
        <div className="absolute top-0 right-0 -z-10 h-48 w-48 rounded-full bg-rose-500/10 blur-3xl animate-pulse" />
        
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="relative flex h-3.5 w-3.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-rose-500"></span>
              </span>
              <span className="text-xs font-bold uppercase tracking-wider text-rose-500 rf-font-mono">
                Live ED Telemetry Feed
              </span>
            </div>
            <h2 className="text-3xl font-extrabold text-[var(--foreground)] tracking-tight rf-font-display">
              ED Trauma Triage Board
            </h2>
            <p className="text-[var(--foreground)] opacity-70 text-sm mt-1 max-w-xl">
              Monitor real-time incoming trauma alerts, manage high-priority emergency modality routing, and override queue limitations.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="px-4 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-bold rf-font-mono flex items-center gap-2">
              <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              Auto-Routing Active
            </div>
          </div>
        </div>

        {/* Top Operational Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6">
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400">
            <span className="text-xs font-semibold uppercase tracking-wider block opacity-80">STAT Pending Cases</span>
            <span className="text-3xl font-extrabold rf-font-display mt-1 block text-rose-500">
              {cases.filter((c) => c.urgency === 'STAT Trauma').length}
            </span>
          </div>
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
            <span className="text-xs font-semibold uppercase tracking-wider block opacity-80">Avg Response SLA</span>
            <span className="text-3xl font-extrabold rf-font-display mt-1 block text-amber-400">
              4.2 <span className="text-sm font-medium">mins</span>
            </span>
          </div>
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            <span className="text-xs font-semibold uppercase tracking-wider block opacity-80">Active Technologists</span>
            <span className="text-3xl font-extrabold rf-font-display mt-1 block text-emerald-400">
              8 / 10 <span className="text-sm font-medium">On Duty</span>
            </span>
          </div>
        </div>
      </div>

      {/* Emergency Cases Queue Table */}
      <div className="rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6 backdrop-blur-md shadow-xl">
        <h3 className="text-lg font-bold text-[var(--foreground)] mb-4 rf-font-display flex items-center justify-between">
          <span>Active Emergency Requests</span>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 rf-font-mono">
            {cases.length} Requests Enqueued
          </span>
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-[var(--glass-border)] text-xs uppercase tracking-wider text-[var(--foreground)] opacity-60">
                <th className="py-3 px-4">Emergency ID</th>
                <th className="py-3 px-4">Patient Identifier</th>
                <th className="py-3 px-4">Urgency Level</th>
                <th className="py-3 px-4">Modality</th>
                <th className="py-3 px-4">Location</th>
                <th className="py-3 px-4">SLA Clock</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--glass-border)]">
              {cases.map((c) => (
                <tr key={c.id} className="hover:bg-slate-800/30 transition-colors">
                  <td className="py-4 px-4 font-bold rf-font-mono text-hospital-blue">{c.id}</td>
                  <td className="py-4 px-4 font-medium rf-font-mono">{c.patientId}</td>
                  <td className="py-4 px-4">
                    <span
                      className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${
                        c.urgency === 'STAT Trauma'
                          ? 'clay-badge-danger animate-pulse-ring'
                          : c.urgency === 'Critical CT'
                          ? 'clay-badge-warning'
                          : 'clay-badge-info'
                      }`}
                    >
                      {c.urgency}
                    </span>
                  </td>
                  <td className="py-4 px-4 font-semibold">{c.modality}</td>
                  <td className="py-4 px-4 opacity-80">{c.location}</td>
                  <td className="py-4 px-4 font-mono">
                    <span className={c.elapsedMinutes > c.slaMinutes ? 'text-rose-500 font-bold' : 'text-emerald-400 font-semibold'}>
                      {c.elapsedMinutes}m / {c.slaMinutes}m
                    </span>
                  </td>
                  <td className="py-4 px-4 text-right">
                    {c.status === 'Unassigned' ? (
                      <button
                        onClick={() => handleDispatch(c.id)}
                        className="clay-btn clay-btn-danger text-xs px-3.5 py-1.5 font-bold shadow-md hover:scale-105"
                      >
                        Auto-Dispatch
                      </button>
                    ) : (
                      <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-lg border border-emerald-500/30">
                        {c.status}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

