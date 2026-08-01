export interface Shift {
  id: string;
  userId: string;
  userName: string;
  startTime: string;
  endTime: string;
  roleRequired: string;
  status: 'SCHEDULED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
  clockInTime?: string | null;
  clockOutTime?: string | null;
  notes?: string | null;
}
