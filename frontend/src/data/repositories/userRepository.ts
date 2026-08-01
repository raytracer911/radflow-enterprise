import { UserProfile } from '../../domain/models/user';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export const userRepository = {
  fetchCurrentUserProfile: async (
    accessToken: string | null,
    userId: string,
    username: string,
    roles: string[]
  ): Promise<UserProfile> => {
    try {
      const response = await fetch(`${API_URL}/users/${userId}`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error('Failed to fetch user profile');
      }

      const data = await response.json();
      return data.data || data;
    } catch (err) {
      console.warn('[UserRepository] fetchCurrentUserProfile error, using mock:', err);
      return {
        id: userId,
        username,
        firstName: 'John',
        lastName: 'Doe',
        email: `${username}@radflow.org`,
        mobile: '+1-555-0199',
        active: true,
        roles,
        departmentId: 'dept-radiology',
        qualifications: ['MRI', 'CT', 'C-ARM'],
      };
    }
  },

  updateProfile: async (accessToken: string | null, userId: string, updates: Partial<UserProfile>): Promise<UserProfile> => {
    const response = await fetch(`${API_URL}/users/${userId}`, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(updates),
    });

    if (!response.ok) {
      throw new Error('Failed to update profile');
    }

    const data = await response.json();
    return data.data || data;
  },

  fetchProfiles: async (accessToken: string | null): Promise<UserProfile[]> => {
    try {
      const response = await fetch(`${API_URL}/users`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error('Failed to fetch user list');
      }

      const data = await response.json();
      return data.data || data;
    } catch (err) {
      console.warn('[UserRepository] fetchProfiles error, using mock:', err);
      return [
        {
          id: 'usr-admin-1',
          username: 'admin',
          firstName: 'System',
          lastName: 'Administrator',
          email: 'admin@radflow.org',
          mobile: '+1-555-0000',
          active: true,
          roles: ['Administrator'],
        },
        {
          id: 'usr-super-1',
          username: 'supervisor',
          firstName: 'Jane',
          lastName: 'Smith',
          email: 'jsmith@radflow.org',
          mobile: '+1-555-1111',
          active: true,
          roles: ['Supervisor'],
        },
        {
          id: 'usr-rad-1',
          username: 'radiographer',
          firstName: 'Mark',
          lastName: 'Johnson',
          email: 'mjohnson@radflow.org',
          mobile: '+1-555-2222',
          active: true,
          roles: ['Staff'],
          qualifications: ['X-RAY', 'C-ARM'],
        },
      ];
    }
  },

  updateUserRoles: async (accessToken: string | null, userId: string, roles: string[]): Promise<void> => {
    const response = await fetch(`${API_URL}/users/${userId}/roles`, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ roles }),
    });

    if (!response.ok) {
      throw new Error('Failed to update roles');
    }
  },

  toggleUserStatus: async (accessToken: string | null, userId: string, active: boolean): Promise<void> => {
    const response = await fetch(`${API_URL}/users/${userId}/${active ? 'reactivate' : 'deactivate'}`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to ${active ? 'reactivate' : 'deactivate'} user`);
    }
  }
};
