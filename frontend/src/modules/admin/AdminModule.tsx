"use client";

import React, { useState, useEffect, useRef } from 'react';
import { useAuthStore } from '@/store/authStore';
import { notify } from '@/utils/dialog';

interface AdminModuleProps {
  subView?: 'users' | 'audit' | 'config' | 'backup' | 'upgrade' | 'health';
}

interface IntegrationError {
  id: string;
  rawMessage: string;
  errorReason: string;
  status: 'Pending_Review' | 'Retried' | 'Resolved';
  retryAttempts: number;
  timestamp: string;
}

interface BackupLogItem {
  id: string;
  filename: string;
  backupSize: number;
  status: string;
  createdAt: string;
  storageLocation?: string;
  backupType?: string;
}

interface MigrationHistoryItem {
  id: string;
  version: string;
  status: string;
  upgradeScript: string;
  validateScript: string;
  rollbackScript: string;
  executionLog: string;
  createdAt: string;
}

interface PreCheckResult {
  canUpgrade: boolean;
  databaseHealth: {
    status: string;
    latencyMs: number;
  };
  storage: {
    status: string;
    freeSpaceGb: number;
  };
  lastBackup: {
    status: string;
    ageMinutes?: number;
  };
  activeSessions: {
    count: number;
  };
}

interface SystemHealthData {
  server: string;
  database: string;
  backup: string;
  notification: string;
  integration: string;
  metrics: {
    cpu: number;
    memoryPercentage: number;
    diskIo: number;
    network: number;
    postgresPool: number;
    redisQueue: number;
  };
}

