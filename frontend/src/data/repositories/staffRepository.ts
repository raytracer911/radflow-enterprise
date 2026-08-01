import { api } from '../../services/apiClient';

export interface StaffMember {
  id: string;
  firstName: string;
  lastName: string;
  role: string;
  isActive: boolean;
  qualifications: any[];
}

const MOCK_STAFF: StaffMember[] = [
  { id: 'staff-1', firstName: 'Sarah', lastName: 'Jenkins', role: 'Radiographer', isActive: true, qualifications: [] },
  { id: 'staff-2', firstName: 'Michael', lastName: 'Chen', role: 'Senior Radiographer', isActive: true, qualifications: [] },
  { id: 'staff-3', firstName: 'Elena', lastName: 'Rodriguez', role: 'Supervisor', isActive: true, qualifications: [] },
];

export const staffRepository = {
  fetchStaff: async (): Promise<StaffMember[]> => {
    try {
      const response = await api.staff.getAll();
      if (response.success && response.data) {
        return response.data;
      }
      throw new Error('Invalid response');
    } catch (error) {
      console.warn('[StaffRepository] Failed to fetch staff, using fallback mock data.', error);
      return MOCK_STAFF;
    }
  }
};
