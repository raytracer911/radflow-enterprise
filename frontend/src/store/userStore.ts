import { create } from 'zustand';
import { useAuthStore } from './authStore';
import { UserProfile } from '../domain/models/user';
import { userRepository } from '../data/repositories/userRepository';

interface UserState {
  currentUserProfile: UserProfile | null;
  profiles: UserProfile[];
  isLoading: boolean;
  error: string | null;
  fetchCurrentUserProfile: () => Promise<void>;
  updateProfile: (updates: Partial<UserProfile>) => Promise<void>;
  fetchProfiles: () => Promise<void>;
  updateUserRoles: (userId: string, roles: string[]) => Promise<void>;
  toggleUserStatus: (userId: string, active: boolean) => Promise<void>;
}

export const useUserStore = create<UserState>((set, get) => ({
  currentUserProfile: null,
  profiles: [],
  isLoading: false,
  error: null,

  fetchCurrentUserProfile: async () => {
    set({ isLoading: true, error: null });
    try {
      const auth = useAuthStore.getState();
      const token = auth.accessToken;
      const user = auth.user;

      if (!user) throw new Error('Not authenticated');

      const profile = await userRepository.fetchCurrentUserProfile(token, user.id, user.username, user.roles);
      set({ currentUserProfile: profile, isLoading: false });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Error fetching user profile';
      console.error('[UserStore] fetchCurrentUserProfile error:', err);
      
      const auth = useAuthStore.getState();
      const authUser = auth.user;
      if (authUser) {
        const mockProfile: UserProfile = {
          id: authUser.id,
          username: authUser.username,
          firstName: 'User',
          lastName: authUser.username,
          email: `${authUser.username}@radflow.org`,
          mobile: '+1-555-9999',
          active: true,
          roles: authUser.roles,
          departmentId: 'dept-radiology',
          qualifications: ['MRI', 'CT', 'C-ARM'],
        };
        set({ currentUserProfile: mockProfile, isLoading: false, error: errMsg });
      } else {
        set({ error: errMsg, isLoading: false });
      }
    }
  },

  updateProfile: async (updates) => {
    set({ isLoading: true, error: null });
    try {
      const token = useAuthStore.getState().accessToken;
      const user = useAuthStore.getState().user;
      if (!user) throw new Error('Not authenticated');

      const updated = await userRepository.updateProfile(token, user.id, updates);
      set((state) => ({
        currentUserProfile: state.currentUserProfile
          ? { ...state.currentUserProfile, ...updated }
          : null,
        isLoading: false,
      }));
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Error updating profile';
      console.error('[UserStore] updateProfile error:', err);
      set((state) => ({
        currentUserProfile: state.currentUserProfile
          ? { ...state.currentUserProfile, ...updates }
          : null,
        isLoading: false,
        error: errMsg,
      }));
    }
  },

  fetchProfiles: async () => {
    set({ isLoading: true, error: null });
    try {
      const token = useAuthStore.getState().accessToken;
      const profiles = await userRepository.fetchProfiles(token);
      set({ profiles, isLoading: false });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Error fetching profiles';
      set({ profiles: [], isLoading: false, error: errMsg });
    }
  },

  updateUserRoles: async (userId, roles) => {
    set({ isLoading: true, error: null });
    try {
      const token = useAuthStore.getState().accessToken;
      await userRepository.updateUserRoles(token, userId, roles);
      await get().fetchProfiles();
    } catch (err) {
      console.error('[UserStore] updateUserRoles error:', err);
      set((state) => ({
        profiles: state.profiles.map((p) =>
          p.id === userId ? { ...p, roles } : p
        ),
        isLoading: false,
      }));
    }
  },

  toggleUserStatus: async (userId, active) => {
    set({ isLoading: true, error: null });
    try {
      const token = useAuthStore.getState().accessToken;
      await userRepository.toggleUserStatus(token, userId, active);
      await get().fetchProfiles();
    } catch (err) {
      console.error('[UserStore] toggleUserStatus error:', err);
      set((state) => ({
        profiles: state.profiles.map((p) =>
          p.id === userId ? { ...p, active } : p
        ),
        isLoading: false,
      }));
    }
  },
}));
