"use client";

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { customFetch } from '@/utils/offlineFetch';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import { getApiBaseUrl, getAuthToken } from '@/utils/apiUrl';
import { notify, confirmDialog } from '@/utils/dialog';
import { extractArrayData } from '@/utils/responseHelper';

interface StaffProfile {
  id: string;
  employeeNumber?: string;
  firstName: string;
  lastName: string;
  mobileNumber: string;
  email: string;
  isActive: boolean;
  status: string;
  availability: string;
  userId: string | null;
  user?: {
    username: string;
    email: string;
    userRoles: Array<{ role: { name: string } }>;
  } | null;
  staffQualifications?: any[];
}

interface LeaveRequest {
  id: string;
  staffId: string;
  startDate: string;
  endDate: string;
  status: string;
  reason: string | null;
  staff: {
    firstName: string;
    lastName: string;
  };
}

export default function StaffDirectoryPage() {
  const router = useRouter();
  const { user, initializeAuth, accessToken } = useAuthStore();

  const [staffList, setStaffList] = useState<StaffProfile[]>([]);
  const [leavesList, setLeavesList] = useState<LeaveRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [qualificationsList, setQualificationsList] = useState<any[]>([]);

  // New staff form state
  const [newStaff, setNewStaff] = useState({
    firstName: '',
    lastName: '',
    mobileNumber: '',
    email: '',
  });

  // Edit Profile / Password form state
  const [editingStaff, setEditingStaff] = useState<StaffProfile | null>(null);
  const [editForm, setEditForm] = useState({
    firstName: '',
    lastName: '',
    mobileNumber: '',
    email: '',
    username: '',
    password: '',
  });

  // Create Login Credentials form state
  const [createLoginStaff, setCreateLoginStaff] = useState<StaffProfile | null>(null);
  const [createLoginForm, setCreateLoginForm] = useState({
    username: '',
    password: '',
    roleName: 'Radiographer',
  });

  // New leave request form state
  const [leaveRequest, setLeaveRequest] = useState({
    staffId: '',
    startDate: '',
    endDate: '',
    reason: '',
  });

  // Authenticate user on load
  useEffect(() => {
    initializeAuth();
  }, [initializeAuth]);

  useEffect(() => {
    if (!user && !localStorage.getItem('access_token')) {
      router.push('/login');
    }

    if (user && !user.roles.some(r => ['Administrator', 'Supervisor', 'Department Administrator', 'Department Admin'].includes(r) || r.toLowerCase().includes('admin') || r.toLowerCase().includes('supervisor'))) {
      router.push('/');
    }
  }, [user, router]);

  const fetchData = React.useCallback(async () => {
    const token = accessToken || getAuthToken();
    if (!token) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const baseUrl = getApiBaseUrl();
      const headers = { Authorization: `Bearer ${token}` };

      // Fetch staff profiles
      const staffRes = await fetch(`${baseUrl}/staff`, { headers }).catch(() => null);
      if (staffRes && staffRes.ok) {
        const staffData = await staffRes.json();
        const list = extractArrayData<StaffProfile>(staffData);
        setStaffList(list);
      } else if (staffRes) {
        const errJson = await staffRes.json().catch(() => ({}));
        console.warn('[StaffDirectory] Staff directory warning:', errJson);
        if (staffRes.status === 401) {
          setErrorMsg('Session expired. Please log in again.');
        }
      }

      // Fetch leave requests
      const leavesRes = await fetch(`${baseUrl}/leave`, { headers }).catch(() => null);
      if (leavesRes && leavesRes.ok) {
        const leavesData = await leavesRes.json();
        const list = extractArrayData<LeaveRequest>(leavesData);
        setLeavesList(list);
      }

      // Fetch qualifications list
      const qualRes = await fetch(`${baseUrl}/qualifications`, { headers }).catch(() => null);
      if (qualRes && qualRes.ok) {
        const qualData = await qualRes.json();
        const list = extractArrayData(qualData);
        setQualificationsList(list);
      }
    } catch (err) {
      console.error('[StaffDirectory] Error fetching data:', err);
      const msg = err instanceof Error ? err.message : 'Error fetching staff directory';
      setErrorMsg(msg);
    } finally {
      setIsLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleUpdateAvailability = async (id: string, availability: string) => {
    try {
      const res = await customFetch(`${getApiBaseUrl()}/staff/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ availability }),
      });
      if (!res.ok) throw new Error('Failed to update availability');
      fetchData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error updating availability';
      notify(msg);
    }
  };

  const handleSoftDelete = async (id: string, status: 'Retired' | 'Suspended') => {
    if (!(await confirmDialog(`Are you sure you want to change this staff member's status to ${status}?`))) return;
    try {
      const res = await customFetch(`${getApiBaseUrl()}/staff/${id}?status=${status}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Failed to soft delete staff profile');
      fetchData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error soft deleting profile';
      notify(msg);
    }
  };

  const handleDeleteStaff = async (id: string, name: string) => {
    if (!(await confirmDialog(`Are you sure you want to permanently delete staff member "${name}"? This action cannot be undone.`))) return;
    try {
      const res = await customFetch(`${getApiBaseUrl()}/staff/${id}?permanent=true`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.message || 'Failed to delete staff profile');
      }
      fetchData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error deleting staff profile';
      notify(msg);
    }
  };

  const handleAssignQualification = async (staffId: string, qualificationId: string) => {
    try {
      const res = await customFetch(`${getApiBaseUrl()}/staff/${staffId}/qualifications`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ qualificationId }),
      });
      if (!res.ok) throw new Error('Failed to assign modality eligibility');
      notify('Modality eligibility successfully assigned.');
      fetchData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error assigning qualification';
      notify(msg);
    }
  };

  const handleRemoveQualification = async (staffId: string, qualificationId: string) => {
    if (!(await confirmDialog('Are you sure you want to revoke this staff member\'s modality eligibility?'))) return;
    try {
      const res = await customFetch(`${getApiBaseUrl()}/staff/${staffId}/qualifications/${qualificationId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Failed to revoke modality eligibility');
      notify('Modality eligibility successfully revoked.');
      fetchData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error revoking qualification';
      notify(msg);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaff.firstName || !newStaff.lastName || !newStaff.mobileNumber || !newStaff.email) {
      notify('Please fill in all staff profile fields including email');
      return;
    }
    try {
      const res = await customFetch(`${getApiBaseUrl()}/staff`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(newStaff),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.message || 'Failed to create staff profile');
      }
      setNewStaff({ firstName: '', lastName: '', mobileNumber: '', email: '' });
      fetchData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error adding staff';
      notify(msg);
    }
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveRequest.startDate || !leaveRequest.endDate) {
      notify('Please select both start date and end date', 'error');
      return;
    }
    try {
      const res = await customFetch(`${getApiBaseUrl()}/leave`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          staffId: leaveRequest.staffId || undefined,
          startDate: leaveRequest.startDate,
          endDate: leaveRequest.endDate,
          reason: leaveRequest.reason,
          leaveType: 'Annual Leave',
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || 'Failed to submit leave request');
      }
      notify('Leave request submitted successfully!', 'success');
      setLeaveRequest({ staffId: '', startDate: '', endDate: '', reason: '' });
      fetchData();
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : 'Error submitting leave';
      notify(msg, 'error');
    }
  };

  const handleProcessLeave = async (id: string, status: 'Approved' | 'Rejected') => {
    try {
      const endpoint = status === 'Approved' ? 'approve' : 'reject';
      const res = await customFetch(`${getApiBaseUrl()}/leave/${id}/${endpoint}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || `Failed to ${status.toLowerCase()} leave request`);
      }
      notify(`Leave request ${status.toLowerCase()} successfully!`, 'success');
      fetchData();
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : 'Error processing leave';
      notify(msg, 'error');
    }
  };

  const handleOpenEdit = (s: StaffProfile) => {
    setEditingStaff(s);
    setEditForm({
      firstName: s.firstName,
      lastName: s.lastName,
      mobileNumber: s.mobileNumber || '',
      email: s.email || '',
      username: s.user?.username || '',
      password: '',
    });
  };

  const handleUpdateStaffAndUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;
    if (!editForm.firstName || !editForm.lastName) {
      notify('First Name and Last Name are required.');
      return;
    }

    try {
      // 1. Update Staff profile details (name, mobile, email)
      const staffRes = await customFetch(`${getApiBaseUrl()}/staff/${editingStaff.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          firstName: editForm.firstName,
          lastName: editForm.lastName,
          mobileNumber: editForm.mobileNumber,
          email: editForm.email,
        }),
      });
      if (!staffRes.ok) throw new Error('Failed to update staff name details');

      // 2. Update User profile if linked and user credentials are changed
      if (editingStaff.userId) {
        const userUpdateData: any = {};
        if (editForm.username && editForm.username !== editingStaff.user?.username) {
          userUpdateData.username = editForm.username;
        }
        if (editForm.password) {
          userUpdateData.password = editForm.password;
        }

        if (Object.keys(userUpdateData).length > 0) {
          const userRes = await customFetch(`${getApiBaseUrl()}/users/${editingStaff.userId}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify(userUpdateData),
          });
          if (!userRes.ok) {
            const data = await userRes.json().catch(() => ({}));
            throw new Error(data.message || 'Failed to update user login credentials. Note: Password must be at least 12 characters and contain uppercase, lowercase, number, and special character.');
          }
        }
      }

      notify('Clinician records updated successfully');
      setEditingStaff(null);
      fetchData();
    } catch (err: any) {
      notify(err.message || 'Error updating staff records');
    }
  };

  const handleCreateLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createLoginStaff) return;
    if (!createLoginForm.username || !createLoginForm.password) {
      notify('Username and password are required.');
      return;
    }

    try {
      const response = await fetch(`${getApiBaseUrl()}/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: createLoginForm.username.trim(),
          email: createLoginStaff.email || `${createLoginForm.username.trim().toLowerCase()}@radflow.local`,
          password: createLoginForm.password,
          passwordHash: createLoginForm.password,
          roleName: createLoginForm.roleName || 'Radiographer',
          staffId: createLoginStaff.id,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || 'Registration failed');
      }

      notify(`User login credentials created for ${createLoginStaff.firstName} ${createLoginStaff.lastName}!`, 'success');
      setCreateLoginStaff(null);
      setCreateLoginForm({ username: '', password: '', roleName: 'Radiographer' });
      fetchData();
    } catch (err: any) {
      notify(err.message || 'Error creating user credentials', 'error');
    }
  };

  const staff = Array.isArray(staffList) ? staffList : [];
  const leaves = Array.isArray(leavesList) ? leavesList : [];

  return (
    <AuthenticatedLayout>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-black tracking-tight text-[var(--foreground)] uppercase">Staff Registry & Leaves</h1>
        <div className="clay-badge-neutral text-xs font-semibold uppercase tracking-wider px-3 py-1.5 rounded-full">
          Supervisor Mode
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left 2 Cols: Directory & Leave Management */}
        <div className="lg:col-span-2 space-y-8">
          
          {/* Error message */}
          {errorMsg && (
            <div className="p-4 clay-badge-danger rounded-xl text-xs font-semibold">
              {errorMsg}
            </div>
          )}

          {/* Workforce Directory */}
          <div className="clay-card p-6">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-[var(--foreground)] flex items-center gap-2">
                <svg className="h-5 w-5 text-hospital-blue" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
                Workforce Directory
              </h2>
              <span className="clay-badge-info text-xs font-semibold px-3 py-1 rounded-full">
                {staff.filter(s => s.isActive).length} Active Staff
              </span>
            </div>

            {isLoading ? (
              <div className="py-10 text-center text-[var(--foreground)] opacity-50">Loading directory...</div>
            ) : staff.length === 0 ? (
              <div className="py-10 text-center text-[var(--foreground)] opacity-50 border border-dashed border-[var(--glass-border)] rounded-xl">
                No staff registered yet.
              </div>
            ) : (
              <div className="space-y-4">
                {staff.map((staff) => (
                  <div
                    key={staff.id}
                    className={`p-4 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg)] flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all duration-200 ${
                      staff.isActive ? 'shadow-sm' : 'opacity-60'
                    }`}
                  >
                    <div>
                      <h3 className="font-bold text-[var(--foreground)] text-base">
                        {staff.firstName} {staff.lastName}
                      </h3>
                      <p className="text-xs text-[var(--foreground)] opacity-70 mt-0.5">Mobile: {staff.mobileNumber}</p>
                      
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                          staff.isActive ? 'clay-badge-success' : 'clay-badge-danger'
                        }`}>
                          {staff.status}
                        </span>
                        
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md clay-badge-info`}>
                          {staff.availability}
                        </span>

                        {staff.user && (
                          <span className="text-[10px] clay-badge-neutral px-2 py-0.5 rounded-md font-mono">
                            @{staff.user.username}
                          </span>
                        )}

                        {/* Modality credentials list */}
                        {staff.staffQualifications && staff.staffQualifications.map((sq: any) => (
                          <span
                            key={sq.id || sq.qualificationId}
                            className="inline-flex items-center gap-1 text-[10px] clay-badge-info px-2 py-0.5 rounded-md font-semibold"
                          >
                            {sq.qualification?.name || sq.qualification?.code || 'Modality'}
                            <button
                              onClick={() => handleRemoveQualification(staff.id, sq.qualificationId)}
                              className="hover:text-rose-500 font-extrabold focus:outline-none ml-1 cursor-pointer"
                              title="Revoke Modality"
                            >
                              &times;
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>

                    {staff.isActive && (
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Selector to add modalities */}
                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value) {
                              handleAssignQualification(staff.id, e.target.value);
                            }
                          }}
                          className="clay-input text-xs rounded-lg px-2.5 py-1.5 text-[var(--foreground)] cursor-pointer"
                        >
                          <option value="">+ Add Modality</option>
                          {qualificationsList
                            .filter(q => !staff.staffQualifications?.some((sq: any) => sq.qualificationId === q.id))
                            .map(q => (
                              <option key={q.id} value={q.id}>{q.name}</option>
                            ))
                          }
                        </select>

                        <select
                          value={staff.availability}
                          onChange={(e) => handleUpdateAvailability(staff.id, e.target.value)}
                          className="clay-input text-xs rounded-lg px-2.5 py-1.5 text-[var(--foreground)] cursor-pointer"
                        >
                          <option value="Available">Available</option>
                          <option value="Busy">Busy</option>
                          <option value="Break">Break</option>
                          <option value="Off Duty">Off Duty</option>
                        </select>

                        <button
                          onClick={() => handleSoftDelete(staff.id, 'Suspended')}
                          className="clay-btn clay-btn-outline text-xs px-2.5 py-1.5 text-amber-600 hover:text-amber-700"
                        >
                          Suspend
                        </button>
                        
                        <button
                          onClick={() => handleSoftDelete(staff.id, 'Retired')}
                          className="clay-btn clay-btn-outline text-xs px-2.5 py-1.5 text-rose-600 hover:text-rose-700"
                        >
                          Retire
                        </button>

                        <button
                          onClick={() => handleOpenEdit(staff)}
                          className="clay-btn clay-btn-outline text-xs px-3 py-1.5 text-hospital-blue font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                          Edit
                        </button>

                        <button
                          onClick={() => handleDeleteStaff(staff.id, `${staff.firstName} ${staff.lastName}`)}
                          className="clay-btn clay-btn-outline text-xs px-2.5 py-1.5 text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                          Delete
                        </button>

                        {!staff.userId && (
                          <button
                            onClick={() => {
                              const autoUsername = `${staff.firstName.toLowerCase().replace(/[^a-z0-9]/g, '')}.${staff.lastName.toLowerCase().replace(/[^a-z0-9]/g, '')}`.slice(0, 20);
                              setCreateLoginStaff(staff);
                              setCreateLoginForm({
                                username: autoUsername,
                                password: 'Password123!',
                                roleName: 'Radiographer',
                              });
                            }}
                            className="clay-btn clay-btn-primary text-xs px-2.5 py-1.5 cursor-pointer flex items-center gap-1"
                          >
                            <span><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" /></svg></span>
                            <span>Create User Login</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pending Leave Requests */}
          <div className="clay-card p-6">
            <h2 className="text-xl font-bold text-[var(--foreground)] flex items-center gap-2 mb-6">
              <svg className="h-5 w-5 text-hospital-blue" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              Leave Requests Ledger
            </h2>

            {isLoading ? (
              <div className="py-10 text-center text-[var(--foreground)] opacity-50">Loading requests...</div>
            ) : leaves.length === 0 ? (
              <div className="py-10 text-center text-[var(--foreground)] opacity-50 border border-dashed border-[var(--glass-border)] rounded-xl">
                No leave requests filed.
              </div>
            ) : (
              <div className="space-y-4">
                {leaves.map((leave) => (
                  <div
                    key={leave.id}
                    className="p-4 border border-[var(--glass-border)] bg-[var(--glass-bg)] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <h4 className="font-bold text-[var(--foreground)]">
                        {leave.staff.firstName} {leave.staff.lastName}
                      </h4>
                      <p className="text-xs text-[var(--foreground)] opacity-70 mt-1 font-mono">
                        Range: {new Date(leave.startDate).toLocaleDateString()} to {new Date(leave.endDate).toLocaleDateString()}
                      </p>
                      {leave.reason && (
                        <p className="text-xs text-[var(--foreground)] opacity-80 italic mt-1 bg-[var(--background)] p-2 rounded border border-[var(--glass-border)]">
                          &quot;{leave.reason}&quot;
                        </p>
                      )}
                      
                      <div className="mt-2.5">
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                          leave.status === 'Approved'
                            ? 'clay-badge-success'
                            : leave.status === 'Rejected'
                            ? 'clay-badge-danger'
                            : 'clay-badge-warning'
                        }`}>
                          {leave.status}
                        </span>
                      </div>
                    </div>

                    {['Submitted', 'Pending Review', 'Pending'].includes(leave.status) && (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleProcessLeave(leave.id, 'Approved')}
                          className="clay-btn clay-btn-success text-xs px-3.5 py-2 cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => handleProcessLeave(leave.id, 'Rejected')}
                          className="clay-btn clay-btn-danger text-xs px-3.5 py-2 cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Col: Forms */}
        <div className="space-y-8">
          
          {/* Add Staff Form */}
          <div className="clay-card p-6">
            <h3 className="text-lg font-bold text-[var(--foreground)] mb-4">Add Technologist Profile</h3>
            <form onSubmit={handleAddStaff} className="space-y-4">
              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">First Name</label>
                <input
                  type="text"
                  value={newStaff.firstName}
                  onChange={(e) => setNewStaff({ ...newStaff, firstName: e.target.value })}
                  placeholder="e.g. John"
                  className="w-full clay-input px-4 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">Last Name</label>
                <input
                  type="text"
                  value={newStaff.lastName}
                  onChange={(e) => setNewStaff({ ...newStaff, lastName: e.target.value })}
                  placeholder="e.g. Doe"
                  className="w-full clay-input px-4 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">Mobile Number</label>
                <input
                  type="text"
                  value={newStaff.mobileNumber}
                  onChange={(e) => setNewStaff({ ...newStaff, mobileNumber: e.target.value })}
                  placeholder="e.g. +966501234567"
                  className="w-full clay-input px-4 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">Email Address</label>
                <input
                  type="email"
                  value={newStaff.email}
                  onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })}
                  placeholder="e.g. ahmed.ali@radflow.com"
                  className="w-full clay-input px-4 py-2.5 text-sm"
                />
              </div>

              <button
                type="submit"
                className="w-full clay-btn clay-btn-primary py-2.5 text-sm"
              >
                Create Profile
              </button>
            </form>
          </div>

          {/* Submit Leave request */}
          <div className="clay-card p-6">
            <h3 className="text-lg font-bold text-[var(--foreground)] mb-4">Request Leave</h3>
            <form onSubmit={handleSubmitLeave} className="space-y-4">
              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">Select Staff</label>
                <select
                  value={leaveRequest.staffId}
                  onChange={(e) => setLeaveRequest({ ...leaveRequest, staffId: e.target.value })}
                  className="w-full clay-input px-4 py-2.5 text-sm cursor-pointer"
                >
                  <option value="">-- Choose Technologist --</option>
                  {staffList.filter(s => s.isActive).map(s => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">Start Date</label>
                <input
                  type="date"
                  value={leaveRequest.startDate}
                  onChange={(e) => setLeaveRequest({ ...leaveRequest, startDate: e.target.value })}
                  className="w-full clay-input px-4 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">End Date</label>
                <input
                  type="date"
                  value={leaveRequest.endDate}
                  onChange={(e) => setLeaveRequest({ ...leaveRequest, endDate: e.target.value })}
                  className="w-full clay-input px-4 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">Reason</label>
                <textarea
                  value={leaveRequest.reason}
                  onChange={(e) => setLeaveRequest({ ...leaveRequest, reason: e.target.value })}
                  placeholder="e.g. Annual Vacation"
                  rows={2}
                  className="w-full clay-input px-4 py-2.5 text-sm"
                />
              </div>

              <button
                type="submit"
                className="w-full clay-btn clay-btn-primary py-2.5 text-sm"
              >
                Submit Request
              </button>
            </form>
          </div>

        </div>

      </div>

      {/* Edit Clinician Profile & Password Modal */}
      {editingStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--background)]/80 backdrop-blur-sm p-4">
          <div className="clay-card p-6 w-full max-w-md shadow-2xl relative animate-fade-in">
            <h3 className="text-lg font-bold text-[var(--foreground)] mb-4">Rename & Reset Credentials</h3>
            <form onSubmit={handleUpdateStaffAndUser} className="space-y-4">
              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">First Name</label>
                <input
                  type="text"
                  value={editForm.firstName}
                  onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })}
                  className="w-full clay-input px-4 py-2.5 text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">Last Name</label>
                <input
                  type="text"
                  value={editForm.lastName}
                  onChange={(e) => setEditForm({ ...editForm, lastName: e.target.value })}
                  className="w-full clay-input px-4 py-2.5 text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">Mobile Number</label>
                <input
                  type="text"
                  value={editForm.mobileNumber}
                  onChange={(e) => setEditForm({ ...editForm, mobileNumber: e.target.value })}
                  placeholder="e.g. +966501234567"
                  className="w-full clay-input px-4 py-2.5 text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">Email Address</label>
                <input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  placeholder="e.g. clinician@radflow.com"
                  className="w-full clay-input px-4 py-2.5 text-sm"
                  required
                />
              </div>

              {editingStaff.userId ? (
                <>
                  <div>
                    <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">Linked Username</label>
                    <input
                      type="text"
                      value={editForm.username}
                      onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                      className="w-full clay-input px-4 py-2.5 text-sm"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">
                      New Password (leave blank to keep current)
                    </label>
                    <input
                      type="password"
                      value={editForm.password}
                      onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                      placeholder="••••••••••••"
                      className="w-full clay-input px-4 py-2.5 text-sm"
                    />
                  </div>
                </>
              ) : (
                <div className="clay-badge-neutral p-3 rounded-xl text-xs">
                  No linked user login account exists for this clinician profile. They can create one via registration.
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 clay-btn clay-btn-primary py-2.5 text-xs cursor-pointer"
                >
                  Save Changes
                </button>
                <button
                  type="button"
                  onClick={() => setEditingStaff(null)}
                  className="flex-1 clay-btn clay-btn-outline py-2.5 text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Create Clinician User Login Modal */}
      {createLoginStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--background)]/80 backdrop-blur-sm p-4">
          <div className="clay-card p-6 w-full max-w-md shadow-2xl relative animate-fade-in space-y-4">
            <div className="flex items-center gap-3 border-b border-[var(--glass-border)] pb-3">
              <div className="h-10 w-10 rounded-xl bg-hospital-blue/15 text-hospital-blue flex items-center justify-center text-xl font-bold">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" /></svg>
              </div>
              <div>
                <h3 className="text-base font-bold text-[var(--foreground)]">Create Login Credentials</h3>
                <p className="text-xs text-[var(--foreground)] opacity-70">
                  {createLoginStaff.firstName} {createLoginStaff.lastName} ({createLoginStaff.employeeNumber})
                </p>
              </div>
            </div>

            <form onSubmit={handleCreateLogin} className="space-y-4">
              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">Desired Username *</label>
                <input
                  type="text"
                  value={createLoginForm.username}
                  onChange={(e) => setCreateLoginForm({ ...createLoginForm, username: e.target.value })}
                  placeholder="e.g. jdoe"
                  className="w-full clay-input px-4 py-2.5 text-xs text-[var(--foreground)]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--foreground)] opacity-70 mb-1.5 uppercase font-semibold">System Access Role *</label>
                <select
                  value={createLoginForm.roleName}
                  onChange={(e) => setCreateLoginForm({ ...createLoginForm, roleName: e.target.value })}
                  className="w-full clay-input px-4 py-2.5 text-xs text-[var(--foreground)]"
                >
                  <option value="Radiographer">Radiographer / Technologist</option>
                  <option value="Receptionist">Receptionist / Front-Desk</option>
                  <option value="Supervisor">Supervisor</option>
                  <option value="Nurse">Nurse</option>
                  <option value="Staff">General Staff</option>
                  <option value="Administrator">Administrator</option>
                </select>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="block text-xs text-[var(--foreground)] opacity-70 uppercase font-semibold">Password *</label>
                  <button
                    type="button"
                    onClick={() => setCreateLoginForm({ ...createLoginForm, password: 'Password123!' })}
                    className="text-[10px] text-hospital-blue hover:underline cursor-pointer"
                  >
                    Use &quot;Password123!&quot;
                  </button>
                </div>
                <input
                  type="text"
                  value={createLoginForm.password}
                  onChange={(e) => setCreateLoginForm({ ...createLoginForm, password: e.target.value })}
                  placeholder="e.g. Password123!"
                  className="w-full clay-input px-4 py-2.5 text-xs text-[var(--foreground)] font-mono"
                  required
                />
                <p className="text-[10px] text-[var(--foreground)] opacity-60 mt-1">
                  Must be at least 6 characters. Default demo template: <span className="font-mono text-hospital-blue">Password123!</span>
                </p>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 clay-btn clay-btn-primary py-2.5 text-xs font-bold cursor-pointer"
                >
                  Create & Link Account
                </button>
                <button
                  type="button"
                  onClick={() => setCreateLoginStaff(null)}
                  className="flex-1 clay-btn clay-btn-outline py-2.5 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AuthenticatedLayout>
  );
}
