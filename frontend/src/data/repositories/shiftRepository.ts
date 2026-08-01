import { Shift } from '../../domain/models/shift';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export const shiftRepository = {
  fetchShifts: async (accessToken: string | null, userId: string, userName: string): Promise<Shift[]> => {
    try {
      const response = await fetch(`${API_URL}/shifts`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error('Failed to fetch shifts');
      }

      const data = await response.json();
      return data.data || data;
    } catch (err) {
      console.warn('[ShiftRepository] fetchShifts error, falling back to mock:', err);
      return [
        {
          id: 'shf-201',
          userId,
          userName,
          startTime: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
          endTime: new Date(Date.now() + 6 * 3600 * 1000).toISOString(),
          roleRequired: 'Staff',
          status: 'ACTIVE',
          clockInTime: new Date(Date.now() - 2 * 3600 * 1000 + 120 * 1000).toISOString(),
        },
        {
          id: 'shf-202',
          userId,
          userName,
          startTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          endTime: new Date(Date.now() + 32 * 3600 * 1000).toISOString(),
          roleRequired: 'Staff',
          status: 'SCHEDULED',
        },
        {
          id: 'shf-203',
          userId: 'usr-rad-2',
          userName: 'Sarah Jenkins',
          startTime: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
          endTime: new Date(Date.now() + 56 * 3600 * 1000).toISOString(),
          roleRequired: 'Staff',
          status: 'SCHEDULED',
        },
      ];
    }
  },

  clockIn: async (accessToken: string | null, shiftId: string): Promise<void> => {
    const response = await fetch(`${API_URL}/shifts/${shiftId}/clock-in`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error('Failed to clock in');
    }
  },

  clockOut: async (accessToken: string | null, shiftId: string): Promise<void> => {
    const response = await fetch(`${API_URL}/shifts/${shiftId}/clock-out`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error('Failed to clock out');
    }
  },

  claimOpenShift: async (accessToken: string | null, shiftId: string): Promise<void> => {
    const response = await fetch(`${API_URL}/shifts/${shiftId}/claim`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error('Failed to claim open shift');
    }
  }
};
