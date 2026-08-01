import { SystemConfig } from '../../domain/models/config';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export const configRepository = {
  fetchConfig: async (accessToken: string | null): Promise<SystemConfig> => {
    try {
      const response = await fetch(`${API_URL}/config`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error('Failed to fetch system configurations');
      }

      const data = await response.json();
      return data.data || data;
    } catch (err) {
      console.warn('[ConfigRepository] fetchConfig error, using mock fallback:', err);
      return {
        enableHl7Broker: true,
        enablePacsSync: true,
        standaloneMode: false,
        concurrentSessionLimit: 'SINGLE',
        tokenExpiryMinutes: 15,
        retentionPeriodDays: 90,
      };
    }
  },

  updateConfig: async (accessToken: string | null, updates: Partial<SystemConfig>): Promise<SystemConfig> => {
    const response = await fetch(`${API_URL}/config`, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(updates),
    });

    if (!response.ok) {
      throw new Error('Failed to update config');
    }

    const data = await response.json();
    return data.data || data;
  }
};
