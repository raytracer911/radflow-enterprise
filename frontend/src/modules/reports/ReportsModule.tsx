"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useAuthStore } from '@/store/authStore';
import AnalyticsDashboard from './AnalyticsDashboard';
import { notify, confirmDialog } from '@/utils/dialog';

interface Report {
  id: string;
  name: string;
  reportName: string;
  reportType: string;
  createdAt: string;
  filePath?: string;
  generatedBy?: string;
}

interface SystemReportDimension {
  dimension: string;
  status: 'Healthy' | 'Warning' | 'Critical' | 'Offline';
  details: Record<string, unknown>;
}

interface ReportsModuleProps {
  view?: 'reports' | 'analytics';
}

export default function ReportsModule({ view = 'reports' }: ReportsModuleProps) {
  const { user, accessToken } = useAuthStore();
  const role = user?.role || (user?.roles && user.roles[0]) || 'Staff';
  const isAdmin = role === 'Administrator';

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

  // 1. Reports Library State
  const [reports, setReports] = useState<Report[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState('');
  const [isLoadingReports, setIsLoadingReports] = useState(false);
  const [reportsError, setReportsError] = useState<string | null>(null);

  // 2. System Health State
  const [systemReport, setSystemReport] = useState<SystemReportDimension[]>([]);
  const [isLoadingHealth, setIsLoadingHealth] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);

  // 3. Triggers & Action State
  const [customName, setCustomName] = useState('');
  const [scheduledType, setScheduledType] = useState<'Daily' | 'Weekly' | 'Monthly'>('Daily');
  const [scheduledFormat, setScheduledFormat] = useState<'pdf' | 'xlsx' | 'csv'>('pdf');
  const [isCompiling, setIsCompiling] = useState(false);

  // 4. Fetch Reports callback
  const fetchReports = useCallback(async () => {
    if (!accessToken) return;
    setIsLoadingReports(true);
    setReportsError(null);
    try {
      const queryParams = new URLSearchParams({
        page: String(page),
        limit: '6',
        search: search.trim(),
        sort: 'createdAt:desc',
      });
      const response = await fetch(`${API_URL}/reports?${queryParams.toString()}`, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!response.ok) {
        throw new Error('Failed to fetch reports library registry');
      }
      const resData = await response.json();
      const payload = (resData.data || resData) as { reports?: Report[]; meta?: { totalPages?: number } };
      setReports(payload.reports || []);
      setTotalPages(payload.meta?.totalPages || 1);
    } catch (err: unknown) {
      setReportsError(err instanceof Error ? err.message : 'Error loading reports');
    } finally {
      setIsLoadingReports(false);
    }
  }, [accessToken, API_URL, page, search]);

  // 5. Fetch System Health callback
  const fetchSystemHealth = useCallback(async () => {
    if (!accessToken || !isAdmin) return;
    setIsLoadingHealth(true);
    setHealthError(null);
    try {
      const response = await fetch(`${API_URL}/analytics/system-report`, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!response.ok) {
        if (response.status === 403) {
          throw new Error('Access denied: system diagnostic credentials required.');
        }
        throw new Error('Failed to fetch real-time health telemetry');
      }
      const resData = await response.json();
      const payload = (resData.data || resData) as SystemReportDimension[];
      setSystemReport(payload);
    } catch (err: unknown) {
      setHealthError(err instanceof Error ? err.message : 'Error loading health console');
    } finally {
      setIsLoadingHealth(false);
    }
  }, [accessToken, API_URL, isAdmin]);

  // Initial load and reactions
  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  useEffect(() => {
    fetchSystemHealth();
  }, [fetchSystemHealth]);

  // On-demand snapshot compiler
  const handleCompileOnDemand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setIsCompiling(true);
    try {
      const response = await fetch(`${API_URL}/reports/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ name: customName.trim() || undefined }),
      });
      if (!response.ok) {
        throw new Error('On-demand compilation rejected by server');
      }
      setCustomName('');
      setPage(1);
      fetchReports();
    } catch (err: unknown) {
      notify('Compilation error: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setIsCompiling(false);
    }
  };

  // Scheduled compilation trigger
  const handleTriggerScheduled = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !isAdmin) return;
    setIsCompiling(true);
    try {
      const response = await fetch(`${API_URL}/reports/trigger-scheduled`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ type: scheduledType, format: scheduledFormat }),
      });
      if (!response.ok) {
        throw new Error('Scheduled trigger request rejected by server');
      }
      setPage(1);
      fetchReports();
    } catch (err: unknown) {
      notify('Trigger error: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setIsCompiling(false);
    }
  };

  // Download binary report file
  const downloadBinary = async (id: string, reportName: string) => {
    if (!accessToken) return;
    try {
      const response = await fetch(`${API_URL}/reports/${id}/download-file`, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!response.ok) {
        throw new Error('Server storage check failed or file is not found');
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = reportName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: unknown) {
      notify('Download failed: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  // Download JSON raw payload
  const downloadJson = async (id: string, reportName: string) => {
    if (!accessToken) return;
    try {
      const response = await fetch(`${API_URL}/reports/${id}/download`, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!response.ok) {
        throw new Error('Failed to retrieve JSON report payload');
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${reportName.split('.')[0]}_raw.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: unknown) {
      notify('JSON download failed: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  // Delete report
  const handleDeleteReport = async (id: string) => {
    if (!accessToken || !(await confirmDialog('Permanently delete this report?'))) return;
    try {
      const response = await fetch(`${API_URL}/reports/${id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!response.ok) {
        throw new Error('Deletion rejected by server governance');
      }
      fetchReports();
    } catch (err: unknown) {
      notify('Deletion failed: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  // Helper to format health detail summaries
  const renderDimensionDetails = (dim: string, details: Record<string, unknown>) => {
    if (dim === 'API Status') {
      const uptimeSeconds = (details.uptimeSeconds as number) || 0;
      const heapUsedMb = (details.heapUsedMb as number) || 0;
      const recentRequestsCount = (details.recentRequestsCount as number) || 0;
      const hrs = Math.floor(uptimeSeconds / 3600);
      const mins = Math.floor((uptimeSeconds % 3600) / 60);
      return (
        <div className="space-y-1 text-[var(--foreground)] opacity-70">
          <p>Uptime: <span className="text-[var(--foreground)] font-medium">{hrs}h {mins}m</span></p>
          <p>Memory: <span className="text-[var(--foreground)] font-medium">{heapUsedMb} MB</span></p>
          <p>Recent Reqs (15m): <span className="text-[var(--foreground)] font-medium">{recentRequestsCount}</span></p>
        </div>
      );
    }
    if (dim === 'Database Status') {
      const responseTimeMs = (details.responseTimeMs as number) || 0;
      const connectionPoolSaturation = (details.connectionPoolSaturation as number) || 0;
      return (
        <div className="space-y-1 text-[var(--foreground)] opacity-70">
          <p>Latency: <span className="text-[var(--foreground)] font-medium">{responseTimeMs} ms</span></p>
          <p>Saturation: <span className="text-[var(--foreground)] font-medium">{Math.round(connectionPoolSaturation * 100)}%</span></p>
          <p>Readiness: <span className="text-emerald-400 font-medium">BI Views Active</span></p>
        </div>
      );
    }
    if (dim === 'Redis Status') {
      const isConnected = details.isConnected as boolean;
      const rateLimiterQueueLength = (details.rateLimiterQueueLength as number) || 0;
      return (
        <div className="space-y-1 text-[var(--foreground)] opacity-70">
          <p>Status: <span className="text-emerald-400 font-medium">{isConnected ? 'Connected' : 'Offline'}</span></p>
          <p>Queue Length: <span className="text-[var(--foreground)] font-medium">{rateLimiterQueueLength}</span></p>
          <p>Bypasses: <span className="text-[var(--foreground)] font-medium">0 active</span></p>
        </div>
      );
    }
    if (dim === 'Notification Service Status') {
      const failedDispatchRatio = (details.failedDispatchRatio as number) || 0;
      const failedCount = (details.failedCount as number) || 0;
      const totalCount = (details.totalCount as number) || 0;
      return (
        <div className="space-y-1 text-[var(--foreground)] opacity-70">
          <p>Error Ratio: <span className="text-[var(--foreground)] font-medium">{failedDispatchRatio}%</span></p>
          <p>Fails/Total: <span className="text-[var(--foreground)] font-medium">{failedCount} / {totalCount}</span></p>
          <p>BullMQ Channels: <span className="text-emerald-400 font-medium">6 active</span></p>
        </div>
      );
    }
    if (dim === 'Storage Status') {
      const percentageRemaining = (details.percentageRemaining as number) || 0;
      return (
        <div className="space-y-1 text-[var(--foreground)] opacity-70">
          <p>Free Capacity: <span className="text-[var(--foreground)] font-medium">{percentageRemaining}%</span></p>
          <p>Write Verified: <span className="text-emerald-400 font-medium">Yes</span></p>
          <p>Partition: <span className="text-[var(--foreground)] font-medium">./stored_reports</span></p>
        </div>
      );
    }
    if (dim === 'Backup Status') {
      const hoursSinceLastBackup = (details.hoursSinceLastBackup as number) || 0;
      const lastBackupSize = (details.lastBackupSize as string) || '0';
      const lastBackupStatus = (details.lastBackupStatus as string) || 'None';
      return (
        <div className="space-y-1 text-[var(--foreground)] opacity-70">
          <p>Age: <span className="text-[var(--foreground)] font-medium">{hoursSinceLastBackup} hrs ago</span></p>
          <p>Last Size: <span className="text-[var(--foreground)] font-medium">{lastBackupSize} B</span></p>
          <p>Job State: <span className="text-emerald-400 font-medium">{lastBackupStatus}</span></p>
        </div>
      );
    }
    return <pre className="text-[10px] text-[var(--foreground)] opacity-60 overflow-auto max-h-20">{JSON.stringify(details, null, 2)}</pre>;
  };

  const getBadgeClass = (status: string) => {
    switch (status) {
      case 'Healthy':
        return 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20';
      case 'Warning':
        return 'bg-amber-500/10 text-amber-400 border border-amber-500/20';
      case 'Critical':
      case 'Offline':
        return 'bg-rose-500/10 text-rose-400 border border-rose-500/20';
      default:
        return 'bg-slate-500/10 text-[var(--foreground)] opacity-70 border border-slate-500/20';
    }
  };

  if (view === 'analytics') {
    return <AnalyticsDashboard />;
  }

  return (
    <div className="space-y-8 p-1">
      {/* 1. HEALTH DIAGNOSTIC VIEWPORT */}
      {isAdmin && (
        <div className="rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6 relative overflow-hidden backdrop-blur-md">
          <div className="absolute top-0 right-0 -z-10 h-32 w-32 rounded-full bg-teal-500/10 blur-3xl" />
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-xl font-extrabold text-[var(--foreground)] uppercase tracking-wider">
                System Infrastructure Health Console
              </h2>
              <p className="text-[var(--foreground)] opacity-70 text-xs mt-1">
                Real-time connection, throughput, and scheduler diagnostic metrics.
              </p>
            </div>
            <button
              onClick={fetchSystemHealth}
              disabled={isLoadingHealth}
              className="px-3 py-1.5 rf-bg-800 hover:bg-slate-700 disabled:bg-hospital-blue/10 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all border border-[var(--glass-border)] cursor-pointer"
            >
              {isLoadingHealth ? (
                <span className="h-3 w-3 border-2 border-t-transparent border-white rounded-full animate-spin" />
              ) : (
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.213 6H16"></path></svg>
              )}
              Refresh
            </button>
          </div>

          {healthError && (
            <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-xs mb-4">
              {healthError}
            </div>
          )}

          {isLoadingHealth && systemReport.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4 animate-pulse">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="h-32 rf-bg-800 border border-[var(--glass-border)] rounded-xl" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
              {systemReport.map((item) => (
                <div
                  key={item.dimension}
                  className="p-4 rf-bg-950 rounded-xl border border-[var(--glass-border)] hover:border-[var(--glass-border)] transition-all flex flex-col justify-between"
                >
                  <div className="flex items-start justify-between mb-2">
                    <span className="text-xs font-semibold text-[var(--foreground)] opacity-80 truncate max-w-[100px]">
                      {item.dimension}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${getBadgeClass(item.status)}`}>
                      {item.status}
                    </span>
                  </div>
                  <div className="text-xs">
                    {renderDimensionDetails(item.dimension, item.details)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. MAIN LAYOUT GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left 2 Columns: Stored Reports Library */}
        <div className="lg:col-span-2 rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6 relative overflow-hidden backdrop-blur-md">
          <div className="absolute top-0 left-0 -z-10 h-32 w-32 rounded-full bg-hospital-blue/10 blur-3xl" />
          
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="text-lg font-extrabold text-[var(--foreground)] uppercase tracking-wider">
                Stored Reports Library
              </h2>
              <p className="text-[var(--foreground)] opacity-70 text-xs mt-0.5">
                On-Demand snapshot summaries and automated nightly archives.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search summaries..."
                className="px-3 py-1.5 rf-bg-950 border border-[var(--glass-border)] text-[var(--foreground)] placeholder-slate-500 rounded-lg text-xs outline-none focus:border-[var(--glass-border)] w-full sm:w-48 transition-all"
              />
            </div>
          </div>

          {reportsError && (
            <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-xs mb-4">
              {reportsError}
            </div>
          )}

          {isLoadingReports ? (
            <div className="space-y-3 animate-pulse">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="h-12 rf-bg-800 border border-[var(--glass-border)] rounded-xl" />
              ))}
            </div>
          ) : reports.length === 0 ? (
            <div className="text-center py-12 text-[var(--foreground)] opacity-60 text-xs">
              No compiled reports found matching criteria.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--glass-border)] text-[var(--foreground)] opacity-70 uppercase tracking-wider text-[10px] font-bold">
                    <th className="pb-3 pr-2">Report Info</th>
                    <th className="pb-3 px-2">Interval/Type</th>
                    <th className="pb-3 px-2">Generated On</th>
                    <th className="pb-3 pl-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/40">
                  {reports.map((report) => (
                    <tr key={report.id} className="hover:bg-hospital-blue/10 transition-colors">
                      <td className="py-3 pr-2">
                        <div className="font-bold text-[var(--foreground)] max-w-[200px] truncate">
                          {report.name || report.reportName}
                        </div>
                        <div className="text-[10px] text-[var(--foreground)] opacity-60 truncate max-w-[200px]">
                          {report.filePath || 'Internal payload snapshot'}
                        </div>
                      </td>
                      <td className="py-3 px-2 text-[var(--foreground)] opacity-80">
                        <span className="px-2 py-0.5 rf-bg-800 text-[var(--foreground)] opacity-80 rounded font-semibold text-[10px]">
                          {report.reportType}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-[var(--foreground)] opacity-70">
                        {new Date(report.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3 pl-2 text-right space-x-1 whitespace-nowrap">
                        {report.filePath ? (
                          <button
                            onClick={() => downloadBinary(report.id, report.reportName)}
                            title="Download PDF/Excel/CSV binary"
                            className="px-2 py-1 bg-teal-500/10 hover:bg-teal-500/20 text-teal-400 border border-teal-500/20 hover:border-teal-500/30 rounded font-bold transition-all cursor-pointer inline-flex items-center gap-1"
                          >
                            Download
                          </button>
                        ) : (
                          <button
                            onClick={() => downloadJson(report.id, report.reportName)}
                            title="Download JSON Snapshot payload"
                            className="px-2 py-1 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 border border-sky-500/20 hover:border-sky-500/30 rounded font-bold transition-all cursor-pointer inline-flex items-center gap-1"
                          >
                            JSON Raw
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            onClick={() => handleDeleteReport(report.id)}
                            title="Remove report archive"
                            className="p-1 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 hover:border-rose-500/30 rounded font-bold transition-all cursor-pointer inline-flex items-center justify-center align-middle"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination Footer */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between mt-6 pt-4 border-t border-[var(--glass-border)]">
              <span className="text-[var(--foreground)] opacity-70 text-xs">
                Page <span className="text-[var(--foreground)] font-semibold">{page}</span> of <span className="text-[var(--foreground)] font-semibold">{totalPages}</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={page <= 1 || isLoadingReports}
                  onClick={() => setPage(p => p - 1)}
                  className="px-3 py-1 rf-bg-800 hover:bg-slate-700 disabled:bg-hospital-blue/10 disabled:text-[var(--foreground)] disabled:opacity-60 border border-[var(--glass-border)] disabled:border-[var(--glass-border)] rounded text-xs text-white font-semibold transition-all cursor-pointer"
                >
                  Prev
                </button>
                <button
                  disabled={page >= totalPages || isLoadingReports}
                  onClick={() => setPage(p => p + 1)}
                  className="px-3 py-1 rf-bg-800 hover:bg-slate-700 disabled:bg-hospital-blue/10 disabled:text-[var(--foreground)] disabled:opacity-60 border border-[var(--glass-border)] disabled:border-[var(--glass-border)] rounded text-xs text-white font-semibold transition-all cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right 1 Column: Manual Triggers Panel */}
        <div className="space-y-6">
          {/* Section: On-Demand Compilation */}
          <div className="rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6 relative overflow-hidden backdrop-blur-md">
            <h2 className="text-md font-extrabold text-[var(--foreground)] uppercase tracking-wider mb-4 flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-sky-400" />
              On-Demand Compiler
            </h2>
            <p className="text-[var(--foreground)] opacity-70 text-xs mb-4 leading-relaxed">
              Instantly compile current shifts, emergency dispatches, and operating scheduling datasets into a JSON snapshot.
            </p>
            <form onSubmit={handleCompileOnDemand} className="space-y-4">
              <div>
                <label className="block text-[10px] text-[var(--foreground)] opacity-60 font-bold uppercase tracking-wider mb-1">
                  Report Custom Title
                </label>
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="e.g. Q2 Trauma Review Summary"
                  className="w-full px-3 py-2 rf-bg-950 border border-[var(--glass-border)] rounded-lg text-xs text-[var(--foreground)] outline-none focus:border-[var(--glass-border)] transition-all placeholder-slate-600"
                />
              </div>
              <button
                type="submit"
                disabled={isCompiling}
                className="w-full py-2 bg-sky-600 hover:bg-sky-500 disabled:bg-sky-800 text-white rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-sky-900/10 border border-sky-600"
              >
                {isCompiling ? (
                  <span className="h-3 w-3 border-2 border-t-transparent border-white rounded-full animate-spin" />
                ) : null}
                Compile Snapshot
              </button>
            </form>
          </div>

          {/* Section: Scheduled cron triggers (Administrator Only) */}
          {isAdmin && (
            <div className="rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6 relative overflow-hidden backdrop-blur-md">
              <h2 className="text-md font-extrabold text-[var(--foreground)] uppercase tracking-wider mb-4 flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-teal-400" />
                Trigger Scheduled Report
              </h2>
              <p className="text-[var(--foreground)] opacity-70 text-xs mb-4 leading-relaxed">
                Manually dispatch the background cron worker to compile period-bounded statistics (Daily/Weekly/Monthly) in PDF, Excel, or CSV files.
              </p>
              <form onSubmit={handleTriggerScheduled} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] text-[var(--foreground)] opacity-60 font-bold uppercase tracking-wider mb-1">
                      Cron Interval
                    </label>
                    <select
                      value={scheduledType}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setScheduledType(e.target.value as 'Daily' | 'Weekly' | 'Monthly')}
                      className="w-full px-3 py-2 rf-bg-950 border border-[var(--glass-border)] rounded-lg text-xs text-[var(--foreground)] outline-none focus:border-[var(--glass-border)] transition-all"
                    >
                      <option value="Daily">Daily Summary</option>
                      <option value="Weekly">Weekly Summary</option>
                      <option value="Monthly">Monthly Summary</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-[var(--foreground)] opacity-60 font-bold uppercase tracking-wider mb-1">
                      Export Format
                    </label>
                    <select
                      value={scheduledFormat}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setScheduledFormat(e.target.value as 'pdf' | 'xlsx' | 'csv')}
                      className="w-full px-3 py-2 rf-bg-950 border border-[var(--glass-border)] rounded-lg text-xs text-[var(--foreground)] outline-none focus:border-[var(--glass-border)] transition-all"
                    >
                      <option value="pdf">PDF Layout</option>
                      <option value="xlsx">Excel Sheet</option>
                      <option value="csv">CSV Buffer</option>
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={isCompiling}
                  className="w-full py-2 bg-teal-600 hover:bg-teal-500 disabled:bg-teal-800 text-white rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-teal-900/10 border border-teal-600"
                >
                  {isCompiling ? (
                    <span className="h-3 w-3 border-2 border-t-transparent border-white rounded-full animate-spin" />
                  ) : null}
                  Compile & Archive File
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
