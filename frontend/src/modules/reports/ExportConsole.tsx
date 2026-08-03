"use client";

import React, { useState } from 'react';
import { useAuthStore } from '@/store/authStore';

export default function ExportConsole() {
  const { user, accessToken } = useAuthStore();
  const role = user?.role || (user?.roles && user.roles[0]) || 'Staff';

  const [category, setCategory] = useState<string>('workforce');
  const [format, setFormat] = useState<string>('xlsx');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

  // Role bounds: only Administrator can download Audit logs
  const isAuditAllowed = role === 'Administrator';

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;

    setIsExporting(true);
    setExportError(null);

    try {
      const queryParams = new URLSearchParams({
        category,
        format,
      });

      if (startDate) queryParams.append('startDate', startDate);
      if (endDate) queryParams.append('endDate', endDate);

      const response = await fetch(`${API_URL}/analytics/export?${queryParams.toString()}`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
        },
      });

      if (!response.ok) {
        if (response.status === 403) {
          throw new Error('Forbidden: You do not have permissions to download this report');
        }
        throw new Error('Failed to generate document export');
      }

      // Read filename from headers
      const contentDisposition = response.headers.get('Content-Disposition');
      let filename = `${category}_report_${Date.now()}.${format}`;
      if (contentDisposition) {
        const filenameMatch = contentDisposition.match(/filename="(.+)"/);
        if (filenameMatch && filenameMatch[1]) {
          filename = filenameMatch[1];
        }
      }

      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch (err: unknown) {
      console.error('[ExportConsole] Export failed:', err);
      setExportError(err instanceof Error ? err.message : 'An error occurred during report export');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6 relative overflow-hidden backdrop-blur-md">
      <div className="absolute top-0 right-0 -z-10 h-24 w-24 rounded-full bg-hospital-blue/15 blur-2xl" />
      
      <h3 className="text-sm font-extrabold text-[var(--foreground)] mb-2 uppercase tracking-wider flex items-center gap-1.5">
        <svg className="h-4.5 w-4.5 text-hospital-blue" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
        </svg>
        Compliance Export Center
      </h3>
      <p className="text-[var(--foreground)] opacity-70 text-[11px] mb-4">
        Download structured, microsecond-timestamped analytical aggregates for clinical audit records.
      </p>

      {exportError && (
        <div className="mb-4 p-2.5 bg-rose-500/10 border border-rose-500/20 text-rose-400 text-[10px] rounded-lg">
          {exportError}
        </div>
      )}

      <form onSubmit={handleExport} className="flex flex-col gap-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          
          {/* Category Dropdown */}
          <div className="flex flex-col gap-1">
            <label className="text-[9px] uppercase font-bold text-[var(--foreground)] opacity-60 tracking-wider">Report Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rf-bg-950 border border-[var(--glass-border)] text-[var(--foreground)] text-xs rounded-lg px-2.5 py-1.5 outline-none focus:border-hospital-blue"
            >
              <option value="workforce">Workforce Reports</option>
              <option value="assignment">Assignment History</option>
              <option value="emergency">Emergency Triage Logs</option>
              <option value="theatre">Operating Theatre Slots</option>
              <option value="audit" disabled={!isAuditAllowed}>
                {isAuditAllowed ? 'Audit Ledger (Admin)' : 'Audit Ledger 🔒'}
              </option>
            </select>
          </div>

          {/* Format Dropdown */}
          <div className="flex flex-col gap-1">
            <label className="text-[9px] uppercase font-bold text-[var(--foreground)] opacity-60 tracking-wider">File Format</label>
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value)}
              className="rf-bg-950 border border-[var(--glass-border)] text-[var(--foreground)] text-xs rounded-lg px-2.5 py-1.5 outline-none focus:border-hospital-blue"
            >
              <option value="xlsx">Excel Sheet (.xlsx)</option>
              <option value="csv">Raw Comma Separated (.csv)</option>
              <option value="pdf">Administrative Document (.pdf)</option>
            </select>
          </div>

          {/* Start Date */}
          <div className="flex flex-col gap-1">
            <label className="text-[9px] uppercase font-bold text-[var(--foreground)] opacity-60 tracking-wider">Start Date (Optional)</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rf-bg-950 border border-[var(--glass-border)] text-[var(--foreground)] text-xs rounded-lg px-2.5 py-1.5 outline-none focus:border-hospital-blue"
            />
          </div>

          {/* End Date */}
          <div className="flex flex-col gap-1">
            <label className="text-[9px] uppercase font-bold text-[var(--foreground)] opacity-60 tracking-wider">End Date (Optional)</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rf-bg-950 border border-[var(--glass-border)] text-[var(--foreground)] text-xs rounded-lg px-2.5 py-1.5 outline-none focus:border-hospital-blue"
            />
          </div>

        </div>

        {/* Action Button & Skeletons Progress */}
        <button
          type="submit"
          disabled={isExporting}
          className={`mt-2 w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold transition-all ${
            isExporting
              ? 'bg-hospital-blue/30 text-[var(--foreground)] opacity-80 cursor-not-allowed'
              : 'bg-hospital-blue hover:bg-sky-500 text-white shadow-lg shadow-hospital-blue/10'
          }`}
        >
          {isExporting ? (
            <>
              <svg className="animate-spin h-4 w-4 text-[var(--foreground)]" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
              </svg>
              Generating document stream...
            </>
          ) : (
            'Execute Data Export'
          )}
        </button>
      </form>
    </div>
  );
}
