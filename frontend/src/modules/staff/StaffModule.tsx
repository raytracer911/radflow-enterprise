import React from 'react';

export default function StaffModule() {
  return (
    <div className="bg-slate-900/40 border border-slate-800 rounded-2xl p-8 relative overflow-hidden backdrop-blur-md">
      <div className="absolute top-0 right-0 -z-10 h-32 w-32 rounded-full bg-hospital-blue/15 blur-3xl" />
      <h2 className="text-xl font-extrabold text-white mb-4 uppercase tracking-wider">
        Workforce Directory Control
      </h2>
      <p className="text-slate-400 text-sm mb-6 max-w-xl">
        Manage active clinical personnel profiles, configure modality qualification credentials, and update daily scheduler active states.
      </p>
      <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950/40">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-900/60 font-semibold text-slate-300">
              <th className="p-4">Technologist</th>
              <th className="p-4">Employee Number</th>
              <th className="p-4">Department</th>
              <th className="p-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 text-slate-400">
            <tr>
              <td className="p-4 font-bold text-white">Jane Doe</td>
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
