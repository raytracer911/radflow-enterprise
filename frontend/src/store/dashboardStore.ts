import { create } from 'zustand';
import { useAuthStore } from './authStore';
import { MetricWidget } from '../domain/models/dashboard';
import { dashboardRepository } from '../data/repositories/dashboardRepository';

interface DashboardState {
  widgets: MetricWidget[];
  isLoading: boolean;
  error: string | null;
  fetchMetrics: () => Promise<void>;
  updateWidget: (id: string, value: string | number) => void;
}

export const useDashboardStore = create<DashboardState>((set) => ({
  widgets: [],
  isLoading: false,
  error: null,

  fetchMetrics: async () => {
    set({ isLoading: true, error: null });
    try {
      const token = useAuthStore.getState().accessToken;
      const widgets = await dashboardRepository.fetchMetrics(token);
      set({ widgets, isLoading: false });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Error fetching dashboard metrics';
      set({ isLoading: false, error: errMsg });
    }
  },

  updateWidget: (id, value) => {
    set((state) => ({
      widgets: state.widgets.map((w) => (w.id === id ? { ...w, value } : w)),
    }));
  },
}));
