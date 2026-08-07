'use client';

import React, { useEffect, useState, startTransition } from 'react';
import AdminLayout from '@/app/components/layouts/AdminLayout';
import { useAuthStore } from '@/store/authStore';
import { notify } from '@/utils/dialog';

interface PilotStatusResponse {
  startDate: string;
  durationDays: number;
  durationDaysFormatted: number;
  minDays: number;
  maxDays: number;
  clearanceGranted: boolean;
}

interface GoLiveStageResult {
  stage: number;
  name: string;
  durationMs: number;
  status: string;
  log?: string;
}

interface GoLiveWorkflowResponse {
  success: boolean;
  stages: GoLiveStageResult[];
  timestamp: string;
}

interface HypercareResponse {
  active: boolean;
  elapsedDays: number;
  metrics: {
    errors: {
      criticalCount: number;
      logs: Array<{ serviceName: string; status: string; details: any }>;
    };
    performance: {
      averageQueryLatencyMs: number;
      sampleCount: number;
    };
    notifications: {
      totalSent: number;
      failedCount: number;
      failureRate: number;
    };
    feedback: {
      totalResponses: number;
      negativeFeedbackRatio: number;
    };
  };
  alertTriggered: boolean;
  alertReasons: string[];
}

export default function GoLiveConsolePage() {
  const { accessToken } = useAuthStore();

  const [checklist, setChecklist] = useState<Record<string, boolean>>({});
  const [checklistLoading, setChecklistLoading] = useState(true);
  const [checklistError, setChecklistError] = useState<string | null>(null);

  const [pilotStatus, setPilotStatus] = useState<PilotStatusResponse | null>(null);
  const [pilotLoading, setPilotLoading] = useState(true);

  const [hypercareStatus, setHypercareStatus] = useState<HypercareResponse | null>(null);
  const [hypercareLoading, setHypercareLoading] = useState(true);

  // Go Live Cutover Execution States
  const [isExecuting, setIsExecuting] = useState(false);
  const [workflowResult, setWorkflowResult] = useState<GoLiveWorkflowResponse | null>(null);
  const [executionError, setExecutionError] = useState<string | null>(null);
  const [activeStage, setActiveStage] = useState<number | null>(null);

  const getBaseUrl = () => {
    return process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
  };

  const fetchChecklist = async () => {
    try {
      setChecklistLoading(true);
      const res = await fetch(`${getBaseUrl()}/go-live/checklist`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Failed to fetch readiness checklist');
      const raw = await res.json();
      const data = raw.data || raw;
      startTransition(() => {
        setChecklist(data.checklist || {});
        setChecklistError(null);
      });
    } catch (err: any) {
      startTransition(() => {
        setChecklistError(err.message);
      });
    } finally {
      startTransition(() => {
        setChecklistLoading(false);
      });
    }
  };

  const fetchPilotStatus = async () => {
    try {
      setPilotLoading(true);
      const res = await fetch(`${getBaseUrl()}/go-live/pilot-status`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Failed to fetch pilot status');
      const raw = await res.json();
      const data = raw.data || raw;
      startTransition(() => {
        setPilotStatus(data);
      });
    } catch (err) {
      console.error(err);
    } finally {
      startTransition(() => {
        setPilotLoading(false);
      });
    }
  };

  const fetchHypercareStatus = async () => {
    try {
      setHypercareLoading(true);
      const res = await fetch(`${getBaseUrl()}/go-live/hypercare-status`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Failed to fetch Hypercare status');
      const raw = await res.json();
      const data = raw.data || raw;
      startTransition(() => {
        setHypercareStatus(data);
      });
    } catch (err) {
      console.error(err);
    } finally {
      startTransition(() => {
        setHypercareLoading(false);
      });
    }
  };

  useEffect(() => {
    if (accessToken) {
      fetchChecklist();
      fetchPilotStatus();
      fetchHypercareStatus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  const handleToggleParameter = async (key: string, currentValue: boolean) => {
    try {
      const updatedChecklist = { ...checklist, [key]: !currentValue };
      const res = await fetch(`${getBaseUrl()}/go-live/checklist/update`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(updatedChecklist),
      });

      if (!res.ok) throw new Error('Failed to update parameter state');
      const raw = await res.json();
      const data = raw.data || raw;
      startTransition(() => {
        setChecklist(data.checklist || {});
      });
    } catch (err: any) {
      notify(`Error updating checklist: ${err.message}`);
    }
  };

  const handleTriggerCutover = async () => {
    setIsExecuting(true);
    setWorkflowResult(null);
    setExecutionError(null);

    // Simulated stepper progression visual flow
    try {
      for (let stageNum = 1; stageNum <= 5; stageNum++) {
        setActiveStage(stageNum);
        await new Promise((resolve) => setTimeout(resolve, 300));
      }

      const res = await fetch(`${getBaseUrl()}/go-live/trigger`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Cutover execution failed.');
      }

      startTransition(() => {
        setWorkflowResult(data.data || data);
      });
      await fetchChecklist();
      await fetchHypercareStatus();
    } catch (err: any) {
      startTransition(() => {
        setExecutionError(err.message);
      });
    } finally {
      startTransition(() => {
        setActiveStage(null);
        setIsExecuting(false);
      });
    }
  };

  const formatParamName = (name: string) => {
    return name
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (char) => char.toUpperCase());
  };

  return (
    <AdminLayout>
      <div className="space-y-8">
        {/* Page Header */}
        <div className="flex flex-col gap-2 border-b border-[var(--glass-border)] pb-5">
          <h2 className="text-2xl font-bold tracking-tight text-[var(--foreground)]">
            Go-Live Release Console & Hypercare Center
          </h2>
          <p className="text-sm text-[var(--foreground)] opacity-70">
            Orchestrate production environment deployment checklists, trigger un-bypassable cutover workflows, and track post-launch Hypercare operations.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left / Middle: Checklist & Cutover Runner */}
          <div className="lg:col-span-2 space-y-8">
            {/* 1. INTERACTIVE GO-LIVE READINESS CHECKLIST */}
            <div className="rounded-xl border border-[var(--glass-border)] rf-bg-900 p-6 backdrop-blur-sm">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h3 className="text-lg font-semibold text-[var(--foreground)]">Interactive Go-Live Readiness</h3>
                  <p className="text-xs text-[var(--foreground)] opacity-70 mt-1">
                    Assert state compliance across all 8 required readiness parameters.
                  </p>
                </div>
                {checklistLoading ? (
                  <span className="text-xs text-sky-400 animate-pulse">Loading checklist...</span>
                ) : (
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                    Object.values(checklist).every(Boolean) 
                      ? 'bg-emerald-500/10 text-emerald-400' 
                      : 'bg-amber-500/10 text-amber-400'
                  }`}>
                    {Object.values(checklist).filter(Boolean).length} / 8 Ready
                  </span>
                )}
              </div>

              {checklistError && (
                <div className="mb-4 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-400">
                  {checklistError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {Object.keys(checklist).length > 0 ? (
                  Object.entries(checklist).map(([key, value]) => (
                    <div
                      key={key}
                      onClick={() => handleToggleParameter(key, value)}
                      className={`flex items-center justify-between p-4 rounded-lg border cursor-pointer transition-all duration-200 ${
                        value 
                          ? 'border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10' 
                          : 'border-[var(--glass-border)] rf-bg-950 hover:bg-hospital-blue/10'
                      }`}
                    >
                      <div className="flex flex-col">
                        <span className={`text-sm font-medium ${value ? 'text-emerald-300' : 'text-[var(--foreground)] opacity-80'}`}>
                          {formatParamName(key)}
                        </span>
                        <span className="text-[10px] text-[var(--foreground)] opacity-60 mt-0.5">
                          Click to toggle parameter override
                        </span>
                      </div>
                      <div className={`h-6 w-6 rounded-full flex items-center justify-center ${
                        value ? 'bg-emerald-500/20 text-emerald-400' : 'rf-bg-800 text-[var(--foreground)] opacity-60'
                      }`}>
                        {value ? '✓' : '✗'}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="col-span-2 text-center text-xs text-[var(--foreground)] opacity-60 py-6">
                    No parameters found. Ensure the backend Go-Live module is initialized.
                  </div>
                )}
              </div>
            </div>

            {/* 2. THE 5-STAGE PRODUCTION GO-LIVE WORKFLOW ENGINE */}
            <div className="rounded-xl border border-[var(--glass-border)] rf-bg-900 p-6 backdrop-blur-sm">
              <h3 className="text-lg font-semibold text-[var(--foreground)] mb-2">5-Stage Production Cutover Workflow</h3>
              <p className="text-xs text-[var(--foreground)] opacity-70 mb-6">
                Executes the sequential launch cutover sequence. This sequence cannot be bypassed or partialized.
              </p>

              {/* Workflow Stepper */}
              <div className="relative space-y-6 before:absolute before:inset-0 before:left-[15px] before:top-2 before:bottom-2 before:w-[2px] rf-bg-800">
                {[
                  { id: 1, name: 'Final Backup', desc: 'Runs weekly AES-256 encrypted snapshot' },
                  { id: 2, name: 'Deploy container', desc: 'Spawns container assets in production node' },
                  { id: 3, name: 'Schema Validation', desc: 'Validates DB structure and constraints' },
                  { id: 4, name: 'Smoke Testing', desc: 'Dispatches rapid diagnostic API scans' },
                  { id: 5, name: 'Go Live Launch', desc: 'Flips maintenance lock off globally' },
                ].map((stage) => {
                  const isCurrent = activeStage === stage.id;
                  const isComplete = workflowResult && workflowResult.success;
                  
                  return (
                    <div key={stage.id} className="flex gap-4 relative items-start">
                      <div className={`z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-all duration-300 ${
                        isComplete 
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/50' 
                          : isCurrent 
                            ? 'bg-sky-500 text-slate-950 animate-pulse border border-sky-400'
                            : 'rf-bg-950 text-[var(--foreground)] opacity-60 border border-[var(--glass-border)]'
                      }`}>
                        {isComplete ? '✓' : stage.id}
                      </div>
                      <div className="flex flex-col">
                        <span className={`text-sm font-semibold ${isCurrent ? 'text-sky-400' : 'text-[var(--foreground)] opacity-90'}`}>
                          {stage.name}
                        </span>
                        <span className="text-xs text-[var(--foreground)] opacity-70 mt-0.5">{stage.desc}</span>
                        {workflowResult?.stages?.[stage.id - 1] && (
                          <div className="mt-2 text-[10px] font-mono text-emerald-400 rf-bg-950 rounded px-2.5 py-1 border border-emerald-500/10">
                            Status: Completed ({workflowResult.stages[stage.id - 1].durationMs}ms) | {workflowResult.stages[stage.id - 1].log}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {executionError && (
                <div className="mt-6 rounded-lg bg-rose-500/10 p-4 border border-rose-500/20 text-xs text-rose-400">
                  <strong>Cutover Blocked:</strong> {executionError}
                </div>
              )}

              {workflowResult && (
                <div className="mt-6 rounded-lg bg-emerald-500/10 p-4 border border-emerald-500/20 text-xs text-emerald-400">
                  <strong>Success:</strong> Cutover workflow completed successfully at {new Date(workflowResult.timestamp).toLocaleString()}! Platform is active and online.
                </div>
              )}

              <div className="mt-8 flex justify-end">
                <button
                  onClick={handleTriggerCutover}
                  disabled={isExecuting || !Object.values(checklist).every(Boolean)}
                  className={`inline-flex items-center gap-2 font-semibold rounded-lg px-5 py-3 text-sm transition-all duration-200 ${
                    Object.values(checklist).every(Boolean)
                      ? isExecuting
                        ? 'bg-sky-700/50 text-[var(--foreground)] opacity-70 cursor-not-allowed'
                        : 'bg-sky-500 hover:bg-sky-400 text-slate-950 shadow-lg shadow-sky-500/10'
                      : 'rf-bg-800 text-[var(--foreground)] opacity-60 cursor-not-allowed border border-slate-750'
                  }`}
                >
                  {isExecuting ? 'Executing Cutover Stages...' : 'Execute Production Cutover'}
                </button>
              </div>
            </div>
          </div>

          {/* Right: Pilot Status & Hypercare Tracker */}
          <div className="space-y-8">
            {/* A. PILOT DURATION TRACKER */}
            <div className="rounded-xl border border-[var(--glass-border)] rf-bg-900 p-6 backdrop-blur-sm">
              <h3 className="text-base font-semibold text-[var(--foreground)] mb-4">Pilot Duration Tracker</h3>
              {pilotLoading ? (
                <div className="text-xs text-[var(--foreground)] opacity-60 animate-pulse">Loading pilot duration...</div>
              ) : pilotStatus ? (
                <div className="space-y-4">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-[var(--foreground)] opacity-70">Active Pilot Run:</span>
                    <span className="font-mono text-[var(--foreground)] font-semibold">{pilotStatus.durationDaysFormatted} / 28 Days</span>
                  </div>

                  {/* Progress bar */}
                  <div className="h-2 w-full rf-bg-950 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        pilotStatus.clearanceGranted ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                      style={{ width: `${Math.min((pilotStatus.durationDays / 28) * 100, 100)}%` }}
                    />
                  </div>

                  <div className="text-[11px] leading-relaxed text-[var(--foreground)] opacity-70 rf-bg-950 rounded-lg p-3 border border-slate-850">
                    <div className="flex justify-between mb-1">
                      <span>Start Date:</span>
                      <span className="font-mono text-[var(--foreground)] opacity-80">{new Date(pilotStatus.startDate).toLocaleDateString()}</span>
                    </div>
                    <div className="flex justify-between mb-2">
                      <span>Clearance Bounds:</span>
                      <span className="text-[var(--foreground)] opacity-80">14 to 28 Days</span>
                    </div>
                    <div className="border-t border-[var(--glass-border)] pt-2 flex justify-between items-center">
                      <span>Launch Clearance:</span>
                      <span className={`font-semibold ${pilotStatus.clearanceGranted ? 'text-emerald-400' : 'text-amber-400'}`}>
                        {pilotStatus.clearanceGranted ? 'GRANTED' : 'BLOCKED'}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-[var(--foreground)] opacity-60">Pilot tracker offline.</div>
              )}
            </div>

            {/* B. HYPERCARE 30-DAY METRICS TRACKER */}
            <div className="rounded-xl border border-[var(--glass-border)] rf-bg-900 p-6 backdrop-blur-sm">
              <h3 className="text-base font-semibold text-[var(--foreground)] mb-4">Hypercare Metrics Monitoring</h3>
              {hypercareLoading ? (
                <div className="text-xs text-[var(--foreground)] opacity-60 animate-pulse">Fetching Hypercare metrics...</div>
              ) : hypercareStatus ? (
                <div className="space-y-5">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-[var(--foreground)] opacity-70">Hypercare Status:</span>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
                      hypercareStatus.active ? 'bg-emerald-500/10 text-emerald-400' : 'rf-bg-800 text-[var(--foreground)] opacity-60'
                    }`}>
                      {hypercareStatus.active ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </div>

                  {/* Errors Vector */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[var(--foreground)] opacity-70">Vector 1: System Errors (24h)</span>
                      <span className={`font-mono font-semibold ${hypercareStatus.metrics.errors.criticalCount > 0 ? 'text-rose-400' : 'text-[var(--foreground)] opacity-80'}`}>
                        {hypercareStatus.metrics.errors.criticalCount} Critical
                      </span>
                    </div>
                    <div className="h-1.5 w-full rf-bg-950 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${hypercareStatus.metrics.errors.criticalCount > 5 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                        style={{ width: `${Math.min((hypercareStatus.metrics.errors.criticalCount / 10) * 100, 100)}%` }}
                      />
                    </div>
                  </div>

                  {/* Performance Vector */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[var(--foreground)] opacity-70">Vector 2: Average Query Latency</span>
                      <span className="font-mono text-[var(--foreground)] opacity-80 font-semibold">
                        {hypercareStatus.metrics.performance.averageQueryLatencyMs.toFixed(1)} ms
                      </span>
                    </div>
                    <div className="h-1.5 w-full rf-bg-950 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${hypercareStatus.metrics.performance.averageQueryLatencyMs > 200 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                        style={{ width: `${Math.min((hypercareStatus.metrics.performance.averageQueryLatencyMs / 300) * 100, 100)}%` }}
                      />
                    </div>
                  </div>

                  {/* Notifications Vector */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[var(--foreground)] opacity-70">Vector 3: Dispatch Failure Rate</span>
                      <span className="font-mono text-[var(--foreground)] opacity-80 font-semibold">
                        {hypercareStatus.metrics.notifications.failureRate.toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rf-bg-950 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${hypercareStatus.metrics.notifications.failureRate > 10 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                        style={{ width: `${Math.min(hypercareStatus.metrics.notifications.failureRate * 5, 100)}%` }}
                      />
                    </div>
                  </div>

                  {/* Feedback Vector */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[var(--foreground)] opacity-70">Vector 4: Neg. User Feedback</span>
                      <span className="font-mono text-[var(--foreground)] opacity-80 font-semibold">
                        {hypercareStatus.metrics.feedback.negativeFeedbackRatio.toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rf-bg-950 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${hypercareStatus.metrics.feedback.negativeFeedbackRatio > 15 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                        style={{ width: `${Math.min(hypercareStatus.metrics.feedback.negativeFeedbackRatio * 4, 100)}%` }}
                      />
                    </div>
                  </div>

                  {hypercareStatus.alertTriggered && (
                    <div className="rounded-lg bg-rose-500/10 p-3 border border-rose-500/20 text-[10px] text-rose-400 leading-normal">
                      <strong>SRE Trigger Alert:</strong> {hypercareStatus.alertReasons.join(' | ')}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-[var(--foreground)] opacity-60">Hypercare tracker offline.</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
