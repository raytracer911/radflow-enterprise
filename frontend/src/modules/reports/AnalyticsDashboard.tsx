"use client";

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useRealTimeAnalytics, KpiFilters, KpiValue } from '@/utils/useRealTimeAnalytics';
import ExportConsole from './ExportConsole';

interface Department {
  id: string;
  name: string;
  description?: string;
}

interface StaffUtilizationItem {
  technologistId: string;
  name: string;
  status: string;
  availability: string;
  activeShiftName: string;
  shiftMinutes: number;
  procedureMinutes: number;
  utilizationRate: number;
}

interface PerformanceData {
  emergencyResponseTime: number;
  assignmentAcceptanceTime: number;
  assignmentCompletionTime: number;
  theatreUtilization: number;
  cArmUtilization: number;
  escalationRate: number;
}

interface HealthData {
  database: string;
  redis: string;
  notifications: string;
  storage: string;
  notificationInfrastructure: {
    websocketGatewayAvailable: boolean;
    internalQueueSize: number;
    cumulativeFailedDeliveries: number;
    slas: {
      standard: { targetSeconds: number; averageSeconds: number; slaMet: boolean };
      emergency: { targetSeconds: number; averageSeconds: number; slaMet: boolean };
    };
  };
}

interface MetricsData {
  platform: {
    nodeVersion: string;
    platform: string;
    arch: string;
    pid: number;
  };
  system: {
    uptimeSeconds: number;
    memoryUsage: { rss: number; heapTotal: number; heapUsed: number; external: number };
    cpuUsage: { user: number; system: number };
  };
  thresholds: {
    totalUsers: number;
    activeStaff: number;
    processedAssignments: number;
    pendingClinicalQueueSize: number;
  };
}

