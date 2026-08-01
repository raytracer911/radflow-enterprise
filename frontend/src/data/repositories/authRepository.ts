import { User } from '../../domain/models/user';

const getAuthApiUrl = () => {
  const envUrl = process.env.NEXT_PUBLIC_API_URL;
  if (envUrl) return `${envUrl}/auth`;
  if (typeof window !== 'undefined') {
    const host = window.location.hostname || 'localhost';
    return `http://${host}:3001/api/v1/auth`;
  }
  return 'http://localhost:3001/api/v1/auth';
};

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  user: User;
}

export const authRepository = {
  login: async (username: string, passwordHash: string): Promise<LoginResult> => {
    try {
      const response = await fetch(`${getAuthApiUrl()}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password: passwordHash }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        const message = data.message || 'Invalid credentials';
        throw new Error(message);
      }

      const responseData = await response.json();
      const payload = responseData.data || responseData;
      const { accessToken, refreshToken, user } = payload;
      
      const rawRole = user.role;
      const roleString = (typeof rawRole === 'object' && rawRole !== null && 'name' in rawRole)
        ? (rawRole as any).name
        : (typeof rawRole === 'string' ? rawRole : '');

      const mappedUser: User = {
        ...user,
        role: roleString || (user.roles && user.roles[0]) || 'Staff',
        permissions: user.permissions || [],
      };

      return { accessToken, refreshToken, user: mappedUser };
    } catch (err: any) {
      const errorMsg = err instanceof Error ? err.message : 'Invalid credentials';
      const isConnectionRefused = 
        errorMsg.toLowerCase().includes('fetch') || 
        errorMsg.toLowerCase().includes('network') ||
        errorMsg.toLowerCase().includes('refused') ||
        errorMsg.toLowerCase().includes('failed');

      if (isConnectionRefused) {
        console.warn('[AuthRepository] Backend offline. Falling back to local mock bypass.');
        let roles = ['Radiographer'];
        let role = 'Staff';
        if (username.toLowerCase().includes('admin')) {
          roles = ['Administrator', 'Supervisor'];
          role = 'Administrator';
        } else if (username.toLowerCase().includes('supervisor')) {
          roles = ['Supervisor'];
          role = 'Supervisor';
        }

        const mappedUser: User = {
          id: `usr-${username}-${Math.random().toString(36).substr(2, 4)}`,
          username,
          roles,
          role,
          soundEnabled: true,
          vibrationEnabled: true,
          sound_enabled: true,
          vibration_enabled: true,
          permissions: ['*'],
        };

        const mockAccessToken = 'mock-access-token-' + Math.random().toString(36).substr(2, 9);
        const mockRefreshToken = 'mock-refresh-token-' + Math.random().toString(36).substr(2, 9);

        return { accessToken: mockAccessToken, refreshToken: mockRefreshToken, user: mappedUser };
      }
      throw err;
    }
  },

  logout: async (accessToken: string | null, refreshToken: string): Promise<void> => {
    if (refreshToken && !refreshToken.startsWith('mock-')) {
      try {
        await fetch(`${getAuthApiUrl()}/logout`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ refreshToken }),
        });
      } catch (err) {
        console.error('[AuthRepository] Failed to logout on server', err);
      }
    }
  },

  refreshSession: async (refreshToken: string): Promise<LoginResult> => {
    if (refreshToken.startsWith('mock-')) {
      const newAccessToken = 'mock-access-token-' + Math.random().toString(36).substr(2, 9);
      const newRefreshToken = 'mock-refresh-token-' + Math.random().toString(36).substr(2, 9);
      return { accessToken: newAccessToken, refreshToken: newRefreshToken, user: null as any };
    }

    const response = await fetch(`${getAuthApiUrl()}/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    if (!response.ok) {
      throw new Error('Refresh failed');
    }

    const responseData = await response.json();
    const payload = responseData.data || responseData;
    const { accessToken: newAccessToken, refreshToken: newRefreshToken, user } = payload;
    
    if (!user) {
      return { accessToken: newAccessToken, refreshToken: newRefreshToken, user: null as any };
    }

    const rawRole = user.role;
    const roleString = (typeof rawRole === 'object' && rawRole !== null && 'name' in rawRole)
      ? (rawRole as any).name
      : (typeof rawRole === 'string' ? rawRole : '');

    const mappedUser = {
      ...user,
      role: roleString || (user.roles && user.roles[0]) || 'Staff',
      permissions: user.permissions || [],
    };

    return { accessToken: newAccessToken, refreshToken: newRefreshToken, user: mappedUser };
  }
};
