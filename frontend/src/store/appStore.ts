import { create } from 'zustand';
import { staffRepository, StaffMember } from '../data/repositories/staffRepository';
import { shiftRepository } from '../data/repositories/shiftRepository';
import { assignmentRepository } from '../data/repositories/assignmentRepository';

interface AppState {
  staffList: StaffMember[];
  shifts: any[];
  assignments: any[];
  isLoading: boolean;
  error: string | null;

  // Actions
  fetchStaff: () => Promise<void>;
  fetchShifts: () => Promise<void>;
  fetchAssignments: () => Promise<void>;
  fetchAll: () => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
  staffList: [],
  shifts: [],
  assignments: [],
  isLoading: false,
  error: null,

  fetchStaff: async () => {
    set({ isLoading: true, error: null });
    try {
      const staffList = await staffRepository.fetchStaff();
      set({ staffList, isLoading: false });
    } catch (error) {
      set({ isLoading: false });
    }
  },

  fetchShifts: async () => {
    set({ isLoading: true, error: null });
    try {
      const shifts = await shiftRepository.fetchShifts(null, 'staff-1', 'Staff');
      set({ shifts, isLoading: false });
    } catch (error) {
      set({ shifts: [], isLoading: false });
    }
  },

  fetchAssignments: async () => {
    set({ isLoading: true, error: null });
    try {
      const assignments = await assignmentRepository.fetchAssignments(null);
      set({ assignments, isLoading: false });
    } catch (error) {
      set({ assignments: [], isLoading: false });
    }
  },

  fetchAll: async () => {
    await Promise.all([
      get().fetchStaff(),
      get().fetchShifts(),
      get().fetchAssignments(),
    ]);
  }
}));
