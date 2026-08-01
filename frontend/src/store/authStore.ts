import { create } from 'zustand';
import { User } from '../domain/models/user';
import { authRepository } from '../data/repositories/authRepository';

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: User | null;
  isLoading: boolean;
  error: string | null;
  login: (username: string, passwordHash: string, rememberMe: boolean) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  initializeAuth: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  accessToken: null,
  refreshToken: null,
  user: null,
  isLoading: false,
  error: null,

  initializeAuth: () => {
    if (typeof window === 'undefined') return;
    const accessToken = localStorage.getItem('access_token') || sessionStorage.getItem('access_token');
    const refreshToken = localStorage.getItem('refresh_token') || sessionStorage.getItem('refresh_token');
    const userStr = localStorage.getItem('user_profile') || sessionStorage.getItem('user_profile');
    if (accessToken && refreshToken && userStr) {
      try {
        const user = JSON.parse(userStr);
        const rawRole = user.role;
        const roleString = (typeof rawRole === 'object' && rawRole !== null && 'name' in rawRole)
          ? (rawRole as any).name
          : (typeof rawRole === 'string' ? rawRole : '');

        const mappedUser = {
          ...user,
          role: roleString || (user.roles && user.roles[0]) || 'Staff',
          permissions: user.permissions || [],
        };
        set({ accessToken, refreshToken, user: mappedUser });
      } catch {
        // Clear corrupt storage
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        localStorage.removeItem('user_profile');
      }
    }
  },

  login: async (username, passwordHash, rememberMe) => {
    set({ isLoading: true, error: null });
    try {
      const { accessToken, refreshToken, user } = await authRepository.login(username, passwordHash);

      set({ accessToken, refreshToken, user, isLoading: false });

      if (typeof window !== 'undefined') {
        if (rememberMe) {
          localStorage.setItem('access_token', accessToken);
          localStorage.setItem('refresh_token', refreshToken);
          localStorage.setItem('user_profile', JSON.stringify(user));
          sessionStorage.removeItem('access_token');
          sessionStorage.removeItem('refresh_token');
          sessionStorage.removeItem('user_profile');
        } else {
          sessionStorage.setItem('access_token', accessToken);
          sessionStorage.setItem('refresh_token', refreshToken);
          sessionStorage.setItem('user_profile', JSON.stringify(user));
          localStorage.removeItem('access_token');
          localStorage.removeItem('refresh_token');
          localStorage.removeItem('user_profile');
        }
      }
    } catch (err: any) {
      const errorMsg = err instanceof Error ? err.message : 'Invalid credentials';
      set({ error: errorMsg, isLoading: false });
      throw err;
    }
  },

  logout: async () => {
    const { accessToken, refreshToken } = get();
    if (refreshToken) {
      await authRepository.logout(accessToken, refreshToken);
    }

    set({ accessToken: null, refreshToken: null, user: null, error: null });
    if (typeof window !== 'undefined') {
      localStorage.removeItem('access_token');
      localStorage.removeItem('refresh_token');
      localStorage.removeItem('user_profile');
      sessionStorage.removeItem('access_token');
      sessionStorage.removeItem('refresh_token');
      sessionStorage.removeItem('user_profile');
    }
  },

  refreshSession: async () => {
    const { refreshToken, user } = get();
    if (!refreshToken) return;

    try {
      const { accessToken: newAccessToken, refreshToken: newRefreshToken, user: newUser } = 
        await authRepository.refreshSession(refreshToken);
      
      const mappedUser = newUser || user; // Mock refresh might return null for user, so fallback to current user

      set({ accessToken: newAccessToken, refreshToken: newRefreshToken, user: mappedUser });

      if (typeof window !== 'undefined') {
        const isLocal = !!localStorage.getItem('access_token');
        const storage = isLocal ? localStorage : sessionStorage;
        storage.setItem('access_token', newAccessToken);
        storage.setItem('refresh_token', newRefreshToken);
        if (mappedUser) {
          storage.setItem('user_profile', JSON.stringify(mappedUser));
        }
      }
    } catch {
      // Refresh failed, logout user
      set({ accessToken: null, refreshToken: null, user: null });
      if (typeof window !== 'undefined') {
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        localStorage.removeItem('user_profile');
        sessionStorage.removeItem('access_token');
        sessionStorage.removeItem('refresh_token');
        sessionStorage.removeItem('user_profile');
      }
    }
  },
}));
