import { create } from 'zustand';
import { useAuthStore } from './authStore';
import { SystemConfig } from '../domain/models/config';
import { configRepository } from '../data/repositories/configRepository';

interface ConfigurationState {
  config: SystemConfig | null;
  isLoading: boolean;
  error: string | null;
  fetchConfig: () => Promise<void>;
  updateConfig: (updates: Partial<SystemConfig>) => Promise<void>;
  toggleIntegrationSwitch: (key: keyof SystemConfig) => Promise<void>;
}

export const useConfigurationStore = create<ConfigurationState>((set, get) => ({
  config: null,
  isLoading: false,
  error: null,

  fetchConfig: async () => {
    set({ isLoading: true, error: null });
    try {
      const token = useAuthStore.getState().accessToken;
      const config = await configRepository.fetchConfig(token);
      set({ config, isLoading: false });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Error fetching configurations';
      set({ isLoading: false, error: errMsg });
    }
  },

  updateConfig: async (updates) => {
    set({ isLoading: true, error: null });
    try {
      const token = useAuthStore.getState().accessToken;
      const config = await configRepository.updateConfig(token, updates);
      set({ config, isLoading: false });
    } catch (err) {
      console.error('[ConfigurationStore] updateConfig error:', err);
      set((state) => ({
        config: state.config ? { ...state.config, ...updates } : null,
        isLoading: false,
      }));
    }
  },

  toggleIntegrationSwitch: async (key) => {
    const { config } = get();
    if (!config) return;

    const newValue = !config[key];
    await get().updateConfig({ [key]: newValue });
  },
}));