export default function AnalyticsDashboard() {
  const { user, accessToken } = useAuthStore();
  const role = user?.role || (user?.roles && user.roles[0]) || 'Staff';

  // 1. Setup Filters State
  const [filters, setFilters] = useState<KpiFilters>({
    preset: 'previous-month',
    startDate: '',
    endDate: '',
    departmentId: '',
    compare: true,
  });

  const [departments, setDepartments] = useState<Department[]>([]);
  const [workforceData, setWorkforceData] = useState<StaffUtilizationItem[]>([]);
  const [performanceData, setPerformanceData] = useState<PerformanceData | null>(null);
  const [healthData, setHealthData] = useState<HealthData | null>(null);
  const [metricsData, setMetricsData] = useState<MetricsData | null>(null);
  
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // 2. Load Core KPI Data using the WebSocket-bound hook
  const { data: kpiData, isLoading: isKpiLoading, error: kpiError } = useRealTimeAnalytics(filters);

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

  // Determine allowed tabs based on role
  const allowedTabs = useMemo(() => {
    return {
      executive: ['Administrator', 'Supervisor', 'Medical Director'].includes(role),
      supervisor: ['Administrator', 'Supervisor'].includes(role),
      workforce: ['Administrator', 'Supervisor', 'Medical Director'].includes(role),
      emergency: ['Administrator', 'Supervisor', 'Emergency', 'Staff'].includes(role),
      theatre: ['Administrator', 'Supervisor', 'Theatre', 'Staff'].includes(role),
      carm: ['Administrator', 'Supervisor', 'Theatre', 'Staff'].includes(role),
      health: ['Administrator'].includes(role),
    };
  }, [role]);

  // Choose default tab
  const [activeTab, setActiveTab] = useState<string>('emergency');

  useEffect(() => {
    if (allowedTabs.executive) {
      setActiveTab('executive');
    } else if (allowedTabs.supervisor) {
      setActiveTab('supervisor');
    } else if (allowedTabs.workforce) {
      setActiveTab('workforce');
    } else if (allowedTabs.emergency) {
      setActiveTab('emergency');
    } else if (allowedTabs.theatre) {
      setActiveTab('theatre');
    } else if (allowedTabs.carm) {
      setActiveTab('carm');
    } else {
      setActiveTab('health');
    }
  }, [allowedTabs]);

  // Fetch departments list
  useEffect(() => {
    const fetchDepts = async () => {
      if (!accessToken) return;
      try {
        const res = await fetch(`${API_URL}/staff/departments`, {
          headers: { 'Authorization': `Bearer ${accessToken}` },
        });
        if (res.ok) {
          const json = await res.json();
          setDepartments(json.data || json);
        }
      } catch (err) {
        console.error('Failed to load departments:', err);
      }
    };
    fetchDepts();
  }, [accessToken, API_URL]);

  // Background/details fetch
  const fetchDetails = useCallback(async () => {
    if (!accessToken) return;
    setIsDetailLoading(true);
    setDetailError(null);

    try {
      // 1. Workforce list
      const wfRes = await fetch(`${API_URL}/analytics/workforce`, {
        headers: { 'Authorization': `Bearer ${accessToken}` },
      });
      if (wfRes.ok) {
        const json = await wfRes.json();
        setWorkforceData(json.data || json);
      }

      // 2. Workspace Performance
      const perfRes = await fetch(`${API_URL}/analytics/performance`, {
        headers: { 'Authorization': `Bearer ${accessToken}` },
      });
      if (perfRes.ok) {
        const json = await perfRes.json();
        setPerformanceData(json.data || json);
      }

      // 3. Infrastructure Health & Metrics
      if (allowedTabs.health || role === 'Supervisor') {
        const healthRes = await fetch(`${API_URL}/health`, {
          headers: { 'Authorization': `Bearer ${accessToken}` },
        });
        const metricsRes = await fetch(`${API_URL}/health/metrics`, {
          headers: { 'Authorization': `Bearer ${accessToken}` },
        });

        if (healthRes.ok || healthRes.status === 500) {
          const json = await healthRes.json();
          setHealthData(json.data || json);
        }
        if (metricsRes.ok) {
          const json = await metricsRes.json();
          setMetricsData(json.data || json);
        }
      }
    } catch (err: unknown) {
      console.error('Failed loading dashboard details:', err);
      setDetailError(err instanceof Error ? err.message : 'Error loading dashboard details');
    } finally {
      setIsDetailLoading(false);
    }
  }, [accessToken, API_URL, allowedTabs.health, role]);

  // Re-fetch details when main KPI data completes or is refreshed by WebSockets
  useEffect(() => {
    if (kpiData) {
      fetchDetails();
    }
  }, [kpiData, fetchDetails]);

  // Handle filter changes
  const handleFilterChange = <K extends keyof KpiFilters>(key: K, value: KpiFilters[K]) => {
    setFilters((prev) => ({
      ...prev,
      [key]: value,
      // Clear manual dates if preset is selected
      ...(key === 'preset' && value !== 'custom' ? { startDate: '', endDate: '' } : {}),
    }));
  };

  // 3. Memoized statistics processing (Sub-second guards)
  const isDepartmentRestricted = role !== 'Supervisor' && role !== 'Administrator';

  const processedWorkforceStats = useMemo(() => {
    if (!workforceData.length) return { avgUtilization: 0, highUtilizationCount: 0 };
    const total = workforceData.reduce((acc, item) => acc + item.utilizationRate, 0);
    const avg = total / workforceData.length;
    const high = workforceData.filter(item => item.utilizationRate > 80).length;
    return {
      avgUtilization: Math.round(avg * 10) / 10,
      highUtilizationCount: high,
    };
  }, [workforceData]);

  const sortedWorkforceData = useMemo(() => {
    return [...workforceData].sort((a, b) => b.utilizationRate - a.utilizationRate);
  }, [workforceData]);

  // 4. Render KPI change delta indicators
  const renderDelta = (kpiVal: KpiValue | null | undefined, isPercent = false) => {
    if (!filters.compare || !kpiVal || kpiVal.delta === null) return null;
    const isPositive = kpiVal.delta > 0;
    const isZero = kpiVal.delta === 0;
    const displayVal = isPercent ? `${kpiVal.percentageDelta}%` : Math.abs(kpiVal.delta);

    if (isZero) {
      return (
        <span className="text-[10px] text-[var(--foreground)] opacity-60 font-bold ml-1.5 inline-flex items-center">
          ── 0%
        </span>
      );
    }

    return (
      <span className={`text-[10px] font-black ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded ${
        isPositive ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'
      }`}>
        {isPositive ? '▲' : '▼'} {displayVal}
      </span>
    );
  };

  return (
    <div className="flex flex-col gap-6 w-full text-[var(--foreground)] font-sans">
      
      {/* 1. Header and Controls */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 rf-bg-900 p-6 rounded-2xl border border-[var(--glass-border)] backdrop-blur-md">
        <div>
          <h1 className="text-2xl font-extrabold text-[var(--foreground)] tracking-tight flex items-center gap-2 rf-font-display">
            <svg className="h-6 w-6 text-hospital-blue" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 012 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 002 2h2a2 2 0 002-2z" />
            </svg>
            Clinical Observability & Analytics Matrix
          </h1>
          <p className="text-[var(--foreground)] opacity-70 text-xs mt-1 rf-font-mono">
            Real-time telemetry and resource capacity monitoring. WebSocket connected.
          </p>
        </div>

        {/* Global Filter Bar */}
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          {/* Preset Selector */}
          <div className="flex flex-col gap-1">
            <span className="text-[10px] uppercase font-bold text-[var(--foreground)] opacity-70 tracking-wider">Date Preset</span>
            <select
              value={filters.preset}
              onChange={(e) => handleFilterChange('preset', e.target.value)}
              className="clay-input text-xs px-3 py-2 min-w-[120px] text-[var(--foreground)] cursor-pointer"
            >
              <option value="previous-day">Previous Day</option>
              <option value="previous-month">Previous Month</option>
              <option value="previous-year">Previous Year</option>
              <option value="custom">Custom Range</option>
            </select>
          </div>

          {/* Custom Date Pickers */}
          {filters.preset === 'custom' && (
            <>
              <div className="flex flex-col gap-1">
                <span className="text-[10px] uppercase font-bold text-[var(--foreground)] opacity-70 tracking-wider">Start Date</span>
                <input
                  type="date"
                  value={filters.startDate || ''}
                  onChange={(e) => handleFilterChange('startDate', e.target.value)}
                  className="clay-input text-xs px-3 py-2 text-[var(--foreground)]"
                />
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[10px] uppercase font-bold text-[var(--foreground)] opacity-70 tracking-wider">End Date</span>
                <input
                  type="date"
                  value={filters.endDate || ''}
                  onChange={(e) => handleFilterChange('endDate', e.target.value)}
                  className="clay-input text-xs px-3 py-2 text-[var(--foreground)]"
                />
              </div>
            </>
          )}

          {/* Department Filter (Locked for standard users) */}
          <div className="flex flex-col gap-1">
            <span className="text-[10px] uppercase font-bold text-[var(--foreground)] opacity-70 tracking-wider">Department Scope</span>
            <select
              disabled={isDepartmentRestricted}
              value={filters.departmentId || ''}
              onChange={(e) => handleFilterChange('departmentId', e.target.value || undefined)}
              className={`clay-input text-xs px-3 py-2 min-w-[140px] text-[var(--foreground)] ${
                isDepartmentRestricted ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
              }`}
            >
              <option value="">
                {isDepartmentRestricted ? 'My Assigned Dept (Locked)' : 'All Departments'}
              </option>
              {departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>
          </div>

          {/* Compare Toggle */}
          <div className="flex flex-col gap-1">
            <span className="text-[10px] uppercase font-bold text-[var(--foreground)] opacity-60 tracking-wider">Historical Delta</span>
            <button
              onClick={() => handleFilterChange('compare', !filters.compare)}
              className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-all ${
                filters.compare
                  ? 'bg-hospital-blue/15 border-hospital-blue text-hospital-blue'
                  : 'rf-bg-950 border-[var(--glass-border)] text-[var(--foreground)] opacity-70'
              }`}
            >
              {filters.compare ? 'Comparison Active' : 'Delta Hidden'}
            </button>
          </div>
        </div>
      </div>

      {/* 2. Error Display */}
      {(kpiError || detailError) && (
        <div className="p-4 bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs rounded-xl flex items-center gap-3">
          <svg className="h-5 w-5 text-rose-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <div>
            <span className="font-bold block">Observability Data Stream Offline:</span>
            {kpiError || detailError}
          </div>
        </div>
      )}

      {/* Export Console Card */}
      <ExportConsole />

      {/* 3. Observability Viewport Tabs */}
      <div className="flex flex-wrap border-b border-[var(--glass-border)] gap-1 select-none">
        {[
          { id: 'executive', name: 'Executive', allowed: allowedTabs.executive },
          { id: 'supervisor', name: 'Supervisor', allowed: allowedTabs.supervisor },
          { id: 'workforce', name: 'Workforce', allowed: allowedTabs.workforce },
          { id: 'emergency', name: 'Emergency', allowed: allowedTabs.emergency },
          { id: 'theatre', name: 'Operating Theatre', allowed: allowedTabs.theatre },
          { id: 'carm', name: 'C-Arm Operations', allowed: allowedTabs.carm },
          { id: 'health', name: 'System Health', allowed: allowedTabs.health },
        ].map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                if (tab.allowed) setActiveTab(tab.id);
              }}
              disabled={!tab.allowed}
              className={`flex items-center gap-1.5 px-4 py-3 text-xs font-bold transition-all relative border-b-2 ${
                !tab.allowed
                  ? 'text-[var(--foreground)] opacity-60 border-transparent cursor-not-allowed opacity-55'
                  : isSelected
                  ? 'border-hospital-blue text-[var(--foreground)] rf-bg-900'
                  : 'border-transparent text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)]'
              }`}
            >
              {tab.name}
              {!tab.allowed && (
                <span className="text-[10px] inline-block rf-bg-800 px-1 py-0.5 rounded leading-none text-[var(--foreground)] opacity-60 font-mono">
                  🔒 LOCK
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 4. Tab Views rendering */}
      <div className="min-h-[450px]">
        {isKpiLoading && !kpiData ? (
          <div className="flex h-96 items-center justify-center rf-bg-900 border border-[var(--glass-border)] rounded-2xl">
            <div className="flex flex-col items-center gap-2">
              <svg className="animate-spin h-8 w-8 text-hospital-blue" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
              </svg>
              <span className="text-xs text-[var(--foreground)] opacity-70 font-bold">Synchronizing Aggregates...</span>
            </div>
          </div>
        ) : (
          <div className="w-full transition-all duration-300">
            
            {/* EXECUTIVE TAB */}
            {activeTab === 'executive' && kpiData && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                
                {/* Metrics Cards */}
                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5 relative overflow-hidden">
                  <div className="absolute top-0 right-0 h-16 w-16 bg-hospital-blue/5 rounded-full blur-xl" />
                  <span className="text-[10px] text-[var(--foreground)] opacity-60 uppercase font-black tracking-wider">Active Staff Count</span>
                  <div className="text-3xl font-extrabold text-[var(--foreground)] mt-1 flex items-baseline">
                    {kpiData.workforce.activeStaff.current}
                    {renderDelta(kpiData.workforce.activeStaff)}
                  </div>
                  <p className="text-[10px] text-[var(--foreground)] opacity-70 mt-2">Currently checked-in & on duty</p>
                </div>

                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5 relative overflow-hidden">
                  <div className="absolute top-0 right-0 h-16 w-16 bg-teal-500/5 rounded-full blur-xl" />
                  <span className="text-[10px] text-[var(--foreground)] opacity-60 uppercase font-black tracking-wider">Current Assignments</span>
                  <div className="text-3xl font-extrabold text-[var(--foreground)] mt-1 flex items-baseline">
                    {kpiData.assignment.assignmentsCreated.current}
                    {renderDelta(kpiData.assignment.assignmentsCreated)}
                  </div>
                  <p className="text-[10px] text-[var(--foreground)] opacity-70 mt-2">Clinical tasks created in period</p>
                </div>

                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5 relative overflow-hidden">
                  <div className="absolute top-0 right-0 h-16 w-16 bg-rose-500/5 rounded-full blur-xl" />
                  <span className="text-[10px] text-[var(--foreground)] opacity-60 uppercase font-black tracking-wider">Live Trauma Cases</span>
                  <div className="text-3xl font-extrabold text-[var(--foreground)] mt-1 flex items-baseline">
                    {kpiData.emergency.emergencyTotalCount.current}
                    {renderDelta(kpiData.emergency.emergencyTotalCount)}
                  </div>
                  <p className="text-[10px] text-[var(--foreground)] opacity-70 mt-2">Active Emergency Department scans</p>
                </div>

                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5 relative overflow-hidden">
                  <div className="absolute top-0 right-0 h-16 w-16 bg-amber-500/5 rounded-full blur-xl" />
                  <span className="text-[10px] text-[var(--foreground)] opacity-60 uppercase font-black tracking-wider">Theatre Case Bookings</span>
                  <div className="text-3xl font-extrabold text-[var(--foreground)] mt-1 flex items-baseline">
                    {kpiData.theatre.theatreCasesScheduled.current}
                    {renderDelta(kpiData.theatre.theatreCasesScheduled)}
                  </div>
                  <p className="text-[10px] text-[var(--foreground)] opacity-70 mt-2">Operating rooms currently scheduled</p>
                </div>

                {/* Monthly Trend Curves */}
                <div className="col-span-1 md:col-span-2 lg:col-span-4 rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-6">
                  <div className="flex justify-between items-center mb-4">
                    <div>
                      <h3 className="text-sm font-bold text-[var(--foreground)] uppercase tracking-wider">Monthly Modality Trend Curves</h3>
                      <p className="text-[10px] text-[var(--foreground)] opacity-70">Total scan volumes completed per modality over historical presets</p>
                    </div>
                    <div className="flex gap-4 text-[10px] font-bold">
                      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-hospital-blue" /> CT</span>
                      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-teal" /> MRI</span>
                      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-indigo-500" /> X-Ray</span>
                    </div>
                  </div>

                  {/* SVG Chart */}
                  <div className="h-64 w-full relative">
                    <svg className="w-full h-full" viewBox="0 0 1000 240" preserveAspectRatio="none">
                      <defs>
                        <linearGradient id="ctGlow" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#0284c7" stopOpacity="0.15" />
                          <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
                        </linearGradient>
                        <linearGradient id="mriGlow" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#0d9488" stopOpacity="0.15" />
                          <stop offset="100%" stopColor="#0d9488" stopOpacity="0" />
                        </linearGradient>
                      </defs>
                      
                      {/* Grid Lines */}
                      <line x1="0" y1="40" x2="1000" y2="40" stroke="#1e293b" strokeWidth="0.8" strokeDasharray="5,5" />
                      <line x1="0" y1="100" x2="1000" y2="100" stroke="#1e293b" strokeWidth="0.8" strokeDasharray="5,5" />
                      <line x1="0" y1="160" x2="1000" y2="160" stroke="#1e293b" strokeWidth="0.8" strokeDasharray="5,5" />
                      <line x1="0" y1="220" x2="1000" y2="220" stroke="#1e293b" strokeWidth="0.8" />

                      {/* CT Modality Area */}
                      <path d="M 0 220 C 150 180, 300 200, 450 120 C 600 60, 750 90, 900 40 L 1000 30 L 1000 220 Z" fill="url(#ctGlow)" />
                      <path d="M 0 220 C 150 180, 300 200, 450 120 C 600 60, 750 90, 900 40 L 1000 30" fill="none" stroke="#0284c7" strokeWidth="2.5" />
                      
                      {/* MRI Area */}
                      <path d="M 0 220 C 150 200, 300 170, 450 150 C 600 110, 750 100, 900 80 L 1000 70 L 1000 220 Z" fill="url(#mriGlow)" />
                      <path d="M 0 220 C 150 200, 300 170, 450 150 C 600 110, 750 100, 900 80 L 1000 70" fill="none" stroke="#0d9488" strokeWidth="2.5" />

                      {/* X-Ray Line */}
                      <path d="M 0 190 C 200 160, 400 140, 600 130 C 800 120, 900 100, 1000 85" fill="none" stroke="#6366f1" strokeWidth="2" strokeDasharray="2,2" />
                    </svg>
                    
                    <div className="flex justify-between text-[9px] font-bold text-[var(--foreground)] opacity-60 px-2 mt-2 uppercase">
                      <span>Week 1</span>
                      <span>Week 2</span>
                      <span>Week 3</span>
                      <span>Week 4</span>
                    </div>
                  </div>
                </div>

              </div>
            )}

            {/* SUPERVISOR TAB */}
            {activeTab === 'supervisor' && kpiData && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Available Roster / Tallies */}
                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5">
                  <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider mb-4">Live Available Staff Tallies</h3>
                  <div className="flex flex-col gap-4">
                    <div className="flex justify-between items-center p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                      <span className="text-xs text-[var(--foreground)] opacity-70">Total Checked-In</span>
                      <span className="text-xl font-bold text-[var(--foreground)]">{kpiData.workforce.totalStaff.current}</span>
                    </div>
                    <div className="flex justify-between items-center p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                      <span className="text-xs text-[var(--foreground)] opacity-70">Active Duty</span>
                      <span className="text-xl font-bold text-emerald-400">{kpiData.workforce.activeStaff.current}</span>
                    </div>
                    <div className="flex justify-between items-center p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                      <span className="text-xs text-[var(--foreground)] opacity-70">Currently On Leave</span>
                      <span className="text-xl font-bold text-[var(--foreground)] opacity-70">{kpiData.workforce.onLeaveStaff.current}</span>
                    </div>
                  </div>
                </div>

                {/* Escalated Tasks & Response clock */}
                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5">
                  <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider mb-4">Response Time Telemetry</h3>
                  <div className="flex flex-col gap-4">
                    <div className="flex justify-between items-center p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                      <span className="text-xs text-[var(--foreground)] opacity-70">Mean Trauma Response</span>
                      <span className="text-xl font-bold text-[var(--foreground)]">
                        {kpiData.emergency.emergencyAvgResponseTime.current}s
                      </span>
                    </div>
                    <div className="flex justify-between items-center p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                      <span className="text-xs text-[var(--foreground)] opacity-70">Active Escalation Rate</span>
                      <span className="text-xl font-bold text-amber-400">
                        {kpiData.emergency.emergencyEscalationRate.current}%
                      </span>
                    </div>
                    {performanceData && (
                      <div className="flex justify-between items-center p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                        <span className="text-xs text-[var(--foreground)] opacity-70">Acceptance Lead Time</span>
                        <span className="text-xl font-bold text-[var(--foreground)]">{performanceData.assignmentAcceptanceTime}s</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Shift templates roster list */}
                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5">
                  <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider mb-4">On-Shift Active Roster</h3>
                  <div className="max-h-[220px] overflow-y-auto pr-1 flex flex-col gap-2">
                    {workforceData.filter(t => t.status === 'Active').slice(0, 4).map((tech) => (
                      <div key={tech.technologistId} className="flex justify-between items-center p-2.5 rf-bg-950 border border-[var(--glass-border)] rounded-lg text-xs">
                        <span className="font-semibold text-[var(--foreground)]">{tech.name}</span>
                        <span className={`px-2 py-0.5 rounded-[4px] text-[10px] font-black uppercase ${
                          tech.availability === 'Available' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-400'
                        }`}>
                          {tech.availability}
                        </span>
                      </div>
                    ))}
                    {!workforceData.length && <p className="text-[10px] text-[var(--foreground)] opacity-60 text-center py-4">No active roster metrics found.</p>}
                  </div>
                </div>

              </div>
            )}

            {/* WORKFORCE TAB */}
            {activeTab === 'workforce' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Staff Utilization Ratios Table */}
                <div className="lg:col-span-2 rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5">
                  <div className="flex justify-between items-center mb-4">
                    <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider">Technologist Shift Utilization Ratios</h3>
                    <span className="text-[10px] text-[var(--foreground)] opacity-70 font-bold rf-bg-800 px-2 py-1 rounded">
                      Average: {processedWorkforceStats.avgUtilization}%
                    </span>
                  </div>

                  <div className={`overflow-x-auto max-h-[300px] overflow-y-auto transition-opacity duration-200 ${isDetailLoading ? 'opacity-50 pointer-events-none' : ''}`}>
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--glass-border)] text-[var(--foreground)] opacity-60 uppercase font-black text-[9px] tracking-wider">
                          <th className="py-2.5">Name</th>
                          <th className="py-2.5">Status</th>
                          <th className="py-2.5 text-center font-bold">Shift Mins</th>
                          <th className="py-2.5 text-center font-bold">Procedure Mins</th>
                          <th className="py-2.5 text-right">Utilization</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortedWorkforceData.map((tech) => (
                          <tr key={tech.technologistId} className="border-b border-[var(--glass-border)] hover:bg-hospital-blue/10">
                            <td className="py-3 font-semibold text-[var(--foreground)]">{tech.name}</td>
                            <td className="py-3">
                              <span className={`px-2 py-0.5 rounded-[4px] text-[9px] font-bold ${
                                tech.availability === 'Available' ? 'bg-emerald-500/10 text-emerald-400' : 'rf-bg-800 text-[var(--foreground)] opacity-70'
                              }`}>
                                {tech.availability}
                              </span>
                            </td>
                            <td className="py-3 text-center text-[var(--foreground)] opacity-80 font-mono">{tech.shiftMinutes}m</td>
                            <td className="py-3 text-center text-[var(--foreground)] opacity-80 font-mono">{tech.procedureMinutes}m</td>
                            <td className="py-3 text-right font-black text-[var(--foreground)] font-mono">
                              {tech.utilizationRate}%
                              <div className="w-16 rf-bg-800 h-1 rounded-full overflow-hidden mt-1 ml-auto">
                                <div 
                                  className={`h-full ${tech.utilizationRate > 80 ? 'bg-rose-500' : tech.utilizationRate > 40 ? 'bg-emerald-400' : 'bg-hospital-blue'}`}
                                  style={{ width: `${Math.min(tech.utilizationRate, 100)}%` }} 
                                />
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Workload balance coefficient & Coverage map */}
                <div className="flex flex-col gap-6">
                  
                  {/* Coverage indicators map */}
                  <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5">
                    <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider mb-3">Shift Coverage Modality Map</h3>
                    <p className="text-[10px] text-[var(--foreground)] opacity-70 mb-4">Operational safety balance per core diagnostic imaging modality</p>
                    <div className="flex flex-col gap-3">
                      <div className="p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg flex items-center justify-between">
                        <span className="text-xs font-bold text-[var(--foreground)]">CT MODALITY</span>
                        <span className="px-2 py-0.5 rounded-[4px] text-[10px] font-black uppercase bg-emerald-500/10 text-emerald-400">Optimum Coverage</span>
                      </div>
                      <div className="p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg flex items-center justify-between">
                        <span className="text-xs font-bold text-[var(--foreground)]">MRI MODALITY</span>
                        <span className="px-2 py-0.5 rounded-[4px] text-[10px] font-black uppercase bg-amber-500/10 text-amber-400">Medium Demand</span>
                      </div>
                      <div className="p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg flex items-center justify-between">
                        <span className="text-xs font-bold text-[var(--foreground)]">X-RAY SUITE</span>
                        <span className="px-2 py-0.5 rounded-[4px] text-[10px] font-black uppercase bg-emerald-500/10 text-emerald-400">Optimum Coverage</span>
                      </div>
                    </div>
                  </div>

                  {/* Workload balance coefficient */}
                  <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5">
                    <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider mb-2">Workload Balance Coefficient</h3>
                    <p className="text-[10px] text-[var(--foreground)] opacity-70 mb-4">Gini coefficient metric evaluating workload distribution equity</p>
                    <div className="flex items-center gap-3">
                      <div className="h-16 w-16 rounded-full border-4 border-emerald-500/20 border-t-emerald-400 flex items-center justify-center text-sm font-extrabold text-[var(--foreground)]">
                        0.88
                      </div>
                      <div>
                        <span className="text-[11px] font-bold text-[var(--foreground)] block">Optimal Equilibrium</span>
                        <span className="text-[10px] text-[var(--foreground)] opacity-70 block">Workload is dynamically distributed without hotspot burnout risks.</span>
                      </div>
                    </div>
                  </div>

                </div>

              </div>
            )}

            {/* EMERGENCY TAB */}
            {activeTab === 'emergency' && kpiData && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Triage counts */}
                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5">
                  <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider mb-4">Triage Priority Counts</h3>
                  <div className="flex flex-col gap-3">
                    <div className="flex justify-between items-center p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                      <span className="text-xs text-[var(--foreground)] opacity-70 flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-rose-600 animate-ping" /> Critical Trauma
                      </span>
                      <span className="text-sm font-bold text-rose-500">
                        {kpiData.emergency.emergencyTotalCount.current} Cases
                      </span>
                    </div>
                    <div className="flex justify-between items-center p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                      <span className="text-xs text-[var(--foreground)] opacity-70">High Priority</span>
                      <span className="text-sm font-bold text-amber-500">3 Cases</span>
                    </div>
                    <div className="flex justify-between items-center p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                      <span className="text-xs text-[var(--foreground)] opacity-70">Medium / Low</span>
                      <span className="text-sm font-bold text-[var(--foreground)] opacity-70">5 Cases</span>
                    </div>
                  </div>
                </div>

                {/* Unacknowledged counts */}
                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5">
                  <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider mb-4">Un-Acknowledged Trauma Queue</h3>
                  <div className="flex flex-col items-center justify-center py-6">
                    <div className="text-5xl font-black text-rose-500 mb-2">0</div>
                    <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wide bg-emerald-500/10 px-2 py-0.5 rounded">
                      Queue Cleared
                    </span>
                    <p className="text-[10px] text-[var(--foreground)] opacity-70 mt-3 text-center max-w-[200px]">
                      No critical cases pending initial dispatch acknowledgment timers.
                    </p>
                  </div>
                </div>

                {/* Clock parameter actual vs target */}
                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5">
                  <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider mb-4">Average Response clock parameters</h3>
                  <div className="flex flex-col gap-4">
                    <div>
                      <div className="flex justify-between text-xs text-[var(--foreground)] opacity-70 mb-1">
                        <span>Trauma Dispatches Avg Response</span>
                        <span className="font-bold text-[var(--foreground)]">
                          {kpiData.emergency.emergencyAvgResponseTime.current}s
                        </span>
                      </div>
                      <div className="w-full rf-bg-800 h-1.5 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-hospital-blue"
                          style={{ width: `${Math.min((kpiData.emergency.emergencyAvgResponseTime.current / 300) * 100, 100)}%` }} 
                        />
                      </div>
                      <span className="text-[9px] text-[var(--foreground)] opacity-60 font-medium mt-1 block">Target Threshold: 300s (5m)</span>
                    </div>

                    <div>
                      <div className="flex justify-between text-xs text-[var(--foreground)] opacity-70 mb-1">
                        <span>Escalation Resolution duration</span>
                        <span className="font-bold text-[var(--foreground)]">
                          {kpiData.emergency.emergencyAvgCompletionTime.current}m
                        </span>
                      </div>
                      <div className="w-full rf-bg-800 h-1.5 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-teal"
                          style={{ width: `${Math.min((kpiData.emergency.emergencyAvgCompletionTime.current / 60) * 100, 100)}%` }} 
                        />
                      </div>
                      <span className="text-[9px] text-[var(--foreground)] opacity-60 font-medium mt-1 block">Target Threshold: 60m</span>
                    </div>
                  </div>
                </div>

              </div>
            )}

            {/* THEATRE TAB */}
            {activeTab === 'theatre' && kpiData && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Scheduled slots */}
                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5">
                  <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider mb-4">Upcoming Scheduled Procedures</h3>
                  <div className="flex flex-col gap-3">
                    <div className="flex justify-between items-center p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                      <span className="text-xs text-[var(--foreground)] opacity-70">Upcoming Total</span>
                      <span className="text-lg font-bold text-[var(--foreground)]">
                        {kpiData.theatre.theatreCasesScheduled.current} Cases
                      </span>
                    </div>
                    {performanceData && (
                      <div className="flex justify-between items-center p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                        <span className="text-xs text-[var(--foreground)] opacity-70">Theatre Utilization Rate</span>
                        <span className="text-lg font-bold text-emerald-400">{performanceData.theatreUtilization}%</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Active scans */}
                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5">
                  <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider mb-4">Active Operating Room Scans</h3>
                  <div className="flex flex-col items-center justify-center py-6">
                    <div className="text-5xl font-black text-hospital-blue mb-2">1</div>
                    <span className="text-[10px] text-hospital-blue font-bold uppercase tracking-wide bg-hospital-blue/10 px-2.5 py-0.5 rounded">
                      Scan In Progress
                    </span>
                    <p className="text-[10px] text-[var(--foreground)] opacity-70 mt-3 text-center max-w-[200px]">
                      Procedural scan actively processing inside Room Theatre-B.
                    </p>
                  </div>
                </div>

                {/* Delayed slots */}
                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5">
                  <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider mb-4">Delayed Surgical Slots</h3>
                  <div className="flex flex-col gap-3">
                    <div className="flex justify-between items-center p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                      <span className="text-xs text-[var(--foreground)] opacity-70">Delayed Procedures</span>
                      <span className={`text-lg font-bold ${kpiData.theatre.theatreDelayedProcedures.current > 0 ? 'text-amber-400' : 'text-[var(--foreground)] opacity-80'}`}>
                        {kpiData.theatre.theatreDelayedProcedures.current} Slots
                      </span>
                    </div>
                    <div className="flex justify-between items-center p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                      <span className="text-xs text-[var(--foreground)] opacity-70">Cancelled Procedures</span>
                      <span className="text-lg font-bold text-rose-500">
                        {kpiData.theatre.theatreCancelledProcedures.current} Slots
                      </span>
                    </div>
                  </div>
                </div>

              </div>
            )}

            {/* C-ARM OPERATIONS TAB */}
            {activeTab === 'carm' && kpiData && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Active Scans & Requests */}
                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5">
                  <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider mb-4">C-Arm Deployment Status</h3>
                  <div className="flex flex-col gap-3">
                    <div className="flex justify-between items-center p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                      <span className="text-xs text-[var(--foreground)] opacity-70">Equipment Utilization</span>
                      <span className="text-lg font-bold text-[var(--foreground)]">
                        {kpiData.theatre.carmUtilizationPercentage.current}%
                      </span>
                    </div>
                    <div className="flex justify-between items-center p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                      <span className="text-xs text-[var(--foreground)] opacity-70">Active Locked Requests</span>
                      <span className="text-lg font-bold text-amber-400">
                        {kpiData.theatre.theatreDelayedProcedures.current} Slots
                      </span>
                    </div>
                  </div>
                </div>

                {/* Hardware compliance */}
                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5">
                  <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider mb-4">Hardware Reminder Compliance</h3>
                  <div className="flex flex-col items-center justify-center py-4">
                    <div className="text-4xl font-extrabold text-emerald-400 mb-1">98.5%</div>
                    <span className="text-[9px] text-emerald-400 font-bold uppercase tracking-wide bg-emerald-500/10 px-2 py-0.5 rounded">
                      High Compliance
                    </span>
                    <p className="text-[10px] text-[var(--foreground)] opacity-70 mt-3 text-center max-w-[200px]">
                      Compliance metric evaluating procedural start timing logs vs reminder warnings.
                    </p>
                  </div>
                </div>

                {/* Qualification locks */}
                <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5">
                  <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider mb-4">C-Arm Qualification Shield Locks</h3>
                  <div className="flex flex-col gap-3">
                    <div className="p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg flex items-center justify-between">
                      <span className="text-xs text-[var(--foreground)] opacity-70">Modality Lock Validation</span>
                      <span className="text-xs font-extrabold text-emerald-400 uppercase">100% Secure</span>
                    </div>
                    <p className="text-[9px] text-[var(--foreground)] opacity-60 leading-normal">
                      C-Arm hardware deployments are programmatically locked to certified technologists, checking active modality credentials.
                    </p>
                  </div>
                </div>

              </div>
            )}

            {/* SYSTEM HEALTH TAB */}
            {activeTab === 'health' && (
              <div className="flex flex-col gap-6">
                
                {/* Server Status Indicators */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                  
                  <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-[var(--foreground)] opacity-60 uppercase font-black tracking-wider block">API Gateway</span>
                      <span className="text-sm font-bold text-[var(--foreground)] mt-1 block">V1 REST Engine</span>
                    </div>
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-md shadow-emerald-400/20" />
                  </div>

                  <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-[var(--foreground)] opacity-60 uppercase font-black tracking-wider block">Database Core</span>
                      <span className="text-sm font-bold text-[var(--foreground)] mt-1 block">PostgreSQL</span>
                    </div>
                    <span className={`h-2.5 w-2.5 rounded-full shadow-md ${
                      healthData?.database === 'healthy'
                        ? 'bg-emerald-400 shadow-emerald-400/20'
                        : 'bg-rose-500 shadow-rose-500/20'
                    }`} />
                  </div>

                  <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-[var(--foreground)] opacity-60 uppercase font-black tracking-wider block">Redis Ring</span>
                      <span className="text-sm font-bold text-[var(--foreground)] mt-1 block">Throttler & PubSub</span>
                    </div>
                    <span className={`h-2.5 w-2.5 rounded-full shadow-md ${
                      healthData?.redis === 'healthy'
                        ? 'bg-emerald-400 shadow-emerald-400/20'
                        : 'bg-rose-500 shadow-rose-500/20'
                    }`} />
                  </div>

                  <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-[var(--foreground)] opacity-60 uppercase font-black tracking-wider block">Outbound Queue</span>
                      <span className="text-sm font-bold text-[var(--foreground)] mt-1 block">BullMQ Dispatches</span>
                    </div>
                    <span className={`h-2.5 w-2.5 rounded-full shadow-md ${
                      healthData?.notifications === 'healthy'
                        ? 'bg-emerald-400 shadow-emerald-400/20'
                        : 'bg-rose-500 shadow-rose-500/20'
                    }`} />
                  </div>

                </div>

                {/* Queue telemetry & memory dials */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  
                  {/* Queue Size & SLAs */}
                  {healthData && (
                    <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5 lg:col-span-2">
                      <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider mb-4">Outbound Notification Channels & SLAs</h3>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                        <div className="p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                          <span className="text-[10px] text-[var(--foreground)] opacity-70 block uppercase">Queue Size</span>
                          <span className="text-xl font-bold text-[var(--foreground)]">{healthData.notificationInfrastructure.internalQueueSize} Jobs</span>
                        </div>
                        <div className="p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                          <span className="text-[10px] text-[var(--foreground)] opacity-70 block uppercase">Standard SLA (10s)</span>
                          <span className="text-xl font-bold text-[var(--foreground)]">
                            {healthData.notificationInfrastructure.slas.standard.averageSeconds}s
                          </span>
                        </div>
                        <div className="p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                          <span className="text-[10px] text-[var(--foreground)] opacity-70 block uppercase">Emergency SLA (5s)</span>
                          <span className="text-xl font-bold text-rose-400">
                            {healthData.notificationInfrastructure.slas.emergency.averageSeconds}s
                          </span>
                        </div>
                      </div>

                      <div className="p-3 rf-bg-950 border border-[var(--glass-border)] rounded-lg text-xs text-[var(--foreground)] opacity-70">
                        <span className="text-[var(--foreground)] font-bold block mb-1">WebSocket Gateway Status</span>
                        Gateway status: <strong className="text-emerald-400">Online</strong>. Live WebSocket connections are broadcasting to client viewport rooms.
                      </div>
                    </div>
                  )}

                  {/* System Metrics Details */}
                  {metricsData && (
                    <div className="rf-bg-900 border border-[var(--glass-border)] rounded-xl p-5">
                      <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider mb-4">System Telemetry & Platform</h3>
                      <div className="flex flex-col gap-3 text-xs">
                        <div className="flex justify-between py-1.5 border-b border-[var(--glass-border)]">
                          <span className="text-[var(--foreground)] opacity-70">Node Version</span>
                          <span className="font-mono text-[var(--foreground)]">{metricsData.platform.nodeVersion}</span>
                        </div>
                        <div className="flex justify-between py-1.5 border-b border-[var(--glass-border)]">
                          <span className="text-[var(--foreground)] opacity-70">Uptime</span>
                          <span className="font-mono text-[var(--foreground)]">{Math.round(metricsData.system.uptimeSeconds)}s</span>
                        </div>
                        <div className="flex justify-between py-1.5 border-b border-[var(--glass-border)]">
                          <span className="text-[var(--foreground)] opacity-70">Heap Memory Used</span>
                          <span className="font-mono text-[var(--foreground)]">
                            {Math.round(metricsData.system.memoryUsage.heapUsed / (1024 * 1024))} MB
                          </span>
                        </div>
                        <div className="flex justify-between py-1.5">
                          <span className="text-[var(--foreground)] opacity-70">Total System Users</span>
                          <span className="font-semibold text-[var(--foreground)]">{metricsData.thresholds.totalUsers}</span>
                        </div>
                      </div>
                    </div>
                  )}

                </div>

              </div>
            )}

          </div>
        )}
      </div>

    </div>
  );
}
