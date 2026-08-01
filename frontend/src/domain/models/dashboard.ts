export interface MetricWidget {
  id: string;
  title: string;
  value: string | number;
  change: number; // Percentage change (e.g. +15 or -3)
  type: 'clinical' | 'operational' | 'system';
  trend: 'up' | 'down' | 'neutral';
  color: string;
}
