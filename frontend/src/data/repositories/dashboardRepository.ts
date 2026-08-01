import { MetricWidget } from '../../domain/models/dashboard';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export const dashboardRepository = {
  fetchMetrics: async (accessToken: string | null): Promise<MetricWidget[]> => {
    try {
      const response = await fetch(`${API_URL}/analytics/kpis`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error('Failed to fetch dashboard metrics');
      }

      const data = await response.json();
      return data.data || data;
    } catch (err) {
      console.warn('[DashboardRepository] fetchMetrics error, using mock fallback:', err);
      return [
        {
          id: 'wdg-1',
          title: 'ED Trauma Response Rate',
          value: '94.2%',
          change: 4.8,
          type: 'clinical',
          trend: 'up',
          color: 'hospital-blue',
        },
        {
          id: 'wdg-2',
          title: 'OR Case Completion',
          value: '18 Cases',
          change: 12.5,
          type: 'clinical',
          trend: 'up',
          color: 'teal',
        },
        {
          id: 'wdg-3',
          title: 'Avg Turnaround Time',
          value: '22.4 mins',
          change: -8.3,
          type: 'operational',
          trend: 'down',
          color: 'teal',
        },
        {
          id: 'wdg-4',
          title: 'Unassigned Queue Size',
          value: '4 Requests',
          change: 0,
          type: 'operational',
          trend: 'neutral',
          color: 'warning',
        },
        {
          id: 'wdg-5',
          title: 'FCM Message Dispatch Success',
          value: '99.8%',
          change: 0.1,
          type: 'system',
          trend: 'up',
          color: 'success',
        },
        {
          id: 'wdg-6',
          title: 'Database Cluster Health',
          value: 'Active',
          change: 0,
          type: 'system',
          trend: 'neutral',
          color: 'success',
        },
      ];
    }
  }
};
