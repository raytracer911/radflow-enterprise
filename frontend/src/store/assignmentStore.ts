import { create } from 'zustand';
import { useAuthStore } from './authStore';
import { Assignment } from '../domain/models/assignment';
import { assignmentRepository } from '../data/repositories/assignmentRepository';

interface AssignmentState {
  assignments: Assignment[];
  isLoading: boolean;
  error: string | null;
  fetchAssignments: () => Promise<void>;
  updateAssignmentStatus: (id: string, status: Assignment['status'], reason?: string) => Promise<void>;
  triggerManualOverride: (id: string, staffId: string, reason: string) => Promise<void>;
}

export const useAssignmentStore = create<AssignmentState>((set, get) => ({
  assignments: [],
  isLoading: false,
  error: null,

  fetchAssignments: async () => {
    set({ isLoading: true, error: null });
    try {
      const token = useAuthStore.getState().accessToken;
      const assignments = await assignmentRepository.fetchAssignments(token);
      set({ assignments, isLoading: false });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Error fetching assignments';
      set({ isLoading: false, error: errMsg });
    }
  },

  updateAssignmentStatus: async (id, status, reason) => {
    set({ isLoading: true, error: null });
    try {
      const token = useAuthStore.getState().accessToken;
      await assignmentRepository.updateAssignmentStatus(token, id, status, reason);
      await get().fetchAssignments();
    } catch (err) {
      console.error('[AssignmentStore] updateAssignmentStatus error:', err);
      set((state) => ({
        assignments: state.assignments.map((a) =>
          a.id === id ? { ...a, status, updatedAt: new Date().toISOString() } : a
        ),
        isLoading: false,
      }));
    }
  },

  triggerManualOverride: async (id, staffId, reason) => {
    set({ isLoading: true, error: null });
    try {
      const token = useAuthStore.getState().accessToken;
      await assignmentRepository.triggerManualOverride(token, id, staffId, reason);
      await get().fetchAssignments();
    } catch (err) {
      console.error('[AssignmentStore] triggerManualOverride error:', err);
      set((state) => ({
        assignments: state.assignments.map((a) =>
          a.id === id
            ? {
                ...a,
                assignedStaffId: staffId,
                manualOverride: true,
                overrideReason: reason,
                updatedAt: new Date().toISOString(),
              }
            : a
        ),
        isLoading: false,
      }));
    }
  },
}));
