"use client";

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

interface StaffProfile {
  id: string;
  firstName: string;
  lastName: string;
  availability: string;
  status: string;
  activeShift?: {
    name: string;
    startTime: string;
    endTime: string;
  } | null;
}

interface EmergencyRequest {
  id: string;
  patientId: string;
  location: string;
  modality: string;
  triagePriority: number;
  status: string;
  createdAt: string;
  isAcknowledged: boolean;
  acknowledgedAt?: string | null;
}

interface StaffUtilizationMetric {
  technologistId: string;
  name: string;
  status: string;
  availability: string;
  activeShiftName: string;
  shiftMinutes: number;
  procedureMinutes: number;
  utilizationRate: number;
}

interface TurnaroundMetric {
  meanMinutes: number;
  totalCount: number;
}

interface ModalityDistributionMetric {
  CT: number;
  MRI: number;
  X_RAY: number;
}

interface KpiData {
  staffUtilization: StaffUtilizationMetric[];
  turnaroundPerformance: TurnaroundMetric;
  modalityVolume: {
    daily: ModalityDistributionMetric;
    weekly: ModalityDistributionMetric;
    monthly: ModalityDistributionMetric;
  };
}

interface ReportRecord {
  id: string;
  name: string;
  reportType: string;
  createdAt: string;
}