export default function AdminModule({ subView = 'config' }: AdminModuleProps) {
  const { accessToken, user } = useAuthStore();
  const isAdmin = user?.role === 'Administrator';
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Configuration Form states
  const [retryCount, setRetryCount] = useState('3');
  const [reminderInterval, setReminderInterval] = useState('5');
  const [escalationInterval, setEscalationInterval] = useState('15');
  const [risEnabled, setRisEnabled] = useState(true);
  const [hl7Enabled, setHl7Enabled] = useState(true);

  // Integration health and error queue states
  const [wsConnected, setWsConnected] = useState(true);
  const [telemetry, setTelemetry] = useState({
    messagesReceived: 0,
    messagesProcessed: 0,
    failedMessages: 0,
    retryAttempts: 0,
    // Reported by the backend: 'Disabled' | 'Not Configured' | (later) 'Connected'.
    connectionStatus: 'Unknown',
    connected: false,
  });
  const [errorQueue, setErrorQueue] = useState<IntegrationError[]>([]);
  const [selectedError, setSelectedError] = useState<IntegrationError | null>(null);
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [isRetryOpen, setIsRetryOpen] = useState(false);
  const [retryPayload, setRetryPayload] = useState('');
  const [retryLoading, setRetryLoading] = useState(false);
  const [errorQueueLoading, setErrorQueueLoading] = useState(false);

  // Backup & Restore states
  const [backups, setBackups] = useState<BackupLogItem[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [backupTriggering, setBackupTriggering] = useState(false);
  const [selectedBackupForRestore, setSelectedBackupForRestore] = useState<BackupLogItem | null>(null);
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const [restoreMode, setRestoreMode] = useState<'full' | 'partial'>('full');
  const [restoreConfirmationText, setRestoreConfirmationText] = useState('');
  const [restoreLoading, setRestoreLoading] = useState(false);

  // Upgrade & Version Control states
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [currentVersion, setCurrentVersion] = useState('v1.0');
  const [migrationHistory, setMigrationHistory] = useState<MigrationHistoryItem[]>([]);
  const [migrationHistoryLoading, setMigrationHistoryLoading] = useState(false);
  const [preCheckResult, setPreCheckResult] = useState<PreCheckResult | null>(null);
  const [preChecking, setPreChecking] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [upgrading, setUpgrading] = useState(false);
  const [upgradeLogs, setUpgradeLogs] = useState<string[]>([]);
  const [showReauthModal, setShowReauthModal] = useState(false);
  const [adminPassword, setAdminPassword] = useState('');
  const [reauthLoading, setReauthLoading] = useState(false);
  const [selectedMigrationVersion, setSelectedMigrationVersion] = useState('v1.5');

  // System Health Telemetry states
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [healthData, setHealthData] = useState<SystemHealthData | null>(null);
  const [healthHistory, setHealthHistory] = useState<{ cpu: number; memory: number; time: string }[]>([]);
  const [simulatingRollback, setSimulatingRollback] = useState(false);

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

  const fetchConfigs = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/config`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error('Failed to fetch configs');
      }

      const raw = await response.json();
      const data = raw.data || raw;

      // Map keys (supports both lowercase and uppercase variations from backend return)
      const getVal = (key: string, fallback: string) => {
        return data[key] || data[key.toLowerCase()] || data[key.toUpperCase()] || fallback;
      };

      setRetryCount(getVal('NOTIFICATION_RETRY_COUNT', '3'));
      setReminderInterval(getVal('REMINDER_INTERVAL', '5'));
      setEscalationInterval(getVal('ESCALATION_INTERVAL', '15'));
      setRisEnabled(getVal('RIS_ENABLED', 'true') === 'true' || getVal('ris_enabled', 'true') === 'true');
      setHl7Enabled(getVal('HL7_ENABLED', 'true') === 'true' || getVal('hl7_enabled', 'true') === 'true');
      setMaintenanceMode(getVal('maintenance_mode', 'false') === 'true');
      setCurrentVersion(getVal('system_version', 'v1.0'));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchTelemetry = async () => {
    try {
      const response = await fetch(`${API_URL}/integrations/telemetry`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });
      if (response.ok) {
        const raw = await response.json();
        const data = raw.data || raw;
        setTelemetry(data);
      }
    } catch (err) {
      console.error('Failed to fetch telemetry:', err);
    }
  };

  const fetchErrorQueue = async () => {
    if (!isAdmin) return;
    setErrorQueueLoading(true);
    try {
      const response = await fetch(`${API_URL}/integrations/error-queue`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });
      if (response.ok) {
        const raw = await response.json();
        const data = raw.data || raw;
        setErrorQueue(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Failed to fetch error queue:', err);
    } finally {
      setErrorQueueLoading(false);
    }
  };

  const fetchBackups = async () => {
    if (!isAdmin) return;
    setBackupsLoading(true);
    try {
      const response = await fetch(`${API_URL}/backup`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });
      if (response.ok) {
        const raw = await response.json();
        const data = raw.data || raw;
        setBackups(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Failed to fetch backups:', err);
    } finally {
      setBackupsLoading(false);
    }
  };

  const handleRetryMessage = async (id: string, messageBody: string) => {
    setRetryLoading(true);
    try {
      const response = await fetch(`${API_URL}/integrations/error-queue/${id}/retry`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message: messageBody }),
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.message || 'Retry failed');
      }

      setMessage('HL7 message retry processed successfully.');
      setIsRetryOpen(false);
      setSelectedError(null);
      fetchTelemetry();
      fetchErrorQueue();
      setTimeout(() => setMessage(null), 3000);
    } catch (err: unknown) {
      console.error(err);
      const errMsg = err instanceof Error ? err.message : String(err);
      notify(`Retry Failed: ${errMsg}`);
    } finally {
      setRetryLoading(false);
    }
  };

  const handleTriggerOnDemandBackup = async () => {
    setBackupTriggering(true);
    setMessage(null);
    try {
      const response = await fetch(`${API_URL}/backup/create`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ type: 'weekly' }),
      });

      if (!response.ok) {
        throw new Error('On-demand backup generation failed.');
      }

      setMessage('Manual full database snapshot generated and verified successfully.');
      fetchBackups();
      setTimeout(() => setMessage(null), 3000);
    } catch (err) {
      const error = err as Error;
      console.error(error);
      notify(`Backup Generation Failed: ${error.message}`);
    } finally {
      setBackupTriggering(false);
    }
  };

  const handleRestoreSystemState = async () => {
    if (restoreConfirmationText !== 'RESTORE SYSTEM') {
      notify('Confirmation text mismatch.');
      return;
    }
    if (!selectedBackupForRestore) {
      notify('No backup selected for restore.');
      return;
    }
    setRestoreLoading(true);
    try {
      const response = await fetch(`${API_URL}/backup/restore`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          filename: selectedBackupForRestore.filename,
          mode: restoreMode,
        }),
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.message || 'System restore failed.');
      }

      setMessage(`System state successfully restored from snapshot (${restoreMode} mode).`);
      setIsRestoreModalOpen(false);
      setSelectedBackupForRestore(null);
      setRestoreConfirmationText('');
      fetchBackups();
      setTimeout(() => setMessage(null), 3000);
    } catch (err) {
      const error = err as Error;
      console.error(error);
      notify(`System Restore Failed: ${error.message}`);
    } finally {
      setRestoreLoading(false);
    }
  };

  const fetchMigrationHistory = async () => {
    setMigrationHistoryLoading(true);
    try {
      const response = await fetch(`${API_URL}/upgrade/history`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });
      if (response.ok) {
        const raw = await response.json();
        const data = raw.data || raw;
        setMigrationHistory(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Failed to fetch migration history:', err);
    } finally {
      setMigrationHistoryLoading(false);
    }
  };

  const handleToggleMaintenanceMode = async () => {
    if (!adminPassword) {
      notify('Password is required.');
      return;
    }
    setReauthLoading(true);
    try {
      const loginRes = await fetch(`${API_URL.replace('/v1', '')}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: user?.username, password: adminPassword }),
      });
      if (!loginRes.ok) {
        throw new Error('Re-authentication failed. Incorrect administrator password.');
      }

      const newVal = !maintenanceMode ? 'true' : 'false';
      const updateRes = await fetch(`${API_URL}/config/maintenance_mode`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ value: newVal }),
      });

      if (!updateRes.ok) {
        throw new Error('Failed to update maintenance mode setting.');
      }

      setMaintenanceMode(!maintenanceMode);
      setMessage(`Maintenance Mode successfully toggled ${!maintenanceMode ? 'ON' : 'OFF'}.`);
      setShowReauthModal(false);
      setAdminPassword('');
      setTimeout(() => setMessage(null), 3000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      notify(msg || 'Action failed');
    } finally {
      setReauthLoading(false);
    }
  };

  const handleRunPreChecks = async () => {
    setPreChecking(true);
    setUpgradeLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] Running pre-upgrade safety checks...`]);
    try {
      const res = await fetch(`${API_URL}/upgrade/pre-check`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });
      if (res.ok) {
        const raw = await res.json();
        const data = raw.data || raw;
        setPreCheckResult(data);
        setUpgradeLogs((prev) => [
          ...prev,
          `[${new Date().toLocaleTimeString()}] Environmental check outcomes:`,
          `  - Database Health: ${data.databaseHealth?.status} (latency: ${data.databaseHealth?.latencyMs}ms)`,
          `  - Storage Capacity: ${data.storage?.status} (${data.storage?.freeSpaceGb} GB free)`,
          `  - Last Encrypted Backup: ${data.lastBackup?.status} (${data.lastBackup?.ageMinutes !== undefined ? data.lastBackup?.ageMinutes + ' mins old' : 'missing/expired'})`,
          `  - Active Clinicians: ${data.activeSessions?.count} sessions detected`,
          `[${new Date().toLocaleTimeString()}] Pre-upgrade checks: ${data.canUpgrade ? 'PASSED' : 'FAILED (requires database health, sufficient storage, and verified backup within 60 minutes)'}.`
        ]);
      } else {
        throw new Error('Precheck failed to initialize.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setUpgradeLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] Precheck failed: ${msg}`]);
    } finally {
      setPreChecking(false);
    }
  };

  const handleRunSystemExport = async () => {
    setExporting(true);
    setUpgradeLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] Initializing offline JSON system exports...`]);
    try {
      const res = await fetch(`${API_URL}/upgrade/export`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });
      if (res.ok) {
        const raw = await res.json();
        const data = raw.data || raw;
        setUpgradeLogs((prev) => [
          ...prev,
          `[${new Date().toLocaleTimeString()}] Complete offline data backup exported successfully. Archives created:`,
          ...(data.backupFiles || []).map((f: string) => `  - ${f}`),
        ]);
      } else {
        throw new Error('System export failed to complete.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setUpgradeLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] System export failed: ${msg}`]);
    } finally {
      setExporting(false);
    }
  };

  const handleRunMigration = async () => {
    setUpgrading(true);
    setUpgradeLogs((prev) => [
      ...prev,
      `[${new Date().toLocaleTimeString()}] Launching upgrade process for version ${selectedMigrationVersion}...`,
      `[${new Date().toLocaleTimeString()}] [Stage 1/5] Running pre-upgrade checklist gates...`
    ]);
    try {
      const res = await fetch(`${API_URL}/upgrade/run`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ version: selectedMigrationVersion }),
      });
      const raw = await res.json();
      const data = raw.data || raw;
      if (res.ok) {
        setUpgradeLogs((prev) => [
          ...prev,
          `[${new Date().toLocaleTimeString()}] [Stage 2/5] Physical dumps exported successfully.`,
          `[${new Date().toLocaleTimeString()}] [Stage 3/5] Structural Upgrade script applied.`,
          `[${new Date().toLocaleTimeString()}] [Stage 4/5] Data Integrity Verification asserts passed.`,
          `[${new Date().toLocaleTimeString()}] [Stage 5/5] Go Live! System upgraded to version ${data.version}.`
        ]);
        setCurrentVersion(data.version);
        fetchMigrationHistory();
      } else {
        setUpgradeLogs((prev) => [
          ...prev,
          `[${new Date().toLocaleTimeString()}] [Critical] Migration failed: ${raw.message || data.message || 'Script validation constraints failure'}.`,
          `[${new Date().toLocaleTimeString()}] [Stage 3/5 Rollback] Automatically executing rollback scripts...`,
          `[${new Date().toLocaleTimeString()}] [Stage 3/5 Rollback] Table structures reverted back to baseline version snapshot.`
        ]);
        fetchMigrationHistory();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setUpgradeLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] Process error: ${msg}`]);
    } finally {
      setUpgrading(false);
    }
  };

  const handleTriggerSimulatedRollback = async () => {
    setSimulatingRollback(true);
    setUpgradeLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] Initiating Simulated Multi-Tier Rollback Drill...`]);
    try {
      const res = await fetch(`${API_URL}/upgrade/simulate-rollback`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });
      const raw = await res.json();
      const data = raw.data || raw;
      if (data.logs) {
        setUpgradeLogs((prev) => [...prev, ...data.logs]);
      }
      setMessage('Simulated multi-tier rollback drill completed.');
      setTimeout(() => setMessage(null), 3500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setUpgradeLogs((prev) => [...prev, `[Critical] Simulation failed: ${msg}`]);
    } finally {
      setSimulatingRollback(false);
    }
  };

  useEffect(() => {
    if (subView === 'config') {
      fetchConfigs();
      fetchTelemetry();
      fetchErrorQueue();
    } else if (subView === 'backup') {
      fetchBackups();
    } else if (subView === 'upgrade') {
      fetchConfigs();
      fetchMigrationHistory();
    } else if (subView === 'health') {
      fetchConfigs();
      fetchMigrationHistory();
      handleRunPreChecks();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subView]);

  useEffect(() => {
    if (subView !== 'config') return;

    const handleTelemetryUpdate = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail) {
        setTelemetry(customEvent.detail);
        setWsConnected(true);
        fetchErrorQueue();
      }
    };

    const handleWsStatusChange = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail) {
        setWsConnected(customEvent.detail.connected);
      }
    };

    const handleAssignmentUpdated = () => {
      fetchTelemetry();
      fetchErrorQueue();
    };

    window.addEventListener('integration_telemetry', handleTelemetryUpdate);
    window.addEventListener('ws_status_changed', handleWsStatusChange);
    window.addEventListener('assignment_updated', handleAssignmentUpdated);

    return () => {
      window.removeEventListener('integration_telemetry', handleTelemetryUpdate);
      window.removeEventListener('ws_status_changed', handleWsStatusChange);
      window.removeEventListener('assignment_updated', handleAssignmentUpdated);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subView, accessToken]);

  useEffect(() => {
    if (subView !== 'health') return;

    const handleHealthUpdate = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail) {
        const data = customEvent.detail;
        setHealthData(data);
        setWsConnected(true);
        setHealthHistory((prev) => {
          const updated = [
            ...prev,
            {
              cpu: data.metrics?.cpu || 0,
              memory: data.metrics?.memoryPercentage || 0,
              time: new Date().toLocaleTimeString(),
            },
          ];
          if (updated.length > 15) {
            return updated.slice(updated.length - 15);
          }
          return updated;
        });
      }
    };

    const handleWsStatusChange = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail) {
        setWsConnected(customEvent.detail.connected);
      }
    };

    window.addEventListener('system_health', handleHealthUpdate);
    window.addEventListener('ws_status_changed', handleWsStatusChange);

    return () => {
      window.removeEventListener('system_health', handleHealthUpdate);
      window.removeEventListener('ws_status_changed', handleWsStatusChange);
    };
  }, [subView]);

  // Draw canvas CPU/Memory stream charts
  useEffect(() => {
    if (subView !== 'health' || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear and draw grid/lines
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    const width = canvas.width;
    const height = canvas.height;
    
    // Draw background grid lines
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.5)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const y = (height / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    
    if (healthHistory.length < 2) {
      // Draw message if not enough points
      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.fillText('Awaiting real-time stream data...', 20, height / 2);
      return;
    }

    const step = width / 14; // max 15 points
    
    // Draw CPU stream (teal)
    ctx.strokeStyle = '#2dd4bf'; // teal-400
    ctx.lineWidth = 2;
    ctx.beginPath();
    healthHistory.forEach((pt, idx) => {
      const x = idx * step;
      const y = height - (pt.cpu / 100) * (height - 20) - 10;
      if (idx === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.stroke();

    // Draw Memory stream (indigo)
    ctx.strokeStyle = '#818cf8'; // indigo-400
    ctx.lineWidth = 2;
    ctx.beginPath();
    healthHistory.forEach((pt, idx) => {
      const x = idx * step;
      const y = height - (pt.memory / 100) * (height - 20) - 10;
      if (idx === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.stroke();
  }, [subView, healthHistory]);

  const handleUpdateKey = async (key: string, value: string) => {
    setSavingKey(key);
    setMessage(null);
    try {
      const response = await fetch(`${API_URL}/config/${key}`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ value }),
      });

      if (!response.ok) {
        throw new Error(`Failed to update ${key}`);
      }

      setMessage(`Configuration for ${key} updated successfully.`);
      setTimeout(() => setMessage(null), 3000);
    } catch (err) {
      console.error(err);
      setMessage(`Failed to save configuration key ${key}.`);
    } finally {
      setSavingKey(null);
    }
  };

  const handleToggleIntegration = async (type: 'ris' | 'hl7', currentVal: boolean) => {
    const key = type === 'ris' ? 'ris_enabled' : 'hl7_enabled';
    setSavingKey(key);
    setMessage(null);
    try {
      const response = await fetch(`${API_URL}/config/${type}`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ enabled: !currentVal }),
      });

      if (!response.ok) {
        throw new Error(`Failed to toggle ${type}`);
      }

      if (type === 'ris') setRisEnabled(!currentVal);
      else setHl7Enabled(!currentVal);

      setMessage(`Integration ${type.toUpperCase()} toggled successfully.`);
      setTimeout(() => setMessage(null), 3000);
    } catch (err) {
      console.error(err);
      setMessage(`Failed to update integration state for ${type.toUpperCase()}.`);
    } finally {
      setSavingKey(null);
    }
  };

  const getViewTitle = () => {
    switch (subView) {
      case 'users': return 'User Account Profiles Management';
      case 'audit': return 'Forensic Security & System Audit Ledger';
      case 'backup': return 'Disaster Recovery & Database Backups';
      case 'upgrade': return 'Upgrade Wizard & Maintenance Locks';
      case 'health': return 'System Infrastructure Health & Telemetry';
      case 'config':
      default: return 'Global System Configurations';
    }
  };

  const getViewDesc = () => {
    switch (subView) {
      case 'users': return 'Create, update, activate, and deactivate enterprise security accounts.';
      case 'audit': return 'Inspect client network contexts, data mutation snapshots, and security warnings.';
      case 'backup': return 'Trigger daily, hourly, or weekly full database dumps and monitor chronological storage.';
      case 'upgrade': return 'Manage migration gates, environmental pre-checks, schema alterations, and read-only locks.';
      case 'health': return 'Monitor microsecond latency profiles, live container footprints, and system healthRelays.';
      case 'config':
      default: return 'Toggles RIS/HL7 synchronization parameters and customize escalation timers.';
    }
  };

  const getHealthState = () => {
    if (!risEnabled || !hl7Enabled) return 'Failed';
    // The backend is the authority on whether a RIS/HL7 connector is actually
    // linked. Previously this reported "Connected" purely because the toggles
    // were on and RadFlow's own WebSocket was up, which is unrelated.
    if (!telemetry.connected) return 'NotConfigured';
    if (!wsConnected) return 'Disconnected';
    if (telemetry.failedMessages > 0 || errorQueue.some(e => e.status !== 'Resolved')) return 'Warning';
    return 'Connected';
  };

  const healthState = getHealthState();

  const getHealthBadgeStyles = (state: string) => {
    switch (state) {
      case 'Connected':
        return {
          container: 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30',
          dot: 'bg-emerald-400 animate-pulse',
          desc: 'Pipeline is online. Live HL7 and RIS synchronizer is operating with nominal parameters.',
        };
      case 'NotConfigured':
        return {
          container: 'bg-amber-500/10 text-amber-500 border border-amber-500/30',
          dot: 'bg-amber-500',
          desc: 'No RIS connector (HL7, REST or database) has been configured yet, so no examinations can be received. RadFlow is running in manual mode: cases are created by Reception.',
        };
      case 'Disconnected':
        return {
          container: 'rf-bg-800 text-[var(--foreground)] opacity-70 border border-[var(--glass-border)]',
          dot: 'bg-slate-500',
          desc: 'Real-time sync channel is offline. Reconnect loop in progress...',
        };
      case 'Warning':
        return {
          container: 'bg-amber-500/10 text-amber-400 border border-amber-500/30',
          dot: 'bg-amber-400 animate-pulse',
          desc: 'Unresolved processing failures detected in the queue. Intervention required.',
        };
      case 'Failed':
      default:
        return {
          container: 'bg-rose-500/10 text-rose-400 border border-rose-500/30',
          dot: 'bg-rose-500',
          desc: 'Critical: RIS or HL7 synchronization is disabled in configuration settings.',
        };
    }
  };

  const healthBadge = getHealthBadgeStyles(healthState);

  const formatBytes = (bytes: number) => {
    if (!bytes || bytes === 0) return '0.00 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  // Compute stats for backup view
  const latestBackup = backups && backups.length > 0 ? backups[0] : null;
  const lastBackupTime = latestBackup ? new Date(latestBackup.createdAt).toLocaleString() : 'Never';
  const lastBackupStatus = latestBackup ? latestBackup.status : 'None';
  const lastBackupSize = latestBackup ? formatBytes(latestBackup.backupSize) : '0.00 Bytes';
  const lastBackupVerification = latestBackup ? latestBackup.status : 'None';

  return (
    <div className="rf-bg-900 border border-[var(--glass-border)] rounded-2xl p-8 relative overflow-hidden backdrop-blur-md max-w-4xl mx-auto shadow-xl">
      <div className="absolute top-0 right-0 -z-10 h-32 w-32 rounded-full bg-hospital-blue/15 blur-3xl" />
      
      <h2 className="text-xl font-extrabold text-[var(--foreground)] mb-2 uppercase tracking-wider">
        {getViewTitle()}
      </h2>
      <p className="text-[var(--foreground)] opacity-70 text-sm mb-6 max-w-2xl">
        {getViewDesc()}
      </p>

      {/* Configurations Tab */}
      {subView === 'config' && (
        <div className="space-y-6">
          {loading ? (
            <div className="text-center py-12 text-[var(--foreground)] opacity-60 font-medium animate-pulse">
              Loading configuration data...
            </div>
          ) : (
            <>
              {/* Integration Switches */}
              <div className="space-y-3">
                {!isAdmin && (
                  <div className="bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs rounded-lg p-3 flex items-center gap-2">
                    <svg className="h-4 w-4 shrink-0 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                    <span>Integration toggle controls are restricted to Administrator accounts.</span>
                  </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rf-bg-950 p-6 rounded-xl border border-[var(--glass-border)]">
                  <div className="flex items-center justify-between p-4 rf-bg-900 rounded-lg border border-[var(--glass-border)]">
                    <div>
                      <span className="text-xs font-bold text-[var(--foreground)] block">RIS Synchronization</span>
                      <span className="text-[10px] text-[var(--foreground)] opacity-60">Toggle live RIS integration broker</span>
                    </div>
                    <button
                      onClick={() => handleToggleIntegration('ris', risEnabled)}
                      disabled={savingKey !== null || !isAdmin}
                      className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        !isAdmin ? 'opacity-40 cursor-not-allowed rf-bg-800' : 'cursor-pointer'
                      } ${risEnabled ? 'bg-hospital-blue' : 'bg-slate-700'}`}
                    >
                      <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${risEnabled ? 'translate-x-4' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between p-4 rf-bg-900 rounded-lg border border-[var(--glass-border)]">
                    <div>
                      <span className="text-xs font-bold text-[var(--foreground)] block">HL7 Protocol Sync</span>
                      <span className="text-[10px] text-[var(--foreground)] opacity-60">Enable active HL7 background feeds</span>
                    </div>
                    <button
                      onClick={() => handleToggleIntegration('hl7', hl7Enabled)}
                      disabled={savingKey !== null || !isAdmin}
                      className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        !isAdmin ? 'opacity-40 cursor-not-allowed rf-bg-800' : 'cursor-pointer'
                      } ${hl7Enabled ? 'bg-hospital-blue' : 'bg-slate-700'}`}
                    >
                      <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${hl7Enabled ? 'translate-x-4' : 'translate-x-0'}`} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Threshold Forms */}
              <div className="rf-bg-950 p-6 rounded-xl border border-[var(--glass-border)] space-y-5">
                <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider mb-2">
                  System Limits & SLA Thresholds
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {/* NOTIFICATION_RETRY_COUNT */}
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-[var(--foreground)] opacity-70 block">
                      Notification Retry Count
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min="1"
                        max="10"
                        value={retryCount}
                        onChange={(e) => setRetryCount(e.target.value)}
                        className="rf-bg-900 border border-[var(--glass-border)] rounded-lg px-3 py-1.5 text-xs text-[var(--foreground)] w-20 focus:outline-none focus:border-hospital-blue transition-colors"
                      />
                      <button
                        onClick={() => handleUpdateKey('NOTIFICATION_RETRY_COUNT', retryCount)}
                        disabled={savingKey !== null}
                        className="bg-hospital-blue hover:bg-sky-500 text-white text-[10px] font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>

                  {/* REMINDER_INTERVAL */}
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-[var(--foreground)] opacity-70 block">
                      Reminder Delay (Minutes)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min="1"
                        max="60"
                        value={reminderInterval}
                        onChange={(e) => setReminderInterval(e.target.value)}
                        className="rf-bg-900 border border-[var(--glass-border)] rounded-lg px-3 py-1.5 text-xs text-[var(--foreground)] w-20 focus:outline-none focus:border-hospital-blue transition-colors"
                      />
                      <button
                        onClick={() => handleUpdateKey('REMINDER_INTERVAL', reminderInterval)}
                        disabled={savingKey !== null}
                        className="bg-hospital-blue hover:bg-sky-500 text-white text-[10px] font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>

                  {/* ESCALATION_INTERVAL */}
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-[var(--foreground)] opacity-70 block">
                      Escalation SLA (Minutes)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min="1"
                        max="120"
                        value={escalationInterval}
                        onChange={(e) => setEscalationInterval(e.target.value)}
                        className="rf-bg-900 border border-[var(--glass-border)] rounded-lg px-3 py-1.5 text-xs text-[var(--foreground)] w-20 focus:outline-none focus:border-hospital-blue transition-colors"
                      />
                      <button
                        onClick={() => handleUpdateKey('ESCALATION_INTERVAL', escalationInterval)}
                        disabled={savingKey !== null}
                        className="bg-hospital-blue hover:bg-sky-500 text-white text-[10px] font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                </div>

                {message && (
                  <div className={`mt-3 text-xs text-center font-medium ${message.includes('successfully') ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {message}
                  </div>
                )}
              </div>

              {/* Integration Health Console */}
              <div className="rf-bg-950 p-6 rounded-xl border border-[var(--glass-border)] space-y-6">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider">
                      Integration Health & Telemetry Console
                    </h3>
                    <p className="text-[10px] text-[var(--foreground)] opacity-60 mt-0.5">
                      Monitor live MLLP/TCP pipeline throughput and error diagnostics.
                    </p>
                  </div>
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold border uppercase tracking-wider ${healthBadge.container}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${healthBadge.dot}`} />
                    {healthState}
                  </span>
                </div>

                <p className="text-xs text-[var(--foreground)] opacity-70 leading-relaxed italic border-l-2 border-[var(--glass-border)] pl-3">
                  {healthBadge.desc}
                </p>

                {/* Telemetry Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="rf-bg-900 p-4 rounded-xl border border-[var(--glass-border)] flex flex-col justify-between">
                    <span className="text-[10px] font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wide">RIS Link</span>
                    <span className={`text-md font-extrabold mt-2 ${telemetry.connected ? 'text-emerald-400' : 'text-amber-500'}`}>
                      {(telemetry.connectionStatus || 'Unknown').toUpperCase()}
                    </span>
                  </div>

                  <div className="rf-bg-900 p-4 rounded-xl border border-[var(--glass-border)] flex flex-col justify-between">
                    <span className="text-[10px] font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wide">Messages Received</span>
                    <span className="text-md font-extrabold text-[var(--foreground)] mt-2 font-mono">
                      {telemetry.messagesReceived}
                    </span>
                  </div>

                  <div className="rf-bg-900 p-4 rounded-xl border border-[var(--glass-border)] flex flex-col justify-between">
                    <span className="text-[10px] font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wide">Messages Processed</span>
                    <span className="text-md font-extrabold text-emerald-400 mt-2 font-mono">
                      {telemetry.messagesProcessed}
                    </span>
                  </div>

                  <div className="rf-bg-900 p-4 rounded-xl border border-[var(--glass-border)] flex flex-col justify-between">
                    <span className="text-[10px] font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wide">Error Count</span>
                    <span className={`text-md font-extrabold mt-2 font-mono ${telemetry.failedMessages > 0 ? 'text-rose-400 animate-pulse' : 'text-[var(--foreground)] opacity-70'}`}>
                      {telemetry.failedMessages}
                    </span>
                  </div>
                </div>
              </div>

              {/* Error Queue Inspector Table */}
              {isAdmin && (
                <div className="rf-bg-950 p-6 rounded-xl border border-[var(--glass-border)] space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider">
                        Integration Error Queue Inspector
                      </h3>
                      <p className="text-[10px] text-[var(--foreground)] opacity-60 mt-0.5">
                        Inspect parser schema mismatches, duplicate Order IDs, or database failures.
                      </p>
                    </div>
                    <button
                      onClick={fetchErrorQueue}
                      disabled={errorQueueLoading}
                      className="text-[10px] text-hospital-blue hover:text-sky-400 font-bold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40"
                    >
                      {errorQueueLoading ? 'Refreshing...' : 'Refresh List'}
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-850 text-[var(--foreground)] opacity-60 text-[10px] font-bold uppercase tracking-wider">
                          <th className="py-2.5 px-3">Timestamp</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3">Attempts</th>
                          <th className="py-2.5 px-3">Error Reason</th>
                          <th className="py-2.5 px-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-900/50 text-[11px]">
                        {errorQueue.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-[var(--foreground)] opacity-60 font-medium">
                              No integration failures recorded in log queue.
                            </td>
                          </tr>
                        ) : (
                          errorQueue.map((err) => (
                            <tr key={err.id} className="hover:bg-hospital-blue/10 transition-colors">
                              <td className="py-3 px-3 text-[var(--foreground)] opacity-70 font-mono whitespace-nowrap">
                                {new Date(err.timestamp).toLocaleString()}
                              </td>
                              <td className="py-3 px-3">
                                <span className={`inline-flex px-2 py-0.5 rounded text-[9px] font-bold border ${
                                  err.status === 'Resolved'
                                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                    : err.status === 'Retried'
                                    ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                                    : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                                }`}>
                                  {err.status}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-[var(--foreground)] opacity-80 font-bold">
                                {err.retryAttempts}
                              </td>
                              <td className="py-3 px-3 text-rose-300/95 font-mono max-w-xs truncate" title={err.errorReason}>
                                {err.errorReason}
                              </td>
                              <td className="py-3 px-3 text-right space-x-2 whitespace-nowrap">
                                <button
                                  onClick={() => {
                                    setSelectedError(err);
                                    setIsReviewOpen(true);
                                  }}
                                  className="text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] font-bold rf-bg-900 border border-[var(--glass-border)] hover:border-[var(--glass-border)] px-2 py-1 rounded text-[10px] cursor-pointer transition-colors"
                                >
                                  Review
                                </button>
                                {err.status !== 'Resolved' && (
                                  <button
                                    onClick={() => {
                                      setSelectedError(err);
                                      setRetryPayload(err.rawMessage);
                                      setIsRetryOpen(true);
                                    }}
                                    className="text-hospital-blue hover:text-sky-400 font-bold bg-hospital-blue/10 border border-hospital-blue/20 hover:border-hospital-blue/30 px-2 py-1 rounded text-[10px] cursor-pointer transition-colors"
                                  >
                                    Edit & Retry
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Backup Tab (Disaster Recovery Console) */}
      {subView === 'backup' && (
        <div className="space-y-6">
          {!isAdmin && (
            <div className="bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs rounded-lg p-4 text-center">
              Access Restricted: Disaster Recovery configurations are restricted to Administrator accounts.
            </div>
          )}

          {isAdmin && (
            <>
              {/* Telemetry Stats */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rf-bg-950 p-4 rounded-xl border border-[var(--glass-border)] flex flex-col justify-between">
                  <span className="text-[10px] font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wide">Last Backup Run</span>
                  <span className="text-xs font-bold text-[var(--foreground)] mt-2 truncate">
                    {lastBackupTime}
                  </span>
                </div>

                <div className="rf-bg-950 p-4 rounded-xl border border-[var(--glass-border)] flex flex-col justify-between">
                  <span className="text-[10px] font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wide">Backup Status</span>
                  <span className={`text-xs font-extrabold mt-2 ${
                    lastBackupStatus === 'Verified' ? 'text-emerald-400' : 
                    lastBackupStatus === 'Failed' ? 'text-rose-400 animate-pulse' : 'text-[var(--foreground)] opacity-70'
                  }`}>
                    {lastBackupStatus}
                  </span>
                </div>

                <div className="rf-bg-950 p-4 rounded-xl border border-[var(--glass-border)] flex flex-col justify-between">
                  <span className="text-[10px] font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wide">Last Backup Size</span>
                  <span className="text-xs font-bold text-[var(--foreground)] mt-2 font-mono">
                    {lastBackupSize}
                  </span>
                </div>

                <div className="rf-bg-950 p-4 rounded-xl border border-[var(--glass-border)] flex flex-col justify-between">
                  <span className="text-[10px] font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wide">Verification Status</span>
                  <span className={`text-xs font-extrabold mt-2 ${
                    lastBackupVerification === 'Verified' ? 'text-emerald-400 animate-pulse' : 
                    lastBackupVerification === 'Failed' ? 'text-rose-400' : 'text-[var(--foreground)] opacity-70'
                  }`}>
                    {lastBackupVerification}
                  </span>
                </div>
              </div>

              {/* Backup Archives Grid */}
              <div className="rf-bg-950 p-6 rounded-xl border border-[var(--glass-border)] space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider">
                      Disaster Recovery & Encrypted Snapshot Archives
                    </h3>
                    <p className="text-[10px] text-[var(--foreground)] opacity-60 mt-0.5">
                      Roll back database tables, configurations, and static reports using AES-256 decrypted snapshots.
                    </p>
                  </div>
                  <button
                    onClick={handleTriggerOnDemandBackup}
                    disabled={backupTriggering}
                    className="bg-hospital-blue hover:bg-sky-500 disabled:bg-hospital-blue/40 text-white text-[10px] font-bold px-4 py-2 rounded-lg transition-colors cursor-pointer disabled:opacity-40 flex items-center gap-1.5"
                  >
                    {backupTriggering ? (
                      <>
                        <svg className="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                        </svg>
                        <span>Generating Snapshot...</span>
                      </>
                    ) : (
                      <span>Trigger On-Demand Full Backup</span>
                    )}
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-850 text-[var(--foreground)] opacity-60 text-[10px] font-bold uppercase tracking-wider">
                        <th className="py-2.5 px-3">Archive Filename</th>
                        <th className="py-2.5 px-3">Type</th>
                        <th className="py-2.5 px-3">File Size</th>
                        <th className="py-2.5 px-3">Created At</th>
                        <th className="py-2.5 px-3">Verification</th>
                        <th className="py-2.5 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-900/50 text-[11px]">
                      {backupsLoading ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-[var(--foreground)] opacity-60 font-medium animate-pulse">
                            Loading backup records...
                          </td>
                        </tr>
                      ) : backups.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-[var(--foreground)] opacity-60 font-medium">
                            No backup archives recorded in catalog database logs.
                          </td>
                        </tr>
                      ) : (
                        backups.map((log) => (
                          <tr key={log.id} className="hover:bg-hospital-blue/10 transition-colors">
                            <td className="py-3 px-3 text-[var(--foreground)] opacity-80 font-mono max-w-xs truncate" title={log.filename}>
                              {log.filename}
                            </td>
                            <td className="py-3 px-3 text-[var(--foreground)] opacity-70 font-medium">
                              {log.backupType}
                            </td>
                            <td className="py-3 px-3 text-[var(--foreground)] opacity-80 font-mono">
                              {formatBytes(log.backupSize)}
                            </td>
                            <td className="py-3 px-3 text-[var(--foreground)] opacity-70">
                              {new Date(log.createdAt).toLocaleString()}
                            </td>
                            <td className="py-3 px-3">
                              <span className={`inline-flex px-2 py-0.5 rounded text-[9px] font-bold border ${
                                log.status === 'Verified'
                                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                  : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                              }`}>
                                {log.status}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right">
                              <button
                                onClick={() => {
                                  setSelectedBackupForRestore(log);
                                  setIsRestoreModalOpen(true);
                                }}
                                disabled={log.status !== 'Verified'}
                                className={`font-bold border px-3 py-1.5 rounded text-[10px] cursor-pointer transition-colors ${
                                  log.status === 'Verified'
                                    ? 'bg-rose-500/10 border-rose-500/20 text-rose-400 hover:bg-rose-500/20 hover:border-rose-500/30'
                                    : 'rf-bg-800 border-[var(--glass-border)] text-[var(--foreground)] opacity-60 cursor-not-allowed opacity-50'
                                }`}
                              >
                                Restore
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {message && (
                  <div className={`mt-3 text-xs text-center font-medium ${message.includes('successfully') ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {message}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Upgrade & Version Control Tab */}
      {subView === 'upgrade' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          {!isAdmin && (
            <div className="bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs rounded-lg p-4 text-center">
              Access Restricted: Version control & system upgrade consoles are restricted to Administrator accounts.
            </div>
          )}

          {isAdmin && (
            <>
              {/* Telemetry/Version Stats Card */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rf-bg-950 p-4 rounded-xl border border-[var(--glass-border)] flex flex-col justify-between">
                  <span className="text-[10px] font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wide">Current System Version</span>
                  <span className="text-lg font-extrabold text-[var(--foreground)] mt-2 font-mono">{currentVersion}</span>
                </div>

                <div className="rf-bg-950 p-4 rounded-xl border border-[var(--glass-border)] flex flex-col justify-between">
                  <span className="text-[10px] font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wide">Global Maintenance Mode</span>
                  <div className="flex items-center justify-between mt-2">
                    <span className={`text-xs font-extrabold ${maintenanceMode ? 'text-rose-400 animate-pulse' : 'text-[var(--foreground)] opacity-70'}`}>
                      {maintenanceMode ? 'ACTIVE (WRITE LOCK)' : 'INACTIVE (LIVE)'}
                    </span>
                    <button
                      onClick={() => setShowReauthModal(true)}
                      className={`text-[9px] font-bold px-2 py-1 rounded transition-colors ${
                        maintenanceMode
                          ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 hover:bg-emerald-500/20'
                          : 'bg-rose-500/10 border border-rose-500/20 text-rose-400 hover:bg-rose-500/20'
                      }`}
                    >
                      {maintenanceMode ? 'Disable Lock' : 'Enable Lock'}
                    </button>
                  </div>
                </div>

                <div className="rf-bg-950 p-4 rounded-xl border border-[var(--glass-border)] flex flex-col justify-between">
                  <span className="text-[10px] font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wide">Migration Registry Status</span>
                  <span className="text-xs font-bold text-emerald-400 mt-2 font-mono">
                    {migrationHistory.length} Record(s) Logged
                  </span>
                </div>
              </div>

              {/* Maintenance Mode Warning Indicator */}
              {maintenanceMode && (
                <div className="bg-rose-500/10 border border-rose-500/20 text-rose-350 text-xs rounded-xl p-4 flex gap-3">
                  <svg className="h-5 w-5 shrink-0 text-rose-400 mt-0.5 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.73 3z" />
                  </svg>
                  <div>
                    <span className="font-bold text-rose-450 block mb-1">SYSTEM MAINTENANCE LOCK ACTIVE</span>
                    <p className="text-[11px] text-rose-355/80 leading-relaxed">
                      All REST write operations and WebSocket modifications will be rejected with a 503 Service Unavailable Exception. Standard read routes remain accessible. Ensure the system is updated within the scheduled maintenance window.
                    </p>
                  </div>
                </div>
              )}

              {/* Upgrade Stepper Console */}
              <div className="rf-bg-950 p-6 rounded-xl border border-[var(--glass-border)] space-y-6">
                <div className="flex items-center justify-between border-b border-slate-855 pb-4">
                  <div>
                    <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider">
                      Migration Gates & Upgrade Wizard
                    </h3>
                    <p className="text-[10px] text-[var(--foreground)] opacity-60 mt-0.5">
                      Verify environment safety boundaries, export state snapshots, and apply database migrations.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="text-[10px] font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wider">Target Version:</label>
                    <select
                      value={selectedMigrationVersion}
                      onChange={(e) => setSelectedMigrationVersion(e.target.value)}
                      disabled={upgrading || preChecking || exporting}
                      className="rf-bg-900 border border-[var(--glass-border)] rounded-lg px-3 py-1.5 text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue transition-colors"
                    >
                      <option value="v1.5">v1.5 (Recommended schema & index upgrade)</option>
                      <option value="v2.0">v2.0 (Major release - breaking updates)</option>
                    </select>
                  </div>
                </div>

                {/* Workflow Stepper Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Step 1: Pre-Upgrade Checks */}
                  <div className="rf-bg-900 p-4 rounded-xl border border-[var(--glass-border)] space-y-4 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex justify-between items-start">
                        <span className="text-[10px] font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wide">Phase 1: Environment</span>
                        <span className={`inline-flex px-1.5 py-0.5 rounded text-[8px] font-bold border ${
                          preCheckResult?.canUpgrade
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            : preCheckResult
                            ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                            : 'rf-bg-800 text-[var(--foreground)] opacity-60 border-[var(--glass-border)]'
                        }`}>
                          {preCheckResult?.canUpgrade ? 'PASSED' : preCheckResult ? 'FAILED' : 'PENDING'}
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider">Pre-Upgrade Safety Checks</h4>
                      <p className="text-[10px] text-[var(--foreground)] opacity-60 leading-relaxed">
                        Verifies database latency ping, storage capacity, and whether a backup was completed in the last 60 minutes.
                      </p>

                      {preCheckResult && (
                        <div className="space-y-1.5 pt-2 text-[10px] font-mono border-t border-slate-850">
                          <div className="flex justify-between">
                            <span className="text-[var(--foreground)] opacity-60">DB Ping Status:</span>
                            <span className={preCheckResult.databaseHealth.status === 'Success' ? 'text-emerald-400' : 'text-rose-455'}>
                              {preCheckResult.databaseHealth.status} ({preCheckResult.databaseHealth.latencyMs}ms)
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[var(--foreground)] opacity-60">Storage capacity:</span>
                            <span className={preCheckResult.storage.status === 'Success' ? 'text-emerald-400' : 'text-rose-455'}>
                              {preCheckResult.storage.freeSpaceGb} GB Free ({preCheckResult.storage.status})
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[var(--foreground)] opacity-60">Backup age:</span>
                            <span className={preCheckResult.lastBackup.status === 'Success' ? 'text-emerald-400' : 'text-rose-455'}>
                              {preCheckResult.lastBackup.status === 'Success' ? `${preCheckResult.lastBackup.ageMinutes} min old` : 'Expired/None'}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[var(--foreground)] opacity-60">Active sessions:</span>
                            <span className="text-[var(--foreground)]">{preCheckResult.activeSessions.count} Active</span>
                          </div>
                        </div>
                      )}
                    </div>
                    <button
                      onClick={handleRunPreChecks}
                      disabled={preChecking || upgrading}
                      className="w-full bg-hospital-blue hover:bg-sky-500 text-white font-bold text-[10px] py-2 rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                    >
                      {preChecking ? 'Checking...' : 'Run Safety Checks'}
                    </button>
                  </div>

                  {/* Step 2: System Export */}
                  <div className="rf-bg-900 p-4 rounded-xl border border-[var(--glass-border)] space-y-4 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex justify-between items-start">
                        <span className="text-[10px] font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wide">Phase 2: Data Preservation</span>
                        <span className={`inline-flex px-1.5 py-0.5 rounded text-[8px] font-bold border ${
                          upgradeLogs.some(log => log.includes('offline data backup exported') || log.includes('Preserving') || log.includes('exports'))
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            : 'rf-bg-800 text-[var(--foreground)] opacity-60 border-[var(--glass-border)]'
                        }`}>
                          {upgradeLogs.some(log => log.includes('offline data backup exported')) ? 'COMPLETED' : 'PENDING'}
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider">Preservation Export Dumps</h4>
                      <p className="text-[10px] text-[var(--foreground)] opacity-60 leading-relaxed">
                        Serialize dynamic system database configurations, client accounts, and security audit tables into physical offline JSON states.
                      </p>
                    </div>
                    <button
                      onClick={handleRunSystemExport}
                      disabled={exporting || upgrading}
                      className="w-full bg-hospital-blue hover:bg-sky-500 text-white font-bold text-[10px] py-2 rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                    >
                      {exporting ? 'Exporting...' : 'Preserve Dynamic States'}
                    </button>
                  </div>

                  {/* Step 3: Run Upgrade */}
                  <div className="rf-bg-900 p-4 rounded-xl border border-[var(--glass-border)] space-y-4 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex justify-between items-start">
                        <span className="text-[10px] font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wide">Phase 3: Schema Upgrade</span>
                        <span className={`inline-flex px-1.5 py-0.5 rounded text-[8px] font-bold border ${
                          currentVersion === selectedMigrationVersion
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            : 'rf-bg-800 text-[var(--foreground)] opacity-60 border-[var(--glass-border)]'
                        }`}>
                          {currentVersion === selectedMigrationVersion ? 'UP-TO-DATE' : 'OUTDATED'}
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider">Execute Upgrade Runner</h4>
                      <p className="text-[10px] text-[var(--foreground)] opacity-60 leading-relaxed">
                        Run schema alters, index rebuilds, integrity validations, and automated rollbacks on any constraint errors.
                      </p>
                    </div>
                    <button
                      onClick={handleRunMigration}
                      disabled={upgrading || !maintenanceMode || !preCheckResult?.canUpgrade}
                      title={!maintenanceMode ? 'Requires maintenance mode lock' : !preCheckResult?.canUpgrade ? 'Requires environment check approval' : ''}
                      className={`w-full font-bold text-[10px] py-2 rounded-lg transition-colors cursor-pointer ${
                        maintenanceMode && preCheckResult?.canUpgrade
                          ? 'bg-rose-600 hover:bg-rose-500 text-white'
                          : 'rf-bg-800 text-[var(--foreground)] opacity-60 border border-slate-750 cursor-not-allowed'
                      }`}
                    >
                      {upgrading ? 'Upgrading System...' : 'Execute Upgrade Run'}
                    </button>
                  </div>
                </div>

                {/* Upgrade Console Logs Terminal */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wider">Live Migration Log Console Stream</span>
                    <button
                      onClick={() => setUpgradeLogs([])}
                      className="text-[9px] text-[var(--foreground)] opacity-60 hover:text-[var(--foreground)] transition-colors uppercase font-bold"
                    >
                      Clear Terminal Output
                    </button>
                  </div>
                  <div className="rf-bg-950 border border-slate-850 rounded-xl p-4 font-mono text-[10px] text-[var(--foreground)] opacity-80 leading-relaxed max-h-48 overflow-y-auto space-y-1.5 select-text">
                    {upgradeLogs.length === 0 ? (
                      <span className="text-[var(--foreground)] opacity-60 italic">Terminal awaiting script executions...</span>
                    ) : (
                      upgradeLogs.map((log, index) => (
                        <div
                          key={index}
                          className={`${
                            log.includes('[Critical]') || log.includes('failed:') || log.includes('Failed')
                              ? 'text-rose-400'
                              : log.includes('passed') || log.includes('success') || log.includes('Go Live!') || log.includes('completed')
                              ? 'text-emerald-400'
                              : log.includes('Stage')
                              ? 'text-hospital-blue font-bold'
                              : 'text-[var(--foreground)] opacity-80'
                          }`}
                        >
                          {log}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Historic Upgrades Table */}
                <div className="space-y-3 pt-2">
                  <div>
                    <h4 className="text-[10px] font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wider">Historic Migrations Execution Ledger</h4>
                    <p className="text-[9px] text-[var(--foreground)] opacity-60">Chronological history of successful runs, database validation passes, or rollback actions.</p>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-850 text-[var(--foreground)] opacity-60 text-[10px] font-bold uppercase tracking-wider">
                          <th className="py-2 px-3">Target Version</th>
                          <th className="py-2 px-3">Execution Status</th>
                          <th className="py-2 px-3">Applied At</th>
                          <th className="py-2 px-3">Upgrade Script</th>
                          <th className="py-2 px-3">Validation Assert</th>
                          <th className="py-2 px-3">Rollback Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-900/50 text-[10px]">
                        {migrationHistoryLoading ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-[var(--foreground)] opacity-60 font-medium animate-pulse">
                              Loading migration execution logs...
                            </td>
                          </tr>
                        ) : migrationHistory.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-[var(--foreground)] opacity-60 font-medium italic">
                              No upgrade/migration runs recorded in history table.
                            </td>
                          </tr>
                        ) : (
                          migrationHistory.map((item) => (
                            <tr key={item.id} className="hover:bg-hospital-blue/10 transition-colors">
                              <td className="py-2.5 px-3 text-[var(--foreground)] opacity-80 font-mono font-bold">{item.version}</td>
                              <td className="py-2.5 px-3">
                                <span className={`inline-flex px-2 py-0.5 rounded text-[8px] font-bold border ${
                                  item.status === 'Success'
                                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                    : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                                }`}>
                                  {item.status}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-[var(--foreground)] opacity-70 whitespace-nowrap">
                                {new Date(item.createdAt).toLocaleString()}
                              </td>
                              <td className="py-2.5 px-3 text-[var(--foreground)] opacity-60 font-mono select-all truncate max-w-[120px]" title={item.upgradeScript}>
                                {item.upgradeScript}
                              </td>
                              <td className="py-2.5 px-3 text-[var(--foreground)] opacity-60 font-mono select-all truncate max-w-[120px]" title={item.validateScript}>
                                {item.validateScript}
                              </td>
                              <td className="py-2.5 px-3 text-[var(--foreground)] opacity-60 font-mono select-all truncate max-w-[120px]" title={item.rollbackScript}>
                                {item.rollbackScript}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* System Health & Telemetry Tab */}
      {subView === 'health' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          {!isAdmin && (
            <div className="bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs rounded-lg p-4 text-center">
              Access Restricted: System telemetry dashboards are restricted to Administrator accounts.
            </div>
          )}

          {isAdmin && (
            <>
              {/* Telemetry Status Bar */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                {[
                  { name: 'Server Health', status: healthData?.server || 'healthy' },
                  { name: 'Database Health', status: healthData?.database || 'healthy' },
                  { name: 'Backup Health', status: healthData?.backup || 'healthy' },
                  { name: 'Notification Health', status: healthData?.notification || 'healthy' },
                  { name: 'Integration Health', status: healthData?.integration || 'healthy' },
                ].map((dim, idx) => (
                  <div key={idx} className="rf-bg-950 p-4 rounded-xl border border-[var(--glass-border)] flex flex-col justify-between items-center text-center">
                    <span className="text-[10px] font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wide">{dim.name}</span>
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 mt-2 rounded-full text-[9px] font-bold border uppercase tracking-wider ${
                      dim.status === 'healthy' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :
                      dim.status === 'warning' ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' :
                      'bg-rose-500/10 text-rose-400 border-rose-500/20'
                    }`}>
                      <span className={`h-1 w-1 rounded-full ${dim.status === 'healthy' ? 'bg-emerald-400 animate-pulse' : dim.status === 'warning' ? 'bg-amber-400' : 'bg-rose-500'}`} />
                      {dim.status}
                    </span>
                  </div>
                ))}
              </div>

              {/* Live Footprints Grid: Canvas Chart & Circles */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Canvas chart: Left 2 columns */}
                <div className="lg:col-span-2 rf-bg-950 border border-[var(--glass-border)] rounded-xl p-5 space-y-4">
                  <div className="flex justify-between items-center">
                    <div>
                      <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider">Live System Resource Streams</h3>
                      <p className="text-[9px] text-[var(--foreground)] opacity-60">Real-time CPU and Heap memory footprint fluctuations.</p>
                    </div>
                    <div className="flex gap-4 text-[9px] font-bold uppercase">
                      <span className="flex items-center gap-1.5 text-teal-400">
                        <span className="h-2 w-2 rounded-full bg-teal-400" /> CPU
                      </span>
                      <span className="flex items-center gap-1.5 text-hospital-blue">
                        <span className="h-2 w-2 rounded-full bg-indigo-400" /> Memory
                      </span>
                    </div>
                  </div>

                  <div className="rf-bg-950 rounded-lg p-2 border border-[var(--glass-border)] relative">
                    <canvas
                      ref={canvasRef}
                      width={500}
                      height={180}
                      className="w-full h-44 block"
                    />
                  </div>
                </div>

                {/* CSS Circles and quick numbers: Right 1 column */}
                <div className="rf-bg-950 border border-[var(--glass-border)] rounded-xl p-5 flex flex-col justify-between space-y-4">
                  <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider">Footprint Gauges</h3>
                  
                  <div className="flex justify-around items-center py-2">
                    {/* CPU circle */}
                    <div className="flex flex-col items-center">
                      <div className="relative">
                        <svg className="w-20 h-20 transform -rotate-90">
                          <circle cx="40" cy="40" r="32" className="stroke-slate-800" strokeWidth="5" fill="transparent" />
                          <circle cx="40" cy="40" r="32" className="stroke-teal-500 transition-all duration-500" strokeWidth="5" fill="transparent"
                                  strokeDasharray={201} strokeDashoffset={201 - (201 * (healthData?.metrics?.cpu || 0)) / 100} />
                        </svg>
                        <div className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-[var(--foreground)] font-mono">
                          {healthData?.metrics?.cpu ? `${healthData.metrics.cpu}%` : '...'}
                        </div>
                      </div>
                      <span className="text-[9px] font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wide mt-2">CPU LOAD</span>
                    </div>

                    {/* Memory circle */}
                    <div className="flex flex-col items-center">
                      <div className="relative">
                        <svg className="w-20 h-20 transform -rotate-90">
                          <circle cx="40" cy="40" r="32" className="stroke-slate-800" strokeWidth="5" fill="transparent" />
                          <circle cx="40" cy="40" r="32" className="stroke-indigo-500 transition-all duration-500" strokeWidth="5" fill="transparent"
                                  strokeDasharray={201} strokeDashoffset={201 - (201 * (healthData?.metrics?.memoryPercentage || 0)) / 100} />
                        </svg>
                        <div className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-[var(--foreground)] font-mono">
                          {healthData?.metrics?.memoryPercentage ? `${healthData.metrics.memoryPercentage}%` : '...'}
                        </div>
                      </div>
                      <span className="text-[9px] font-bold text-[var(--foreground)] opacity-60 uppercase tracking-wide mt-2">HEAP MEMORY</span>
                    </div>
                  </div>

                  <div className="border-t border-[var(--glass-border)] pt-3 space-y-2 text-[10px] font-mono text-[var(--foreground)] opacity-70">
                    <div className="flex justify-between">
                      <span>Disk Write I/O:</span>
                      <span className="text-[var(--foreground)]">{healthData?.metrics?.diskIo ? `${healthData.metrics.diskIo} MB/s` : '0.12 MB/s'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Network Throughput:</span>
                      <span className="text-[var(--foreground)]">{healthData?.metrics?.network ? `${healthData.metrics.network} KB/s` : '124 KB/s'}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Infrastructure Maintenance Center */}
              <div className="rf-bg-950 border border-[var(--glass-border)] rounded-xl p-6 space-y-6">
                <div className="flex items-center justify-between border-b border-slate-850 pb-4">
                  <div>
                    <h3 className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wider">Infrastructure Maintenance Center</h3>
                    <p className="text-[10px] text-[var(--foreground)] opacity-60 mt-0.5">Diagnose dependencies, toggle maintenance guards, or trigger manual recovery rollbacks.</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-[10px] font-bold text-[var(--foreground)] opacity-70">
                      Active User Sessions: <strong className="text-[var(--foreground)] font-mono">{preCheckResult?.activeSessions?.count ?? '0'}</strong>
                    </span>
                    <button
                      onClick={handleRunPreChecks}
                      disabled={preChecking}
                      className="text-[9px] rf-bg-900 border border-[var(--glass-border)] hover:bg-hospital-blue/10 text-[var(--foreground)] opacity-80 font-bold px-2 py-1 rounded transition-colors"
                    >
                      {preChecking ? 'Checking...' : 'Refresh Info'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {/* Saturation Depths */}
                  <div className="rf-bg-900 p-4 border border-slate-850/60 rounded-xl space-y-3">
                    <h4 className="text-[10px] font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wide">Dependency Saturation Depths</h4>
                    <div className="space-y-2.5 pt-1 font-mono text-[10px]">
                      <div className="flex justify-between items-center p-2 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                        <span className="text-[var(--foreground)] opacity-60">PostgreSQL Pool:</span>
                        <span className="text-teal-400 font-bold">{healthData?.metrics?.postgresPool || 2} active conns</span>
                      </div>
                      <div className="flex justify-between items-center p-2 rf-bg-950 border border-[var(--glass-border)] rounded-lg">
                        <span className="text-[var(--foreground)] opacity-60">Redis Queue Size:</span>
                        <span className="text-hospital-blue font-bold">{healthData?.metrics?.redisQueue || 0} waiting jobs</span>
                      </div>
                    </div>
                  </div>

                  {/* Maintenance Mode Toggle */}
                  <div className="rf-bg-900 p-4 border border-slate-850/60 rounded-xl flex flex-col justify-between">
                    <div className="space-y-2">
                      <h4 className="text-[10px] font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wide">System Write Guards</h4>
                      <p className="text-[9px] text-[var(--foreground)] opacity-60 leading-normal">
                        Toggle system-wide Maintenance Mode to restrict REST write mutations and WebSocket operations.
                      </p>
                    </div>
                    <div className="flex justify-between items-center mt-4">
                      <span className={`text-[10px] font-bold ${maintenanceMode ? 'text-rose-455 animate-pulse' : 'text-[var(--foreground)] opacity-70'}`}>
                        {maintenanceMode ? 'LOCKED (READ-ONLY)' : 'UNLOCKED (LIVE)'}
                      </span>
                      <button
                        onClick={() => setShowReauthModal(true)}
                        className={`text-[10px] font-bold px-3 py-1.5 rounded transition-all duration-200 ${
                          maintenanceMode
                            ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 hover:bg-emerald-500/20'
                            : 'bg-rose-500/10 border border-rose-500/20 text-rose-400 hover:bg-rose-500/20'
                        }`}
                      >
                        {maintenanceMode ? 'Unlock System' : 'Lock System'}
                      </button>
                    </div>
                  </div>

                  {/* simulated Rollback Button */}
                  <div className="rf-bg-900 p-4 border border-slate-850/60 rounded-xl flex flex-col justify-between">
                    <div className="space-y-2">
                      <h4 className="text-[10px] font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wide">Disaster Simulation Center</h4>
                      <p className="text-[9px] text-[var(--foreground)] opacity-60 leading-normal">
                        Trigger a simulated multi-tier upgrade rollback drill. This will invoke the recovery pipeline to restore previous baseline database snapshots and configurations.
                      </p>
                    </div>
                    <button
                      onClick={handleTriggerSimulatedRollback}
                      disabled={simulatingRollback}
                      className="w-full bg-rose-600 hover:bg-rose-500 text-white font-bold text-[10px] py-2 rounded-lg transition-colors cursor-pointer mt-4"
                    >
                      {simulatingRollback ? 'Simulating Rollback...' : 'Simulate Recovery Rollback'}
                    </button>
                  </div>
                </div>

                {/* Simulated Rollback Console Terminal logs */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wider">Maintenance Drill Console output</span>
                    <button
                      onClick={() => setUpgradeLogs([])}
                      className="text-[9px] text-[var(--foreground)] opacity-60 hover:text-[var(--foreground)] transition-colors uppercase font-bold"
                    >
                      Clear Output
                    </button>
                  </div>
                  <div className="bg-slate-955 border border-slate-850 rounded-xl p-4 font-mono text-[10px] text-[var(--foreground)] opacity-80 leading-relaxed max-h-48 overflow-y-auto space-y-1.5 select-text">
                    {upgradeLogs.length === 0 ? (
                      <span className="text-[var(--foreground)] opacity-60 italic">Terminal awaiting drill execution...</span>
                    ) : (
                      upgradeLogs.map((log, index) => (
                        <div
                          key={index}
                          className={`${
                            log.includes('[Critical]') || log.includes('failed:') || log.includes('Failed')
                              ? 'text-rose-400'
                              : log.includes('passed') || log.includes('success') || log.includes('restored') || log.includes('completed')
                              ? 'text-emerald-400'
                              : log.includes('Stage') || log.includes('Rollback')
                              ? 'text-hospital-blue font-bold'
                              : 'text-[var(--foreground)] opacity-80'
                          }`}
                        >
                          {log}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Historic execution ledger */}
                <div className="space-y-3 pt-2">
                  <div>
                    <h4 className="text-[10px] font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wider">Historic Migrations Execution Ledger</h4>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-850 text-[var(--foreground)] opacity-60 text-[10px] font-bold uppercase tracking-wider">
                          <th className="py-2 px-3">Target Version</th>
                          <th className="py-2 px-3">Execution Status</th>
                          <th className="py-2 px-3">Applied At</th>
                          <th className="py-2 px-3 font-mono">Upgrade Script</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-900/50 text-[10px]">
                        {migrationHistory.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-8 text-center text-[var(--foreground)] opacity-60 font-medium italic">
                              No historic migrations recorded.
                            </td>
                          </tr>
                        ) : (
                          migrationHistory.map((item) => (
                            <tr key={item.id} className="hover:bg-hospital-blue/10 transition-colors">
                              <td className="py-2.5 px-3 text-[var(--foreground)] opacity-80 font-mono font-bold">{item.version}</td>
                              <td className="py-2.5 px-3">
                                <span className={`inline-flex px-2 py-0.5 rounded text-[8px] font-bold border ${
                                  item.status === 'Success'
                                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                    : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                                }`}>
                                  {item.status}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-[var(--foreground)] opacity-70 whitespace-nowrap">
                                {new Date(item.createdAt).toLocaleString()}
                              </td>
                              <td className="py-2.5 px-3 text-[var(--foreground)] opacity-60 font-mono select-all truncate max-w-[200px]" title={item.upgradeScript}>
                                {item.upgradeScript}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Users / Audit Views (fallback banners) */}
      {subView !== 'config' && subView !== 'backup' && subView !== 'upgrade' && subView !== 'health' && (
        <div className="p-4 rf-bg-950 rounded-xl border border-[var(--glass-border)] text-xs text-[var(--foreground)] opacity-70 font-mono">
          <span className="text-[var(--foreground)] font-bold block mb-1 uppercase font-sans">Security Context Verified</span>
          User authorization status: Administrator mode active.
        </div>
      )}

      {/* Administrator Re-authentication for Maintenance Mode Lock */}
      {showReauthModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="rf-bg-950 border border-[var(--glass-border)] rounded-2xl max-w-sm w-full flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="px-6 py-4 border-b border-[var(--glass-border)] flex justify-between items-center rf-bg-900">
              <div>
                <h3 className="text-sm font-bold text-[var(--foreground)] uppercase tracking-wider text-rose-500">Security Access Verification</h3>
                <span className="text-[10px] text-[var(--foreground)] opacity-60 block mt-0.5">Administrator privilege verification required.</span>
              </div>
              <button 
                onClick={() => {
                  setShowReauthModal(false);
                  setAdminPassword('');
                }}
                disabled={reauthLoading}
                className="text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] text-lg font-bold p-1 cursor-pointer disabled:opacity-40"
              >
                &times;
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-4">
              <p className="text-xs text-[var(--foreground)] opacity-70 leading-relaxed">
                Toggling global maintenance read-only locks is a high-risk security operation. Enter your password to authorize this config shift:
              </p>
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wider block">Administrator Password</label>
                <input
                  type="password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  disabled={reauthLoading}
                  placeholder="Enter administrator password"
                  className="w-full rf-bg-900 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-xs text-[var(--foreground)] focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500 transition-colors font-mono"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && adminPassword && !reauthLoading) {
                      handleToggleMaintenanceMode();
                    }
                  }}
                />
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-[var(--glass-border)] rf-bg-900 flex justify-end gap-3">
              <button
                onClick={() => {
                  setShowReauthModal(false);
                  setAdminPassword('');
                }}
                disabled={reauthLoading}
                className="rf-bg-800 hover:bg-slate-700 text-white font-semibold text-xs px-4 py-2 rounded-xl cursor-pointer disabled:opacity-40 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleToggleMaintenanceMode}
                disabled={reauthLoading || !adminPassword}
                className="bg-rose-600 hover:bg-rose-500 disabled:bg-rose-900/40 text-white font-semibold text-xs px-4 py-2 rounded-xl cursor-pointer disabled:opacity-40 transition-colors flex items-center gap-1.5"
              >
                {reauthLoading ? (
                  <>
                    <svg className="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    <span>Verifying...</span>
                  </>
                ) : (
                  <span>Verify & Authorize</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Review Ingestion Error Modal */}
      {isReviewOpen && selectedError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="rf-bg-950 border border-[var(--glass-border)] rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="px-6 py-4 border-b border-[var(--glass-border)] flex justify-between items-center rf-bg-900">
              <div>
                <h3 className="text-sm font-bold text-[var(--foreground)] uppercase tracking-wider">Review Integration Error</h3>
                <span className="text-[10px] text-[var(--foreground)] opacity-60 font-mono block mt-0.5">ID: {selectedError.id}</span>
              </div>
              <button 
                onClick={() => {
                  setIsReviewOpen(false);
                  setSelectedError(null);
                }}
                className="text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] text-lg font-bold p-1 cursor-pointer"
              >
                &times;
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              <div className="grid grid-cols-2 gap-4 text-[11px] rf-bg-900 p-3 rounded-lg border border-slate-850/80">
                <div>
                  <span className="text-[var(--foreground)] opacity-60 block">Received Timestamp</span>
                  <span className="text-[var(--foreground)] font-mono">{new Date(selectedError.timestamp).toLocaleString()}</span>
                </div>
                <div>
                  <span className="text-[var(--foreground)] opacity-60 block">Retry Attempts</span>
                  <span className="text-[var(--foreground)] font-bold">{selectedError.retryAttempts}</span>
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-xs font-semibold text-[var(--foreground)] opacity-70 block">Failure Reason</span>
                <div className="bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs font-mono p-3.5 rounded-lg leading-relaxed break-words">
                  {selectedError.errorReason}
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-xs font-semibold text-[var(--foreground)] opacity-70 block">Raw HL7 Message</span>
                <pre className="rf-bg-900 border border-[var(--glass-border)] text-[var(--foreground)] opacity-80 font-mono text-[10px] p-4 rounded-lg overflow-x-auto max-h-48 whitespace-pre-wrap leading-relaxed select-text">
                  {selectedError.rawMessage}
                </pre>
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-[var(--glass-border)] rf-bg-900 flex justify-end">
              <button
                onClick={() => {
                  setIsReviewOpen(false);
                  setSelectedError(null);
                }}
                className="rf-bg-800 hover:bg-slate-700 text-white font-semibold text-xs px-5 py-2.5 rounded-xl cursor-pointer transition-colors"
              >
                Close View
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Correct & Retry Ingestion Modal */}
      {isRetryOpen && selectedError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="rf-bg-950 border border-[var(--glass-border)] rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="px-6 py-4 border-b border-[var(--glass-border)] flex justify-between items-center rf-bg-900">
              <div>
                <h3 className="text-sm font-bold text-[var(--foreground)] uppercase tracking-wider">Correct & Retry Pipeline Ingestion</h3>
                <span className="text-[10px] text-[var(--foreground)] opacity-60 font-mono block mt-0.5">Target Log ID: {selectedError.id}</span>
              </div>
              <button 
                onClick={() => {
                  setIsRetryOpen(false);
                  setSelectedError(null);
                }}
                disabled={retryLoading}
                className="text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] text-lg font-bold p-1 cursor-pointer disabled:opacity-40"
              >
                &times;
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              <div className="bg-amber-500/10 border border-amber-500/20 text-amber-400 text-[11px] rounded-lg p-3.5 flex gap-2">
                <svg className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.73 3z" />
                </svg>
                <span className="leading-relaxed">
                  <strong>Warning:</strong> Modifying the raw HL7 payload structure might bypass standard validation filters. Validate the patient identifier, order identifier, and modality syntax details carefully before dispatching.
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-xs font-semibold text-[var(--foreground)] opacity-70 block">Modify Raw HL7 message block</span>
                <textarea
                  value={retryPayload}
                  onChange={(e) => setRetryPayload(e.target.value)}
                  disabled={retryLoading}
                  rows={8}
                  className="w-full rf-bg-900 border border-[var(--glass-border)] rounded-lg p-3 text-[11px] text-[var(--foreground)] opacity-80 font-mono focus:outline-none focus:border-hospital-blue focus:ring-1 focus:ring-hospital-blue transition-colors leading-relaxed select-text"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-[var(--glass-border)] rf-bg-900 flex justify-end gap-3">
              <button
                onClick={() => {
                  setIsRetryOpen(false);
                  setSelectedError(null);
                }}
                disabled={retryLoading}
                className="rf-bg-800 hover:bg-slate-700 text-white font-semibold text-xs px-5 py-2.5 rounded-xl cursor-pointer disabled:opacity-40 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => handleRetryMessage(selectedError.id, retryPayload)}
                disabled={retryLoading || !retryPayload.trim()}
                className="bg-hospital-blue hover:bg-sky-500 disabled:bg-hospital-blue/40 text-white font-semibold text-xs px-5 py-2.5 rounded-xl cursor-pointer disabled:opacity-40 transition-colors flex items-center gap-1.5"
              >
                {retryLoading ? (
                  <>
                    <svg className="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    <span>Ingesting...</span>
                  </>
                ) : (
                  <span>Dispatch Re-Sync</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Initiate System Restore Modal */}
      {isRestoreModalOpen && selectedBackupForRestore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="rf-bg-950 border border-[var(--glass-border)] rounded-2xl max-w-md w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="px-6 py-4 border-b border-[var(--glass-border)] flex justify-between items-center rf-bg-900">
              <div>
                <h3 className="text-sm font-bold text-[var(--foreground)] uppercase tracking-wider text-rose-500">Initiate System Restore</h3>
                <span className="text-[10px] text-[var(--foreground)] opacity-60 font-mono block mt-0.5">Target File: {selectedBackupForRestore.filename}</span>
              </div>
              <button 
                onClick={() => {
                  setIsRestoreModalOpen(false);
                  setSelectedBackupForRestore(null);
                  setRestoreConfirmationText('');
                }}
                disabled={restoreLoading}
                className="text-[var(--foreground)] opacity-70 hover:text-[var(--foreground)] text-lg font-bold p-1 cursor-pointer disabled:opacity-40"
              >
                &times;
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-4 overflow-y-auto flex-1 text-[var(--foreground)] opacity-80">
              <div className="bg-rose-500/10 border border-rose-500/20 text-rose-450 text-[11px] rounded-lg p-3.5 flex gap-2">
                <svg className="h-4 w-4 shrink-0 text-rose-450 mt-0.5 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.73 3z" />
                </svg>
                <div className="leading-relaxed space-y-1">
                  <strong className="text-rose-400">CRITICAL DESTRUCTIVE RESTORATION WARNING:</strong>
                  <p>Restoring will overwrite your database state and dynamic workflow tables. Compliance constraints mandate observing:</p>
                  <ul className="list-disc pl-4 space-y-0.5">
                    <li>RTO (Recovery Time Objective) limit: &lt; 4 Hours.</li>
                    <li>RPO (Recovery Point Objective) limit: &lt; 24 Hours.</li>
                  </ul>
                </div>
              </div>

              {/* Restore Mode selection */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-[var(--foreground)] opacity-70 block">Restore Mode Options</label>
                <div className="grid grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => setRestoreMode('full')}
                    className={`p-3 rounded-lg border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                      restoreMode === 'full' 
                        ? 'border-hospital-blue bg-hospital-blue/15 text-white' 
                        : 'border-[var(--glass-border)] rf-bg-900 text-[var(--foreground)] opacity-70 hover:border-[var(--glass-border)]'
                    }`}
                  >
                    <span className="text-[11px] font-bold block">Full Restore</span>
                    <span className="text-[9px] text-[var(--foreground)] opacity-60 mt-1">Clears all dynamic tables and snapshots entire system state.</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRestoreMode('partial')}
                    className={`p-3 rounded-lg border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                      restoreMode === 'partial' 
                        ? 'border-hospital-blue bg-hospital-blue/15 text-white' 
                        : 'border-[var(--glass-border)] rf-bg-900 text-[var(--foreground)] opacity-70 hover:border-[var(--glass-border)]'
                    }`}
                  >
                    <span className="text-[11px] font-bold block">Partial Restore</span>
                    <span className="text-[9px] text-[var(--foreground)] opacity-60 mt-1">Only updates configurations, qualifications, and role tables.</span>
                  </button>
                </div>
              </div>

              {/* Confirmation Input */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--foreground)] opacity-70 block">
                  To confirm, type <strong className="text-[var(--foreground)] select-none">&quot;RESTORE SYSTEM&quot;</strong> below
                </label>
                <input
                  type="text"
                  value={restoreConfirmationText}
                  onChange={(e) => setRestoreConfirmationText(e.target.value)}
                  disabled={restoreLoading}
                  placeholder="RESTORE SYSTEM"
                  className="w-full rf-bg-900 border border-[var(--glass-border)] rounded-lg px-3 py-2 text-xs text-[var(--foreground)] uppercase focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500 transition-colors font-mono"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-[var(--glass-border)] rf-bg-900 flex justify-end gap-3">
              <button
                onClick={() => {
                  setIsRestoreModalOpen(false);
                  setSelectedBackupForRestore(null);
                  setRestoreConfirmationText('');
                }}
                disabled={restoreLoading}
                className="rf-bg-800 hover:bg-slate-700 text-white font-semibold text-xs px-5 py-2.5 rounded-xl cursor-pointer disabled:opacity-40 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleRestoreSystemState}
                disabled={restoreLoading || restoreConfirmationText !== 'RESTORE SYSTEM'}
                className="bg-rose-600 hover:bg-rose-500 disabled:bg-rose-900/40 text-white font-semibold text-xs px-5 py-2.5 rounded-xl cursor-pointer disabled:opacity-40 transition-colors flex items-center gap-1.5"
              >
                {restoreLoading ? (
                  <>
                    <svg className="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    <span>Restoring System...</span>
                  </>
                ) : (
                  <span>Initiate Restore</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
