import React from 'react';

export default function StaffModule() {
  return (
    <div className="rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-8 relative overflow-hidden backdrop-blur-md">
      <div className="absolute top-0 right-0 -z-10 h-32 w-32 rounded-full bg-hospital-blue/15 blur-3xl" />
      <h2 className="text-xl font-extrabold text-[var(--foreground)] mb-4 uppercase tracking-wider">
        Workforce Directory Control
      </h2>
      <p className="text-[var(--foreground)] opacity-70 text-sm mb-6 max-w-xl">
        Manage active clinical personnel profiles, configure modality qualification credentials, and update daily scheduler active states.
      </p>
      <div className="border border-[var(--glass-border)] rounded-xl overflow-hidden rf-bg-950">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[var(--glass-border)] rf-bg-900 font-semibold text-[var(--foreground)] opacity-80">
              <th className="p-4">Technologist</th>
              <th className="p-4">Employee Number</th>
              <th className="p-4">Department</th>
              <th className="p-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 text-[var(--foreground)] opacity-70">
            <tr>
              <td className="p-4 font-bold text-[var(--foreground)]">Jane Doe</td>
              <td className="p-4 font-mono">EMP-00192</td>
              <td className="p-4">Radiology - ED Suite</td>
              <td className="p-4"><span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-xs">Active</span></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