export default function SupervisorDashboard() {
  const router = useRouter();
  const { user, initializeAuth, accessToken } = useAuthStore();

  const [staff, setStaff] = useState<StaffProfile[]>([]);
  const [emergencies, setEmergies] = useState<EmergencyRequest[]>([]);
  const [kpis, setKpis] = useState<KpiData | null>(null);
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCompiling, setIsCompiling] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Force tick for timer updates
  const [, setTick] = useState(0);

  useEffect(() => {
    initializeAuth();
  }, [initializeAuth]);

  useEffect(() => {
    if (!user && !localStorage.getItem('access_token')) {
      router.push('/login');
      return;
    }
    if (user && !user.roles.some(r => ['Administrator', 'Supervisor'].includes(r))) {
      router.push('/');
    }
  }, [user, router]);

  const fetchData = useCallback(async () => {
    if (!accessToken) return;
    try {
      // 1. Fetch staff
      const staffRes = await fetch(`${API_URL}/staff`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!staffRes.ok) throw new Error('Failed to load staff list');
      const staffData = await staffRes.json();
      setStaff(Array.isArray(staffData.data) ? staffData.data : Array.isArray(staffData) ? staffData : []);

      // 2. Fetch emergencies
      const emRes = await fetch(`${API_URL}/emergency`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!emRes.ok) throw new Error('Failed to load emergency requests');
      const emData = await emRes.json();
      setEmergies(Array.isArray(emData.data) ? emData.data : Array.isArray(emData.requests) ? emData.requests : Array.isArray(emData) ? emData : []);

      // 4. Fetch KPIs
      const kpiRes = await fetch(`${API_URL}/analytics/kpis`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (kpiRes.ok) {
        const kpiData = await kpiRes.json();
        setKpis(kpiData.data || kpiData);
      }

      // 5. Fetch Reports list
      const reportsRes = await fetch(`${API_URL}/reports`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (reportsRes.ok) {
        const reportsData = await reportsRes.json();
        setReports(Array.isArray(reportsData.data) ? reportsData.data : Array.isArray(reportsData) ? reportsData : []);
      }

      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error fetching telemetry data');
    } finally {
      setIsLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (accessToken) {
      fetchData();
      const interval = setInterval(fetchData, 4000);
      return () => clearInterval(interval);
    }
  }, [accessToken, fetchData]);

  // Tick timer
  useEffect(() => {
    const interval = setInterval(() => {
      setTick((t) => t + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleCompileReport = async () => {
    if (!accessToken) return;
    setIsCompiling(true);
    try {
      const res = await fetch(`${API_URL}/reports/compile`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error('Failed to compile performance report');
      
      // Re-fetch reports list
      const reportsRes = await fetch(`${API_URL}/reports`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (reportsRes.ok) {
        const reportsData = await reportsRes.json();
        setReports(reportsData.data || reportsData);
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to compile report');
    } finally {
      setIsCompiling(false);
    }
  };

  const handleDownload = async (reportId: string, reportName: string) => {
    if (!accessToken) return;
    try {
      const res = await fetch(`${API_URL}/reports/${reportId}/download`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      if (!res.ok) throw new Error('Failed to download report data');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const sanitized = reportName.replace(/[^a-z0-9]/gi, '_').toLowerCase();
      a.download = `report_${sanitized}_${reportId}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Download failed');
    }
  };

  // Compute allocation metrics with array guards
  const staffList = Array.isArray(staff) ? staff : [];
  const activeStaff = staffList.filter(s => s.status === 'Active' && s.availability !== 'Off Duty');
  const busyStaff = activeStaff.filter(s => s.availability === 'Busy');
  const allocationPct = activeStaff.length > 0 ? Math.round((busyStaff.length / activeStaff.length) * 100) : 0;

  // Active cases (both Emergency and Theatre) with array guards
  const emergenciesList = Array.isArray(emergencies) ? emergencies : [];
  const activeEmergencies = emergenciesList.filter(r => r.status === 'Assigned' || r.status === 'Processing');
  const pendingEmergencies = emergenciesList.filter(r => r.status === 'Pending');

  // Workload balancing metrics
  const activeUtilizations = Array.isArray(kpis?.staffUtilization) 
    ? kpis.staffUtilization.filter(u => u.status === 'Active' && u.availability !== 'Off Duty') 
    : [];
  const totalUtilRate = activeUtilizations.reduce((acc, u) => acc + u.utilizationRate, 0);
  const avgUtilization = activeUtilizations.length > 0 ? Math.round(totalUtilRate / activeUtilizations.length) : 0;

  // Workload fairness calculation
  let fairnessScore = 100;
  if (activeUtilizations.length > 1) {
    const rates = activeUtilizations.map(u => u.utilizationRate);
    const maxRate = Math.max(...rates);
    const minRate = Math.min(...rates);
    const diff = maxRate - minRate;
    fairnessScore = Math.max(0, Math.round(100 - diff));
  }

  return (
    <AuthenticatedLayout>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-black tracking-tight text-white uppercase flex items-center gap-2">
          Supervisor Command Console
        </h1>
        <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400 bg-emerald-950/20 border border-emerald-900/50 px-3 py-1.5 rounded-full">
          Realtime Analytics
        </div>
      </div>
        {errorMsg && (
          <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-200 text-sm">
            {errorMsg}
          </div>
        )}

        {isLoading ? (
          <div className="text-center py-20 text-slate-500">Loading system metrics...</div>
        ) : (
          <>
            {/* Top row - Statistics */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              
              {/* Staff Allocation Card */}
              <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between">
                <div>
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Staff Allocation</h3>
                  <p className="text-3xl font-extrabold text-white">{allocationPct}%</p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {busyStaff.length} of {activeStaff.length} active technologists busy
                  </p>
                </div>
                <div className="mt-4 h-1.5 w-full bg-slate-900 rounded-full overflow-hidden">
                  <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${allocationPct}%` }} />
                </div>
              </div>

              {/* Trauma Response Average Card */}
              <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between">
                <div>
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Trauma Response Avg</h3>
                  <div className="flex items-baseline gap-2">
                    <p className="text-3xl font-extrabold text-white">
                      {kpis?.turnaroundPerformance?.meanMinutes ?? 0} <span className="text-sm font-normal text-slate-400">min</span>
                    </p>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Mean acknowledgement turnaround (total: {kpis?.turnaroundPerformance?.totalCount ?? 0})
                  </p>
                </div>
                <div className="mt-4 flex items-center gap-1.5">
                  <span className={`h-2 w-2 rounded-full ${
                    (kpis?.turnaroundPerformance?.meanMinutes ?? 0) < 15 ? 'bg-emerald-500' : 'bg-amber-500'
                  }`} />
                  <span className="text-[10px] font-semibold text-slate-400">
                    {(kpis?.turnaroundPerformance?.meanMinutes ?? 0) < 15 ? 'Optimal Response Speed' : 'Elevated Response time'}
                  </span>
                </div>
              </div>

              {/* Case Throughput Card */}
              <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between">
                <div>
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Case Throughput</h3>
                  <p className="text-3xl font-extrabold text-white">
                    {activeEmergencies.length} <span className="text-sm font-normal text-slate-400">active</span>
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {pendingEmergencies.length} pending emergency tickets in queue
                  </p>
                </div>
                <div className="mt-4 flex gap-4 text-[10px] font-semibold text-slate-400">
                  <span>Critical: {emergencies.filter(r => r.triagePriority === 1 && r.status !== 'Completed').length}</span>
                  <span>High: {emergencies.filter(r => r.triagePriority === 2 && r.status !== 'Completed').length}</span>
                </div>
              </div>

              {/* Workforce Fairness Card */}
              <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between">
                <div>
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Workload Fairness</h3>
                  <p className="text-3xl font-extrabold text-emerald-400">{fairnessScore}%</p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Avg workload utilization is {avgUtilization}%
                  </p>
                </div>
                <div className="mt-4 h-1.5 w-full bg-slate-900 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${fairnessScore}%` }} />
                </div>
              </div>

            </div>

            {/* Middle row: Modality distribution and Roster timeline */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              
              {/* Left 2 Cols: Workload Balancing & Modalities */}
              <div className="lg:col-span-2 space-y-8">
                
                {/* Workforce Workload Balancing List */}
                <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-6">
                  <h2 className="text-lg font-bold text-white mb-6 flex items-center gap-2">
                    <svg className="h-5 w-5 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                    </svg>
                    Workload Distribution & Balancing
                  </h2>

                  <div className="space-y-4">
                    {kpis?.staffUtilization.map((u) => {
                      let barColor = 'bg-indigo-500';
                      if (u.utilizationRate >= 90) barColor = 'bg-rose-500';
                      else if (u.utilizationRate >= 70) barColor = 'bg-amber-500';
                      else if (u.utilizationRate < 10) barColor = 'bg-slate-700';

                      return (
                        <div key={u.technologistId} className="p-4 bg-slate-950/40 border border-slate-900 rounded-xl space-y-3">
                          <div className="flex justify-between items-center">
                            <div>
                              <span className="text-sm font-bold text-white">{u.name}</span>
                              <span className="ml-2 text-[10px] text-slate-400 bg-slate-900 px-2 py-0.5 rounded">
                                {u.availability}
                              </span>
                            </div>
                            <span className="text-xs font-bold text-white">
                              {u.utilizationRate}% <span className="text-[10px] font-normal text-slate-400">utilization</span>
                            </span>
                          </div>

                          {/* Detail counts */}
                          <div className="flex justify-between items-center text-[11px] text-slate-400">
                            <span>Shift: {u.activeShiftName} ({u.shiftMinutes} min)</span>
                            <span>Procedures: {u.procedureMinutes} min</span>
                          </div>

                          {/* Progress bar */}
                          <div className="h-1.5 w-full bg-slate-900 rounded-full overflow-hidden">
                            <div className={`h-full ${barColor} rounded-full`} style={{ width: `${Math.min(100, u.utilizationRate)}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Modality Volume Distribution Grid */}
                <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-6">
                  <h2 className="text-lg font-bold text-white mb-6 flex items-center gap-2">
                    <svg className="h-5 w-5 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 3.055A9.003 9.003 0 1020.945 13H11V3.055z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z" />
                    </svg>
                    Modality Volume Distribution
                  </h2>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {/* Daily */}
                    <div className="p-4 bg-slate-950/40 border border-slate-900 rounded-xl space-y-3">
                      <h4 className="text-xs font-bold text-indigo-400 uppercase tracking-wider">Daily Volume (24h)</h4>
                      <div className="space-y-2">
                        <div className="flex justify-between text-xs">
                          <span>CT Scanner</span>
                          <span className="font-bold text-white">{kpis?.modalityVolume.daily.CT ?? 0}</span>
                        </div>
                        <div className="flex justify-between text-xs">
                          <span>MRI Suite</span>
                          <span className="font-bold text-white">{kpis?.modalityVolume.daily.MRI ?? 0}</span>
                        </div>
                        <div className="flex justify-between text-xs">
                          <span>X-Ray Room</span>
                          <span className="font-bold text-white">{kpis?.modalityVolume.daily.X_RAY ?? 0}</span>
                        </div>
                      </div>
                    </div>

                    {/* Weekly */}
                    <div className="p-4 bg-slate-950/40 border border-slate-900 rounded-xl space-y-3">
                      <h4 className="text-xs font-bold text-indigo-400 uppercase tracking-wider">Weekly Volume (7d)</h4>
                      <div className="space-y-2">
                        <div className="flex justify-between text-xs">
                          <span>CT Scanner</span>
                          <span className="font-bold text-white">{kpis?.modalityVolume.weekly.CT ?? 0}</span>
                        </div>
                        <div className="flex justify-between text-xs">
                          <span>MRI Suite</span>
                          <span className="font-bold text-white">{kpis?.modalityVolume.weekly.MRI ?? 0}</span>
                        </div>
                        <div className="flex justify-between text-xs">
                          <span>X-Ray Room</span>
                          <span className="font-bold text-white">{kpis?.modalityVolume.weekly.X_RAY ?? 0}</span>
                        </div>
                      </div>
                    </div>

                    {/* Monthly */}
                    <div className="p-4 bg-slate-950/40 border border-slate-900 rounded-xl space-y-3">
                      <h4 className="text-xs font-bold text-indigo-400 uppercase tracking-wider">Monthly Volume (30d)</h4>
                      <div className="space-y-2">
                        <div className="flex justify-between text-xs">
                          <span>CT Scanner</span>
                          <span className="font-bold text-white">{kpis?.modalityVolume.monthly.CT ?? 0}</span>
                        </div>
                        <div className="flex justify-between text-xs">
                          <span>MRI Suite</span>
                          <span className="font-bold text-white">{kpis?.modalityVolume.monthly.MRI ?? 0}</span>
                        </div>
                        <div className="flex justify-between text-xs">
                          <span>X-Ray Room</span>
                          <span className="font-bold text-white">{kpis?.modalityVolume.monthly.X_RAY ?? 0}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

              </div>

              {/* Right Column: Reports and Ticker */}
              <div className="lg:col-span-1 space-y-8">
                
                {/* Executive Report compiler and list */}
                <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-6 space-y-6">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold text-white flex items-center gap-2">
                      <svg className="h-5 w-5 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      KPI Reports
                    </h2>
                  </div>

                  {/* Compile CTA */}
                  <button
                    onClick={handleCompileReport}
                    disabled={isCompiling}
                    className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-600 font-bold text-xs uppercase tracking-wider rounded-xl transition-all duration-200 flex items-center justify-center gap-2 shadow-lg shadow-indigo-650/20 text-white"
                  >
                    {isCompiling ? (
                      <>
                        <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                        </svg>
                        Compiling Snapshot...
                      </>
                    ) : (
                      'Compile Performance Report'
                    )}
                  </button>

                  {/* Historical Reports list */}
                  <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
                    <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Compiled History</h3>
                    {reports.length === 0 ? (
                      <p className="text-xs text-slate-500 italic py-4 text-center">No reports compiled yet</p>
                    ) : (
                      reports.map((r) => (
                        <div key={r.id} className="p-3 bg-slate-950/40 border border-slate-900 rounded-lg flex items-center justify-between text-xs">
                          <div className="space-y-0.5">
                            <p className="font-bold text-white truncate max-w-[150px]">{r.name}</p>
                            <p className="text-[10px] text-slate-400">
                              {new Date(r.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                            </p>
                          </div>
                          <button
                            onClick={() => handleDownload(r.id, r.name)}
                            className="p-2 bg-slate-800 hover:bg-indigo-900 border border-slate-700 hover:border-indigo-650 rounded text-[10px] font-bold tracking-wider text-slate-300 hover:text-white transition-all duration-150"
                          >
                            Download
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Live Trauma Ticker */}
                <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-6">
                  <h2 className="text-lg font-bold text-white mb-6 flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-ping" />
                    Live Trauma Tickers
                  </h2>

                  <div className="space-y-4">
                    {emergencies.filter(r => r.status !== 'Completed').length === 0 ? (
                      <p className="text-xs text-slate-500 italic py-6 text-center">No active trauma cases</p>
                    ) : (
                      emergencies
                        .filter(r => r.status !== 'Completed')
                        .slice(0, 5)
                        .map(req => {
                          const elapsedSeconds = Math.max(0, Math.floor((new Date().getTime() - new Date(req.createdAt).getTime()) / 1000));
                          
                          let cardColor = 'bg-slate-950/40 border-slate-900';
                          if (req.triagePriority === 1 && !req.isAcknowledged) {
                            cardColor = elapsedSeconds >= 90 
                              ? 'bg-red-950/20 border-red-500 animate-pulse'
                              : elapsedSeconds >= 30 
                              ? 'bg-amber-950/20 border-amber-500'
                              : 'bg-slate-950/40 border-slate-800';
                          }

                          return (
                            <div key={req.id} className={`p-4 rounded-xl border space-y-2.5 ${cardColor}`}>
                              <div className="flex justify-between items-start">
                                <div>
                                  <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                                    req.triagePriority === 1 ? 'bg-rose-500 text-white' : 'bg-slate-800 text-slate-300'
                                  }`}>
                                    Priority {req.triagePriority}
                                  </span>
                                  <span className="ml-2 text-xs font-semibold text-white">Patient {req.patientId}</span>
                                </div>
                                <span className="text-[10px] text-slate-500 font-mono">
                                  {Math.floor(elapsedSeconds / 60)}m {elapsedSeconds % 60}s elapsed
                                </span>
                              </div>

                              <div className="flex justify-between items-center text-xs">
                                <span className="text-slate-400">Loc: {req.location}</span>
                                <span className="text-indigo-400 font-semibold">{req.modality}</span>
                              </div>
                            </div>
                          );
                        })
                    )}
                  </div>
                </div>

              </div>

            </div>
          </>
        )}
    </AuthenticatedLayout>
  );
}

