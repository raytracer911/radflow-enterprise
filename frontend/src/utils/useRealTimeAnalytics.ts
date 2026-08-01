import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuthStore } from '@/store/authStore';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export interface KpiValue {
  current: number;
  previous: number | null;
  delta: number | null;
  percentageDelta: number | null;
}

export interface KpiData {
  workforce: {
    totalStaff: KpiValue;
    activeStaff: KpiValue;
    onLeaveStaff: KpiValue;
    shiftCompliance: KpiValue;
    assignmentLoad: KpiValue;
  };
  assignment: {
    assignmentsCreated: KpiValue;
    assignmentsAccepted: KpiValue;
    assignmentsRejected: KpiValue;
    assignmentsCompleted: KpiValue;
    assignmentSuccessRate: KpiValue;
  };
  emergency: {
    emergencyTotalCount: KpiValue;
    emergencyAvgResponseTime: KpiValue;
    emergencyEscalationRate: KpiValue;
    emergencyAvgCompletionTime: KpiValue;
  };
  theatre: {
    theatreCasesScheduled: KpiValue;
    theatreDelayedProcedures: KpiValue;
    theatreCancelledProcedures: KpiValue;
    theatreUtilizationPercentage: KpiValue;
    carmUtilizationPercentage: KpiValue;
  };
  security: {
    notificationsDelivered: KpiValue;
    userLogins: KpiValue;
    failedLogins: KpiValue;
    permissionViolations: KpiValue;
  };
}

export interface KpiFilters {
  preset?: string;
  startDate?: string;
  endDate?: string;
  departmentId?: string;
  compare?: boolean;
}

export function useRealTimeAnalytics(filters: KpiFilters = {}) {
  const [data, setData] = useState<KpiData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { accessToken } = useAuthStore();
  const filtersRef = useRef(filters);

  // Keep filters in ref to prevent unnecessary effect triggers
  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  const fetchKpis = useCallback(async (isBackground = false) => {
    if (!accessToken) return;
    if (!isBackground) {
      setIsLoading(true);
    }
    setError(null);

    try {
      const activeFilters = filtersRef.current;
      const queryParams = new URLSearchParams();
      if (activeFilters.preset) queryParams.append('preset', activeFilters.preset);
      if (activeFilters.startDate) queryParams.append('startDate', activeFilters.startDate);
      if (activeFilters.endDate) queryParams.append('endDate', activeFilters.endDate);
      if (activeFilters.departmentId) queryParams.append('departmentId', activeFilters.departmentId);
      if (activeFilters.compare !== undefined) queryParams.append('compare', String(activeFilters.compare));

      const response = await fetch(`${API_URL}/analytics/kpis?${queryParams.toString()}`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        if (response.status === 403) {
          throw new Error('Access denied: Insufficient department or role privileges');
        }
        throw new Error('Failed to fetch KPI analytics metrics');
      }

      const json = await response.json();
      // Adjusting for global wrap interceptors if present
      const kpiData = json.data || json;
      setData(kpiData);
    } catch (err: unknown) {
      console.error('[useRealTimeAnalytics] Fetch failed:', err);
      setError(err instanceof Error ? err.message : 'Error loading analytics data');
    } finally {
      setIsLoading(false);
    }
  }, [accessToken]);

  // Fetch on mount or when filter values change
  useEffect(() => {
    fetchKpis();
  }, [fetchKpis, filters.preset, filters.startDate, filters.endDate, filters.departmentId, filters.compare]);

  // Set up WebSocket refresh matrix
  useEffect(() => {
    const handleWsEvent = (event: Event) => {
      console.log(`[useRealTimeAnalytics] WS Event [${event.type}] triggered background refresh`);
      // Run background refresh
      fetchKpis(true);
    };

    const eventsToListen = [
      'assignment_created',
      'assignment_updated',
      'emergency_created',
      'emergency_updated',
      'emergency_request_updated',
      'theatre_request_updated',
      'notification_sent',
      'notification_created',
      'escalation_triggered',
      'Assignment Created',
      'Assignment Updated',
      'Emergency Created',
      'Emergency Updated',
      'Notification Created',
      'Escalation Triggered'
    ];

    eventsToListen.forEach((eventName) => {
      window.addEventListener(eventName, handleWsEvent);
    });

    return () => {
      eventsToListen.forEach((eventName) => {
        window.removeEventListener(eventName, handleWsEvent);
      });
    };
  }, [fetchKpis]);

  return {
    data,
    isLoading,
    error,
    refetch: () => fetchKpis(false),
    refetchBackground: () => fetchKpis(true),
  };
}
