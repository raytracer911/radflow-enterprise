import { api } from '../../services/apiClient';

export interface StaffMember {
  id: string;
  firstName: string;
  lastName: string;
  role: string;
  isActive: boolean;
  qualifications: any[];
}

export const staffRepository = {
  fetchStaff: async (): Promise<StaffMember[]> => {
    try {
      const response = await api.staff.getAll();
      if (response.success && response.data) {
        return response.data;
      }
      return [];
    } catch (error) {
      console.warn('[StaffRepository] Failed to fetch staff:', error);
      return [];
    }
  }
};
