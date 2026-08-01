import { create } from 'zustand';
import { useAuthStore } from './authStore';
import { Shift } from '../domain/models/shift';
import { shiftRepository } from '../data/repositories/shiftRepository';

interface ShiftState {
  shifts: Shift[];
  activeShift: Shift | null;
  isLoading: boolean;
  error: string | null;
  fetchShifts: () => Promise<void>;
  clockIn: (shiftId: string) => Promise<void>;
  clockOut: (shiftId: string) => Promise<void>;
  claimOpenShift: (shiftId: string) => Promise<void>;
}

export const useShiftStore = create<ShiftState>((set, get) => ({
  shifts: [],
  activeShift: null,
  isLoading: false,
  error: null,

  fetchShifts: async () => {
    set({ isLoading: true, error: null });
    try {
      const auth = useAuthStore.getState();
      const token = auth.accessToken;
      const user = auth.user;
      
      const userId = user?.id || 'usr-rad-1';
      const userName = user?.username || 'Radiographer';

      const shifts = await shiftRepository.fetchShifts(token, userId, userName);
      const active = shifts.find((s) => s.status === 'ACTIVE') || null;

      set({ shifts, activeShift: active, isLoading: false });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Error fetching shifts';
      set({ isLoading: false, error: errMsg });
    }
  },

  clockIn: async (shiftId) => {
    set({ isLoading: true, error: null });
    try {
      const token = useAuthStore.getState().accessToken;
      await shiftRepository.clockIn(token, shiftId);
      await get().fetchShifts();
    } catch (err) {
      console.error('[ShiftStore] clockIn error:', err);
      // Local fallback in case of backend failure
      set((state) => {
        const timeNow = new Date().toISOString();
        const updatedShifts = state.shifts.map((s) =>
          s.id === shiftId ? { ...s, status: 'ACTIVE' as const, clockInTime: timeNow } : s
        );
        const active = updatedShifts.find((s) => s.id === shiftId) || null;
        return {
          shifts: updatedShifts,
          activeShift: active,
          isLoading: false,
        };
      });
    }
  },

  clockOut: async (shiftId) => {
    set({ isLoading: true, error: null });
    try {
      const token = useAuthStore.getState().accessToken;
      await shiftRepository.clockOut(token, shiftId);
      await get().fetchShifts();
    } catch (err) {
      console.error('[ShiftStore] clockOut error:', err);
      // Local fallback in case of backend failure
      set((state) => {
        const timeNow = new Date().toISOString();
        const updatedShifts = state.shifts.map((s) =>
          s.id === shiftId ? { ...s, status: 'COMPLETED' as const, clockOutTime: timeNow } : s
        );
        return {
          shifts: updatedShifts,
          activeShift: null,
          isLoading: false,
        };
      });
    }
  },

  claimOpenShift: async (shiftId) => {
    set({ isLoading: true, error: null });
    try {
      const token = useAuthStore.getState().accessToken;
      await shiftRepository.claimOpenShift(token, shiftId);
      await get().fetchShifts();
    } catch (err) {
      console.error('[ShiftStore] claimOpenShift error:', err);
      // Local fallback in case of backend failure
      const user = useAuthStore.getState().user;
      set((state) => ({
        shifts: state.shifts.map((s) =>
          s.id === shiftId ? { ...s, userId: user?.id || 'unknown', userName: user?.username || 'user' } : s
        ),
        isLoading: false,
      }));
    }
  },
}));
