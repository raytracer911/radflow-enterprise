"use client";

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { customFetch } from '@/utils/offlineFetch';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import { getApiBaseUrl, getAuthToken } from '@/utils/apiUrl';

interface StaffProfile {
  id: string;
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
    username: '',
    password: '',
  });

  // Create Login Credentials form state
  const [createLoginStaff, setCreateLoginStaff] = useState<StaffProfile | null>(null);
  const [createLoginForm, setCreateLoginForm] = useState({
    username: '',
    password: '',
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

    if (user && !user.roles.some(r => ['Administrator', 'Supervisor'].includes(r))) {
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
        const list = Array.isArray(staffData.data) ? staffData.data : Array.isArray(staffData) ? staffData : [];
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
        setLeavesList(Array.isArray(leavesData.data) ? leavesData.data : Array.isArray(leavesData) ? leavesData : []);
      }

      // Fetch qualifications list
      const qualRes = await fetch(`${baseUrl}/qualifications`, { headers }).catch(() => null);
      if (qualRes && qualRes.ok) {
        const qualData = await qualRes.json();
        setQualificationsList(Array.isArray(qualData) ? qualData : Array.isArray(qualData.data) ? qualData.data : []);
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
      alert(msg);
    }
  };

  const handleSoftDelete = async (id: string, status: 'Retired' | 'Suspended') => {
    if (!confirm(`Are you sure you want to change this staff member's status to ${status}?`)) return;
    try {
      const res = await customFetch(`${getApiBaseUrl()}/staff/${id}?status=${status}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Failed to soft delete staff profile');
      fetchData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error soft deleting profile';
      alert(msg);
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
      alert('Modality eligibility successfully assigned.');
      fetchData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error assigning qualification';
      alert(msg);
    }
  };

  const handleRemoveQualification = async (staffId: string, qualificationId: string) => {
    if (!confirm('Are you sure you want to revoke this staff member\'s modality eligibility?')) return;
    try {
      const res = await customFetch(`${getApiBaseUrl()}/staff/${staffId}/qualifications/${qualificationId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Failed to revoke modality eligibility');
      alert('Modality eligibility successfully revoked.');
      fetchData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error revoking qualification';
      alert(msg);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaff.firstName || !newStaff.lastName || !newStaff.mobileNumber || !newStaff.email) {
      alert('Please fill in all staff profile fields including email');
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
      alert(msg);
    }
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveRequest.staffId || !leaveRequest.startDate || !leaveRequest.endDate) {
      alert('Please fill in all leave request fields');
      return;
    }
    try {
      const res = await customFetch(`${getApiBaseUrl()}/leave`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(leaveRequest),
      });
      if (!res.ok) throw new Error('Failed to submit leave request');
      setLeaveRequest({ staffId: '', startDate: '', endDate: '', reason: '' });
      fetchData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error submitting leave';
      alert(msg);
    }
  };

  const handleProcessLeave = async (id: string, status: 'Approved' | 'Rejected') => {
    try {
      const res = await customFetch(`${getApiBaseUrl()}/leave/${id}/status`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error(`Failed to ${status.toLowerCase()} leave request`);
      fetchData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error processing leave';
      alert(msg);
    }
  };

  const handleOpenEdit = (s: StaffProfile) => {
    setEditingStaff(s);
    setEditForm({
      firstName: s.firstName,
      lastName: s.lastName,
      username: s.user?.username || '',
      password: '',
    });
  };

  const handleUpdateStaffAndUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;
    if (!editForm.firstName || !editForm.lastName) {
      alert('First Name and Last Name are required.');
      return;
    }

    try {
      // 1. Update Staff profile name
      const staffRes = await customFetch(`${getApiBaseUrl()}/staff/${editingStaff.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          firstName: editForm.firstName,
          lastName: editForm.lastName,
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

      alert('Clinician records updated successfully');
      setEditingStaff(null);
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Error updating staff records');
    }
  };

  const handleCreateLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createLoginStaff) return;
    if (!createLoginForm.username || !createLoginForm.password) {
      alert('Username and password are required.');
      return;
    }

    try {
      const response = await fetch(`${getApiBaseUrl()}/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: createLoginForm.username,
          email: createLoginStaff.email,
          passwordHash: createLoginForm.password,
          roleName: 'Radiographer', // Default role
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || 'Registration failed');
      }

      alert('User login credentials created and linked successfully!');
      setCreateLoginStaff(null);
      setCreateLoginForm({ username: '', password: '' });
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Error creating user credentials');
    }
  };

  const getAvailabilityColor = (avail: string) => {
    switch (avail) {
      case 'Available': return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
      case 'Busy': return 'bg-rose-500/10 text-rose-400 border-rose-500/20';
      case 'Break': return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
      case 'Off Duty': return 'bg-slate-500/10 text-slate-400 border-slate-500/20';
      default: return 'bg-zinc-500/10 text-zinc-400 border-zinc-500/20';
    }
  };

  const staff = Array.isArray(staffList) ? staffList : [];
  const leaves = Array.isArray(leavesList) ? leavesList : [];

  return (
    <AuthenticatedLayout>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-black tracking-tight text-white uppercase">Staff Registry & Leaves</h1>
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 bg-slate-900 border border-slate-800 px-3 py-1.5 rounded-full">
          Supervisor Mode
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left 2 Cols: Directory & Leave Management */}
        <div className="lg:col-span-2 space-y-8">
          
          {/* Error message */}
          {errorMsg && (
            <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-200 text-sm">
              {errorMsg}
            </div>
          )}

          {/* Workforce Directory */}
          <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-6">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <svg className="h-5 w-5 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
                Workforce Directory
              </h2>
              <span className="text-xs font-semibold px-2.5 py-1 bg-indigo-500/10 text-indigo-400 rounded-full">
                {staff.filter(s => s.isActive).length} Active Staff
              </span>
            </div>

            {isLoading ? (
              <div className="py-10 text-center text-slate-500">Loading directory...</div>
            ) : staff.length === 0 ? (
              <div className="py-10 text-center text-slate-500 border border-dashed border-slate-800 rounded-xl">
                No staff registered yet.
              </div>
            ) : (
              <div className="space-y-4">
                {staff.map((staff) => (
                  <div
                    key={staff.id}
                    className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all duration-200 ${
                      staff.isActive ? 'bg-slate-900/40 border-slate-800/80 hover:border-slate-700/80' : 'bg-slate-950/20 border-slate-900/60 opacity-60'
                    }`}
                  >
                    <div>
                      <h3 className="font-bold text-white text-base">
                        {staff.firstName} {staff.lastName}
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">Mobile: {staff.mobileNumber}</p>
                      
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                          staff.isActive ? 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20' : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                        }`}>
                          {staff.status}
                        </span>
                        
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${getAvailabilityColor(staff.availability)}`}>
                          {staff.availability}
                        </span>

                        {staff.user && (
                          <span className="text-[10px] bg-slate-800 text-slate-400 px-2 py-0.5 rounded-md font-mono">
                            @{staff.user.username}
                          </span>
                        )}

                        {/* Modality credentials list */}
                        {staff.staffQualifications && staff.staffQualifications.map((sq: any) => (
                          <span
                            key={sq.id || sq.qualificationId}
                            className="inline-flex items-center gap-1 text-[10px] bg-slate-950 text-indigo-400 border border-indigo-900/30 px-2 py-0.5 rounded-md font-semibold"
                          >
                            {sq.qualification?.name || sq.qualification?.code || 'Modality'}
                            <button
                              onClick={() => handleRemoveQualification(staff.id, sq.qualificationId)}
                              className="hover:text-rose-400 font-extrabold focus:outline-none ml-1 cursor-pointer"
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
                          className="bg-slate-950 border border-slate-800 text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-indigo-500 text-slate-400 cursor-pointer"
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
                          className="bg-slate-950 border border-slate-800 text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-indigo-500"
                        >
                          <option value="Available">Available</option>
                          <option value="Busy">Busy</option>
                          <option value="Break">Break</option>
                          <option value="Off Duty">Off Duty</option>
                        </select>

                        <button
                          onClick={() => handleSoftDelete(staff.id, 'Suspended')}
                          className="text-xs border border-slate-800 hover:border-amber-500/30 hover:bg-amber-500/10 text-slate-400 hover:text-amber-400 px-2.5 py-1.5 rounded-lg transition-all duration-200"
                        >
                          Suspend
                        </button>
                        
                        <button
                          onClick={() => handleSoftDelete(staff.id, 'Retired')}
                          className="text-xs border border-slate-800 hover:border-rose-500/30 hover:bg-rose-500/10 text-slate-400 hover:text-rose-400 px-2.5 py-1.5 rounded-lg transition-all duration-200"
                        >
                          Retire
                        </button>

                         <button
                          onClick={() => handleOpenEdit(staff)}
                          className="text-xs border border-slate-800 hover:border-indigo-500/30 hover:bg-indigo-500/10 text-slate-400 hover:text-indigo-400 px-2.5 py-1.5 rounded-lg transition-all duration-200"
                        >
                          Rename / Password
                        </button>

                        {!staff.userId && (
                          <button
                            onClick={() => {
                              setCreateLoginStaff(staff);
                              setCreateLoginForm({ username: '', password: '' });
                            }}
                            className="text-xs border border-indigo-950/80 bg-indigo-950/20 hover:border-indigo-500/30 hover:bg-indigo-500/20 text-indigo-400 hover:text-white px-2.5 py-1.5 rounded-lg transition-all duration-200 cursor-pointer"
                          >
                            Create User Login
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
          <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-6">
            <h2 className="text-xl font-bold text-white flex items-center gap-2 mb-6">
              <svg className="h-5 w-5 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              Leave Requests Ledger
            </h2>

            {isLoading ? (
              <div className="py-10 text-center text-slate-500">Loading requests...</div>
            ) : leaves.length === 0 ? (
              <div className="py-10 text-center text-slate-500 border border-dashed border-slate-800 rounded-xl">
                No leave requests filed.
              </div>
            ) : (
              <div className="space-y-4">
                {leaves.map((leave) => (
                  <div
                    key={leave.id}
                    className="p-4 bg-slate-900/40 border border-slate-800/80 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <h4 className="font-bold text-white">
                        {leave.staff.firstName} {leave.staff.lastName}
                      </h4>
                      <p className="text-xs text-slate-400 mt-1 font-mono">
                        Range: {new Date(leave.startDate).toLocaleDateString()} to {new Date(leave.endDate).toLocaleDateString()}
                      </p>
                      {leave.reason && (
                        <p className="text-xs text-slate-500 italic mt-1 bg-slate-950/40 p-2 rounded border border-slate-900">
                          &quot;{leave.reason}&quot;
                        </p>
                      )}
                      
                      <div className="mt-2.5">
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                          leave.status === 'Approved'
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            : leave.status === 'Rejected'
                            ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                            : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                        }`}>
                          {leave.status}
                        </span>
                      </div>
                    </div>

                    {leave.status === 'Pending' && (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleProcessLeave(leave.id, 'Approved')}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs px-3.5 py-2 rounded-lg transition-all duration-200"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => handleProcessLeave(leave.id, 'Rejected')}
                          className="bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs px-3.5 py-2 rounded-lg transition-all duration-200"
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
          <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-6">
            <h3 className="text-lg font-bold text-white mb-4">Add Technologist Profile</h3>
            <form onSubmit={handleAddStaff} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">First Name</label>
                <input
                  type="text"
                  value={newStaff.firstName}
                  onChange={(e) => setNewStaff({ ...newStaff, firstName: e.target.value })}
                  placeholder="e.g. John"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">Last Name</label>
                <input
                  type="text"
                  value={newStaff.lastName}
                  onChange={(e) => setNewStaff({ ...newStaff, lastName: e.target.value })}
                  placeholder="e.g. Doe"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">Mobile Number</label>
                <input
                  type="text"
                  value={newStaff.mobileNumber}
                  onChange={(e) => setNewStaff({ ...newStaff, mobileNumber: e.target.value })}
                  placeholder="e.g. +966501234567"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">Email Address</label>
                <input
                  type="email"
                  value={newStaff.email}
                  onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })}
                  placeholder="e.g. ahmed.ali@radflow.com"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>

              <button
                type="submit"
                className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl py-2.5 text-sm transition-all duration-200"
              >
                Create Profile
              </button>
            </form>
          </div>

          {/* Submit Leave request */}
          <div className="bg-slate-900/20 border border-slate-800 rounded-2xl p-6">
            <h3 className="text-lg font-bold text-white mb-4">Request Leave</h3>
            <form onSubmit={handleSubmitLeave} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">Select Staff</label>
                <select
                  value={leaveRequest.staffId}
                  onChange={(e) => setLeaveRequest({ ...leaveRequest, staffId: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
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
                <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">Start Date</label>
                <input
                  type="date"
                  value={leaveRequest.startDate}
                  onChange={(e) => setLeaveRequest({ ...leaveRequest, startDate: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">End Date</label>
                <input
                  type="date"
                  value={leaveRequest.endDate}
                  onChange={(e) => setLeaveRequest({ ...leaveRequest, endDate: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">Reason</label>
                <textarea
                  value={leaveRequest.reason}
                  onChange={(e) => setLeaveRequest({ ...leaveRequest, reason: e.target.value })}
                  placeholder="e.g. Annual Vacation"
                  rows={2}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>

              <button
                type="submit"
                className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl py-2.5 text-sm transition-all duration-200"
              >
                Submit Request
              </button>
            </form>
          </div>

        </div>

      </div>

      {/* Edit Clinician Profile & Password Modal */}
      {editingStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl w-full max-w-md shadow-2xl relative animate-fade-in">
            <h3 className="text-lg font-bold text-white mb-4">Rename & Reset Credentials</h3>
            <form onSubmit={handleUpdateStaffAndUser} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">First Name</label>
                <input
                  type="text"
                  value={editForm.firstName}
                  onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500 text-white"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">Last Name</label>
                <input
                  type="text"
                  value={editForm.lastName}
                  onChange={(e) => setEditForm({ ...editForm, lastName: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500 text-white"
                  required
                />
              </div>

              {editingStaff.userId ? (
                <>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">Linked Username</label>
                    <input
                      type="text"
                      value={editForm.username}
                      onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500 text-white"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">
                      New Password (leave blank to keep current)
                    </label>
                    <input
                      type="password"
                      value={editForm.password}
                      onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                      placeholder="••••••••••••"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500 text-white"
                    />
                  </div>
                </>
              ) : (
                <div className="bg-slate-950/40 border border-slate-800/80 p-3 rounded-xl text-xs text-slate-400">
                  No linked user login account exists for this clinician profile. They can create one via registration.
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl py-2.5 text-xs transition-all duration-200 cursor-pointer"
                >
                  Save Changes
                </button>
                <button
                  type="button"
                  onClick={() => setEditingStaff(null)}
                  className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl py-2.5 text-xs transition-all duration-200 border border-slate-700 cursor-pointer"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl w-full max-w-md shadow-2xl relative animate-fade-in">
            <h3 className="text-lg font-bold text-white mb-2">Create Login Credentials</h3>
            <p className="text-xs text-slate-400 mb-4">
              Create credentials for <strong className="text-white">{createLoginStaff.firstName} {createLoginStaff.lastName}</strong>. 
              The account will automatically link to email <span className="text-indigo-400">{createLoginStaff.email}</span>.
            </p>
            <form onSubmit={handleCreateLogin} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">Desired Username</label>
                <input
                  type="text"
                  value={createLoginForm.username}
                  onChange={(e) => setCreateLoginForm({ ...createLoginForm, username: e.target.value })}
                  placeholder="e.g. jdoe"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500 text-white"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase font-semibold">Password</label>
                <input
                  type="password"
                  value={createLoginForm.password}
                  onChange={(e) => setCreateLoginForm({ ...createLoginForm, password: e.target.value })}
                  placeholder="••••••••••••"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500 text-white"
                  required
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl py-2.5 text-xs transition-all duration-200 cursor-pointer"
                >
                  Create Account
                </button>
                <button
                  type="button"
                  onClick={() => setCreateLoginStaff(null)}
                  className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl py-2.5 text-xs transition-all duration-200 border border-slate-700 cursor-pointer"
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
