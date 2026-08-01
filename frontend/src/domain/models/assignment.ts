export interface Assignment {
  id: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'IN_PROGRESS' | 'COMPLETED';
  score: number;
  manualOverride: boolean;
  overrideReason?: string | null;
  assignedStaffId: string;
  assignedStaffName: string;
  clinicalRequestId: string;
  clinicalRequestTitle: string;
  modalityName: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  createdAt: string;
  updatedAt: string;
}
