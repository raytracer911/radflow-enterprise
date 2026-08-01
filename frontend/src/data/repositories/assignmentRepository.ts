import { Assignment } from '../../domain/models/assignment';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export const assignmentRepository = {
  fetchAssignments: async (accessToken: string | null): Promise<Assignment[]> => {
    try {
      const response = await fetch(`${API_URL}/assignments`, {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error('Failed to fetch assignments');
      }

      const data = await response.json();
      return data.data || data;
    } catch (err) {
      console.warn('[AssignmentRepository] fetchAssignments error, using mock:', err);
      return [
        {
          id: 'asg-101',
          status: 'PENDING',
          score: 84.5,
          manualOverride: false,
          assignedStaffId: 'usr-rad-1',
          assignedStaffName: 'Mark Johnson',
          clinicalRequestId: 'req-trauma-101',
          clinicalRequestTitle: 'Multiple Trauma Scans (CT & X-Ray)',
          modalityName: 'CT Scanner',
          priority: 'CRITICAL',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'asg-102',
          status: 'ACCEPTED',
          score: 91.0,
          manualOverride: true,
          overrideReason: 'Primary technologist called away on priority C-Arm backup in Theatre.',
          assignedStaffId: 'usr-rad-1',
          assignedStaffName: 'Mark Johnson',
          clinicalRequestId: 'req-or-202',
          clinicalRequestTitle: 'OR Spine Instrumentation Guidance',
          modalityName: 'C-ARM',
          priority: 'HIGH',
          createdAt: new Date(Date.now() - 30 * 60000).toISOString(),
          updatedAt: new Date(Date.now() - 25 * 60000).toISOString(),
        },
        {
          id: 'asg-103',
          status: 'COMPLETED',
          score: 76.2,
          manualOverride: false,
          assignedStaffId: 'usr-rad-2',
          assignedStaffName: 'Sarah Jenkins',
          clinicalRequestId: 'req-mri-303',
          clinicalRequestTitle: 'Brain Stroke Modality Screening',
          modalityName: 'MRI Scanner',
          priority: 'MEDIUM',
          createdAt: new Date(Date.now() - 120 * 60000).toISOString(),
          updatedAt: new Date(Date.now() - 60 * 60000).toISOString(),
        },
      ];
    }
  },

  updateAssignmentStatus: async (
    accessToken: string | null,
    id: string,
    status: Assignment['status'],
    reason?: string
  ): Promise<void> => {
    let endpoint = `${API_URL}/assignments/${id}/status`;
    let body: any = undefined;

    const upperStatus = status.toUpperCase();
    if (upperStatus === 'ACCEPTED' || upperStatus === 'ACCEPT') {
      endpoint = `${API_URL}/assignments/${id}/accept`;
    } else if (upperStatus === 'REJECTED' || upperStatus === 'REJECT') {
      endpoint = `${API_URL}/assignments/${id}/reject`;
      body = { reason: reason || 'Declined' };
    } else if (upperStatus === 'IN_PROGRESS' || upperStatus === 'START' || upperStatus === 'IN PROGRESS') {
      endpoint = `${API_URL}/assignments/${id}/start`;
    } else if (upperStatus === 'COMPLETED' || upperStatus === 'COMPLETE') {
      endpoint = `${API_URL}/assignments/${id}/complete`;
    }

    const response = await fetch(endpoint, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      throw new Error(`Failed to update status to ${status}`);
    }
  },

  triggerManualOverride: async (
    accessToken: string | null,
    id: string,
    staffId: string,
    reason: string
  ): Promise<void> => {
    const response = await fetch(`${API_URL}/assignments/${id}/override`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ assignedStaffId: staffId, reason }),
    });

    if (!response.ok) {
      throw new Error('Failed to perform manual override');
    }
  }
};
