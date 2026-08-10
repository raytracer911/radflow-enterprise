"use client";

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import { EmergencyBoardContent } from '@/components/EmergencyBoardContent';
import { RadiographerDashboardContent } from '@/components/RadiographerDashboardContent';

export default function Home() {
  const router = useRouter();
  const { user, initializeAuth, accessToken } = useAuthStore();
  const [receptionCases, setReceptionCases] = useState<any[]>([]);
  const [loadingCases, setLoadingCases] = useState(true);
  const [receptionStats, setReceptionStats] = useState({
    ongoingCases: 0,
    waitingPatients: 0,
    todaysNewPatients: 0,
    todaysTotalCases: 0,
  });

  // New Patient Intake Module state
  const [showNewPatientForm, setShowNewPatientForm] = useState(false);
  const [submittingPatient, setSubmittingPatient] = useState(false);
  const [patientSuccessMessage, setPatientSuccessMessage] = useState<string | null>(null);
  const [patientForm, setPatientForm] = useState({
    patientId: '',
    accessionNumber: '',
    patientName: '',
    gender: 'Male',
    age: '',
    modality: 'CT Scan',
    isPortable: false,
    urgency: 'Normal',
    isVip: false,
    notes: '',
  });

  // Remove Patient Modal state
  const [patientToRemove, setPatientToRemove] = useState<any | null>(null);
  const [removalReason, setRemovalReason] = useState('');
  const [removingPatient, setRemovingPatient] = useState(false);

  const handleConfirmRemovePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientToRemove || !removalReason.trim()) return;

    setRemovingPatient(true);
    const targetId = patientToRemove.id;
    const targetName = patientToRemove.patientName || patientToRemove.name || targetId;

    try {
      const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
      await fetch(`${API_URL}/emergency/${targetId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: removalReason.trim() }),
      }).catch(() => null);

      setReceptionCases((prev) => prev.filter((c) => c.id !== targetId));
      setReceptionStats((prev) => ({
        ...prev,
        todaysTotalCases: Math.max(0, prev.todaysTotalCases - 1),
        waitingPatients: patientToRemove.status === 'Pending' ? Math.max(0, prev.waitingPatients - 1) : prev.waitingPatients,
        ongoingCases: ['In Progress', 'Assigned'].includes(patientToRemove.status) ? Math.max(0, prev.ongoingCases - 1) : prev.ongoingCases,
      }));

      setPatientSuccessMessage(`Patient "${targetName}" removed from roster. Reason: ${removalReason.trim()}`);
      setTimeout(() => setPatientSuccessMessage(null), 5000);
      setPatientToRemove(null);
      setRemovalReason('');
    } catch (err) {
      console.error('[RemovePatient] Removal error:', err);
    } finally {
      setRemovingPatient(false);
    }
  };

  useEffect(() => {
    initializeAuth();
  }, [initializeAuth]);

  const roleList = user?.roles || (user?.role ? [user.role] : []);
  const isReception = roleList.some((r: string) => r.toLowerCase().includes('reception')) ||
                      (typeof user?.role === 'string' && user.role.toLowerCase().includes('reception'));
  const isER = roleList.some((r: string) => {
    const low = r.toLowerCase();
    return low === 'er user' || low.includes('emergency') || low === 'er' || low.includes('trauma');
  }) || (typeof user?.role === 'string' && (user.role.toLowerCase() === 'er user' || user.role.toLowerCase().includes('emergency') || user.role.toLowerCase() === 'er')) ||
  Boolean(user?.username?.toLowerCase().includes('er_user'));

  const isSupervisorOrAdmin = roleList.some((r: string) => {
    const low = r.toLowerCase();
    return low.includes('admin') || low.includes('supervisor');
  });

  const isRadiographerOrStaff = !isSupervisorOrAdmin && !isReception && !isER && (
    roleList.some((r: string) => {
      const low = r.toLowerCase();
      return low.includes('staff') || low.includes('radiograph') || low.includes('technologist') || low.includes('rt') || low.includes('technician');
    }) ||
    Boolean(user?.username?.toLowerCase().includes('radiographer') || user?.username?.toLowerCase().includes('staff') || user?.username?.toLowerCase().includes('sarah') || user?.username?.toLowerCase().includes('tech'))
  );

  useEffect(() => {
    if (!isReception || !accessToken) return;

    const fetchReceptionData = async () => {
      setLoadingCases(true);
      try {
        const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
        const res = await fetch(`${API_URL}/emergency`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (res.ok) {
          const raw = await res.json();
          const list = Array.isArray(raw) ? raw : (raw.data || []);
          const cases = Array.isArray(list) ? list : [];
          setReceptionCases(cases);

          const todayStr = new Date().toISOString().split('T')[0];
          const ongoing = cases.filter((c: any) =>
            ['Assigned', 'In Progress', 'IN_PROGRESS', 'ASSIGNED'].includes(c.status)
          ).length;
          const waiting = cases.filter((c: any) =>
            ['Pending', 'PENDING', 'Requested'].includes(c.status)
          ).length;
          const newToday = cases.filter((c: any) => {
            const dt = c.createdAt || c.requestedAt || '';
            return dt.startsWith(todayStr);
          }).length;

          setReceptionStats({
            ongoingCases: ongoing,
            waitingPatients: waiting,
            todaysNewPatients: newToday,
            todaysTotalCases: cases.length,
          });
        }
      } catch (err) {
        console.warn('[ReceptionDashboard] Failed to fetch emergency cases:', err);
      } finally {
        setLoadingCases(false);
      }
    };

    fetchReceptionData();
  }, [isReception, accessToken]);

  const handleRegisterPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientForm.patientId.trim()) return;

    setSubmittingPatient(true);
    setPatientSuccessMessage(null);

    const targetPatientId = patientForm.patientId.trim();
    const finalAccession =
      patientForm.accessionNumber.trim() ||
      `ACC-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const finalPatientName = patientForm.patientName.trim() || 'Anonymous Patient';
    const finalModality = patientForm.isPortable && (patientForm.modality === 'X-Ray' || patientForm.modality === 'Ultrasound')
      ? (patientForm.modality === 'X-Ray' ? 'Portable X-Ray' : 'Portable Ultrasound')
      : patientForm.modality;

    const newCase = {
      id: targetPatientId,
      patientId: targetPatientId,
      patientIdentifier: targetPatientId,
      accessionNumber: finalAccession,
      patientName: finalPatientName,
      gender: patientForm.gender,
      age: patientForm.age ? `${patientForm.age}y` : 'N/A',
      modality: finalModality,
      requestedModality: finalModality,
      priority: patientForm.urgency,
      urgencyLevel: patientForm.urgency,
      isVip: patientForm.isVip,
      notes: patientForm.notes,
      status: 'Pending',
      createdAt: new Date().toISOString(),
    };

    try {
      const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
      await fetch(`${API_URL}/emergency`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          patientIdentifier: targetPatientId,
          patientName: finalPatientName,
          accessionNumber: finalAccession,
          gender: patientForm.gender,
          age: patientForm.age,
          requestedModality: finalModality,
          urgencyLevel: patientForm.urgency,
          isVip: patientForm.isVip,
          clinicalNotes: patientForm.notes,
        }),
      }).catch(() => null);

      setReceptionCases((prev) => [newCase, ...prev]);
      setReceptionStats((prev) => ({
        ...prev,
        waitingPatients: prev.waitingPatients + 1,
        todaysNewPatients: prev.todaysNewPatients + 1,
        todaysTotalCases: prev.todaysTotalCases + 1,
      }));

      setPatientForm({
        patientId: '',
        accessionNumber: '',
        patientName: '',
        gender: 'Male',
        age: '',
        modality: 'CT Scan',
        isPortable: false,
        urgency: 'Normal',
        isVip: false,
        notes: '',
      });
      setShowNewPatientForm(false);
      setPatientSuccessMessage(`Patient "${finalPatientName}" (${targetPatientId}) registered with Accession ${finalAccession}!`);
      setTimeout(() => setPatientSuccessMessage(null), 5000);
    } catch (err) {
      console.error('[NewPatient] Registration error:', err);
    } finally {
      setSubmittingPatient(false);
    }
  };

  if (!user) {
    return null; // Let AuthenticatedLayout handle redirect or loader
  }

  // If Reception user, render dedicated Reception Dashboard matching the spec
  if (isReception) {
    return (
      <AuthenticatedLayout>
        <div className="space-y-8 animate-fade-in">
          {/* Header Bar - Top Centered Layout */}
          <div className="flex flex-col items-center justify-center text-center gap-6 border-b border-[var(--glass-border)] pb-8 pt-2">
            <div className="space-y-1 max-w-2xl">
              <h1 className="text-3xl md:text-4xl font-black tracking-tight text-[var(--foreground)] rf-font-display">
                Reception Dashboard
              </h1>
              <p className="text-xs md:text-sm text-[var(--foreground)] opacity-60 font-medium">
                Patient intake, modality routing, and check-in status overview
              </p>
            </div>

            {/* Dropdown Trigger Button */}
            <div className="relative inline-block">
              <button
                type="button"
                id="patient-intake-dropdown-btn"
                onClick={() => setShowNewPatientForm(!showNewPatientForm)}
                className="px-10 py-4 md:py-5 text-base md:text-lg font-black uppercase tracking-wider flex items-center gap-3 rounded-2xl bg-gradient-to-r from-hospital-blue via-blue-600 to-indigo-600 text-white shadow-2xl shadow-hospital-blue/35 hover:shadow-hospital-blue/50 hover:scale-105 active:scale-95 transition-all cursor-pointer border border-white/30"
                aria-expanded={showNewPatientForm}
              >
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d={showNewPatientForm ? "M6 18L18 6M6 6l12 12" : "M12 4v16m8-8H4"} />
                </svg>
                <span>{showNewPatientForm ? 'CLOSE INTAKE' : 'NEW PATIENT'}</span>
                <svg
                  className={`h-5 w-5 transition-transform duration-300 ${showNewPatientForm ? 'rotate-180' : 'rotate-0'}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            </div>
          </div>

          {/* Success Banner */}
          {patientSuccessMessage && (
            <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-sm font-semibold flex items-center gap-3 animate-fade-in shadow-lg">
              <svg className="h-5 w-5 shrink-0 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>{patientSuccessMessage}</span>
            </div>
          )}

          {/* Seamless Dropdown Patient Intake Menu / Drawer */}
          {showNewPatientForm && (
            <div className="w-full max-w-5xl mx-auto -mt-3 mb-4 animate-fade-in transition-all duration-300 origin-top">
              <div className="relative clay-card p-6 md:p-8 rounded-3xl border-2 border-hospital-blue/40 shadow-2xl bg-[var(--clay-bg)] space-y-6">
                {/* Dropdown Arrow Indicator */}
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-6 h-6 rotate-45 bg-[var(--clay-bg)] border-t-2 border-l-2 border-hospital-blue/40" />

                {/* Dropdown Header */}
                <div className="flex items-center justify-between border-b border-[var(--glass-border)] pb-4 relative z-10">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-hospital-blue/20 text-hospital-blue flex items-center justify-center shadow-md">
                      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                      </svg>
                    </div>
                    <div className="text-left">
                      <h3 className="text-lg md:text-xl font-black text-[var(--foreground)] rf-font-display tracking-tight">
                        Patient Intake Dropdown
                      </h3>
                      <p className="text-xs text-[var(--foreground)] opacity-60 font-medium">
                        Quick intake form — register patient directly into live roster
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowNewPatientForm(false)}
                    className="h-8 w-8 rounded-lg bg-[var(--background)]/70 border border-[var(--glass-border)] text-[var(--foreground)] opacity-70 hover:opacity-100 flex items-center justify-center text-sm font-black transition-all cursor-pointer hover:bg-rose-500/20 hover:text-rose-400"
                    title="Close dropdown"
                  >
                    ✕
                  </button>
                </div>

                {/* Dropdown Form */}
                <form onSubmit={handleRegisterPatient} className="space-y-6 relative z-10">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                    {/* Patient ID */}
                    <div className="sm:col-span-1 text-left">
                      <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                        Patient ID <span className="text-rose-400">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. PAT-4012"
                        value={patientForm.patientId}
                        onChange={(e) => setPatientForm({ ...patientForm, patientId: e.target.value })}
                        className="w-full px-4 py-3 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-sm font-semibold text-[var(--foreground)] focus:outline-none focus:border-hospital-blue font-mono transition-colors shadow-inner"
                      />
                    </div>

                    {/* Accession Number */}
                    <div className="sm:col-span-1 text-left">
                      <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                        Accession # <span className="text-[10px] opacity-50 font-normal">(Auto if blank)</span>
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. ACC-2026-9081"
                        value={patientForm.accessionNumber}
                        onChange={(e) => setPatientForm({ ...patientForm, accessionNumber: e.target.value })}
                        className="w-full px-4 py-3 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-sm font-semibold text-hospital-blue focus:outline-none focus:border-hospital-blue font-mono transition-colors shadow-inner"
                      />
                    </div>

                    {/* Patient Name */}
                    <div className="sm:col-span-1 text-left">
                      <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                        Patient Name <span className="text-[10px] opacity-50 font-normal">(Optional)</span>
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. John Doe"
                        value={patientForm.patientName}
                        onChange={(e) => setPatientForm({ ...patientForm, patientName: e.target.value })}
                        className="w-full px-4 py-3 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-sm font-semibold text-[var(--foreground)] focus:outline-none focus:border-hospital-blue transition-colors shadow-inner"
                      />
                    </div>

                    {/* Gender Selector */}
                    <div className="sm:col-span-1 text-left">
                      <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                        Gender
                      </label>
                      <div className="flex items-center gap-2">
                        {['Male', 'Female', 'Other'].map((g) => (
                          <button
                            type="button"
                            key={g}
                            onClick={() => setPatientForm({ ...patientForm, gender: g })}
                            className={`flex-1 py-2.5 text-xs font-black rounded-xl border transition-all cursor-pointer ${
                              patientForm.gender === g
                                ? 'bg-hospital-blue text-white border-hospital-blue shadow-md'
                                : 'bg-[var(--background)]/50 border-[var(--glass-border)] text-[var(--foreground)] opacity-70 hover:opacity-100'
                            }`}
                          >
                            {g}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Age */}
                    <div className="sm:col-span-1 text-left">
                      <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                        Age (Years)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="120"
                        placeholder="e.g. 42"
                        value={patientForm.age}
                        onChange={(e) => setPatientForm({ ...patientForm, age: e.target.value })}
                        className="w-full px-4 py-3 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-sm font-semibold text-[var(--foreground)] focus:outline-none focus:border-hospital-blue transition-colors shadow-inner"
                      />
                    </div>

                    {/* Modality Dropdown */}
                    <div className="sm:col-span-1 lg:col-span-2 text-left">
                      <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                        Radiology Modality Dropdown
                      </label>
                      <div className="relative">
                        <select
                          value={patientForm.modality}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPatientForm({
                              ...patientForm,
                              modality: val,
                              isPortable: (val === 'X-Ray' || val === 'Ultrasound') ? patientForm.isPortable : false,
                            });
                          }}
                          className="w-full appearance-none px-4 pr-12 py-3 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-sm font-bold text-[var(--foreground)] focus:outline-none focus:border-hospital-blue transition-colors cursor-pointer shadow-inner"
                        >
                          <option value="CT Scan">CT Scan</option>
                          <option value="MRI">MRI</option>
                          <option value="X-Ray">X-Ray</option>
                          <option value="Ultrasound">Ultrasound</option>
                          <option value="Fluoroscopy">Fluoroscopy</option>
                          <option value="Mammography">Mammography</option>
                          <option value="DEXA">DEXA</option>
                        </select>
                        <svg
                          className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--foreground)] opacity-60"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                        </svg>
                      </div>
                    </div>

                    {/* Portable Modality Toggle for Reception */}
                    {(patientForm.modality === 'X-Ray' || patientForm.modality === 'Ultrasound') && (
                      <div className="sm:col-span-2 lg:col-span-4 animate-fade-in p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-4 shadow-sm">
                        <div className="flex items-center gap-3">
                          <span className="text-2xl">🛞</span>
                          <div className="text-left">
                            <span className="text-xs font-black uppercase tracking-wider text-[var(--foreground)] block">
                              {patientForm.modality === 'X-Ray' ? 'Request Portable X-Ray' : 'Request Portable Ultrasound'}
                            </span>
                            <span className="text-[11px] text-[var(--foreground)] opacity-70">
                              Dispatch mobile diagnostic equipment directly to patient bedside / ward
                            </span>
                          </div>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={patientForm.isPortable || false}
                            onChange={(e) => setPatientForm({ ...patientForm, isPortable: e.target.checked })}
                            className="sr-only peer"
                          />
                          <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                        </label>
                      </div>
                    )}

                    {/* Urgency / Emergency Level */}
                    <div className="sm:col-span-1 lg:col-span-2 text-left">
                      <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                        Emergency / Priority Level
                      </label>
                      <div className="flex items-center gap-2">
                        {[
                          { label: 'Normal', value: 'Normal', color: 'bg-hospital-blue' },
                          { label: 'High', value: 'High', color: 'bg-amber-500' },
                          { label: 'Emergency', value: 'Emergency / Critical', color: 'bg-rose-500' },
                        ].map((u) => (
                          <button
                            type="button"
                            key={u.value}
                            onClick={() => setPatientForm({ ...patientForm, urgency: u.value })}
                            className={`flex-1 py-2.5 text-xs font-black uppercase tracking-wider rounded-xl border transition-all cursor-pointer ${
                              patientForm.urgency === u.value
                                ? `${u.color} text-white border-transparent shadow-md scale-[1.02]`
                                : 'bg-[var(--background)]/50 border-[var(--glass-border)] text-[var(--foreground)] opacity-70 hover:opacity-100'
                            }`}
                          >
                            {u.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* VIP Toggle Card */}
                    <div className="sm:col-span-2 lg:col-span-2 text-left">
                      <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                        VIP Status Flag
                      </label>
                      <button
                        type="button"
                        onClick={() => setPatientForm({ ...patientForm, isVip: !patientForm.isVip })}
                        className={`w-full py-3 px-4 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${
                          patientForm.isVip
                            ? 'bg-amber-500/20 border-amber-500/50 text-amber-400 font-extrabold shadow-md'
                            : 'bg-[var(--background)]/50 border-[var(--glass-border)] text-[var(--foreground)] opacity-70 hover:opacity-100'
                        }`}
                      >
                        <span className="text-xs font-black uppercase tracking-wider flex items-center gap-2">
                          <svg className="h-4 w-4 text-amber-400" fill="currentColor" viewBox="0 0 20 20">
                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                          </svg>
                          {patientForm.isVip ? 'VIP Patient Enrolled' : 'Standard Patient Intake'}
                        </span>
                        <div className={`w-9 h-5 rounded-full p-0.5 transition-colors ${patientForm.isVip ? 'bg-amber-500' : 'bg-gray-600'}`}>
                          <div className={`w-4 h-4 rounded-full bg-white transition-transform ${patientForm.isVip ? 'translate-x-4' : 'translate-x-0'}`} />
                        </div>
                      </button>
                    </div>

                    {/* Clinical Notes */}
                    <div className="sm:col-span-2 lg:col-span-2 text-left">
                      <label className="block text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-90 mb-2">
                        Clinical Notes / Directives (Optional)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Requires wheelchair assistance, fasting completed"
                        value={patientForm.notes}
                        onChange={(e) => setPatientForm({ ...patientForm, notes: e.target.value })}
                        className="w-full px-4 py-3 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-sm font-semibold text-[var(--foreground)] focus:outline-none focus:border-hospital-blue transition-colors shadow-inner"
                      />
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center justify-end gap-3 border-t border-[var(--glass-border)] pt-4">
                    <button
                      type="button"
                      onClick={() => setShowNewPatientForm(false)}
                      className="clay-btn clay-btn-outline px-6 py-2.5 text-xs font-black uppercase tracking-wider cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={submittingPatient}
                      className="clay-btn clay-btn-primary px-8 py-2.5 text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-xl disabled:opacity-50 cursor-pointer"
                    >
                      {submittingPatient ? 'Adding...' : 'Add Patient to Queue'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* 4 KPI Stat Cards Row matching reference spec */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {/* Card 1: Ongoing Cases */}
            <div className="clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] cursor-default border border-[var(--glass-border)] shadow-xl relative overflow-hidden">
              <div className="h-14 w-14 rounded-full bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center shrink-0 shadow-lg shadow-sky-500/10">
                <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-3xl font-black tracking-tight text-[var(--foreground)] rf-font-display leading-none">
                  {receptionStats.ongoingCases}
                </div>
                <div className="text-sm font-bold text-[var(--foreground)] opacity-90 mt-1 truncate">
                  Ongoing Cases
                </div>
                <div className="text-xs text-[var(--foreground)] opacity-50 mt-0.5 font-medium">
                  In progress
                </div>
              </div>
            </div>

            {/* Card 2: Waiting Patients */}
            <div className="clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] cursor-default border border-[var(--glass-border)] shadow-xl relative overflow-hidden">
              <div className="h-14 w-14 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0 shadow-lg shadow-emerald-500/10">
                <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-3xl font-black tracking-tight text-[var(--foreground)] rf-font-display leading-none">
                  {receptionStats.waitingPatients}
                </div>
                <div className="text-sm font-bold text-[var(--foreground)] opacity-90 mt-1 truncate">
                  Waiting Patients
                </div>
                <div className="text-xs text-[var(--foreground)] opacity-50 mt-0.5 font-medium">
                  Ready to assign
                </div>
              </div>
            </div>

            {/* Card 3: Today's New Patients */}
            <div className="clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] cursor-default border border-[var(--glass-border)] shadow-xl relative overflow-hidden">
              <div className="h-14 w-14 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-400 flex items-center justify-center shrink-0 shadow-lg shadow-purple-500/10">
                <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 3h3m-6-3h.01M9 16h.01" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-3xl font-black tracking-tight text-[var(--foreground)] rf-font-display leading-none">
                  {receptionStats.todaysNewPatients}
                </div>
                <div className="text-sm font-bold text-[var(--foreground)] opacity-90 mt-1 truncate">
                  Today's New Patients
                </div>
                <div className="text-xs text-[var(--foreground)] opacity-50 mt-0.5 font-medium">
                  Registered today
                </div>
              </div>
            </div>

            {/* Card 4: Today's Total Cases */}
            <div className="clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] cursor-default border border-[var(--glass-border)] shadow-xl relative overflow-hidden">
              <div className="h-14 w-14 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0 shadow-lg shadow-amber-500/10">
                <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-3xl font-black tracking-tight text-[var(--foreground)] rf-font-display leading-none">
                  {receptionStats.todaysTotalCases}
                </div>
                <div className="text-sm font-bold text-[var(--foreground)] opacity-90 mt-1 truncate">
                  Today's Total Cases
                </div>
                <div className="text-xs text-[var(--foreground)] opacity-50 mt-0.5 font-medium">
                  All modalities
                </div>
              </div>
            </div>
          </div>

          {/* Remove Patient Confirmation Modal */}
          {patientToRemove && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
              <form
                onSubmit={handleConfirmRemovePatient}
                className="clay-card p-6 md:p-8 rounded-2xl border border-[var(--glass-border)] shadow-2xl max-w-lg w-full bg-[var(--clay-bg)] space-y-5"
              >
                <div className="flex items-center justify-between border-b border-[var(--glass-border)] pb-4">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center">
                      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-[var(--foreground)] rf-font-display">Remove Patient Intake</h3>
                      <p className="text-xs text-[var(--foreground)] opacity-60">Confirm removal of patient record from active roster</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPatientToRemove(null);
                      setRemovalReason('');
                    }}
                    className="text-[var(--foreground)] opacity-50 hover:opacity-100 text-xs font-bold"
                  >
                    ✕
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 space-y-1">
                  <div className="font-bold">Target Patient:</div>
                  <div className="font-semibold text-sm text-[var(--foreground)]">
                    {patientToRemove.patientName || patientToRemove.name || 'Unknown Patient'}
                  </div>
                  <div className="font-mono opacity-80">
                    ID: {patientToRemove.patientId || patientToRemove.patientIdentifier || patientToRemove.id}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--foreground)] opacity-80 mb-2">
                    Reason for Removal <span className="text-rose-400">*</span>
                  </label>
                  <textarea
                    required
                    rows={3}
                    placeholder="Enter reason for removal (e.g. Patient requested cancellation, duplicate registration, transferred to ward)..."
                    value={removalReason}
                    onChange={(e) => setRemovalReason(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-sm text-[var(--foreground)] focus:outline-none focus:border-rose-500 transition-colors"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 border-t border-[var(--glass-border)] pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setPatientToRemove(null);
                      setRemovalReason('');
                    }}
                    className="clay-btn clay-btn-outline px-4 py-2 text-xs font-bold uppercase tracking-wider"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={removingPatient || !removalReason.trim()}
                    className="clay-btn clay-btn-danger px-5 py-2 text-xs font-bold uppercase tracking-wider flex items-center gap-2 shadow-lg disabled:opacity-50 cursor-pointer"
                  >
                    {removingPatient ? 'Removing...' : 'Confirm Removal'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Active Intake Roster Table */}
          <div className="clay-card p-6 rounded-2xl border border-[var(--glass-border)] shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div>
                <h3 className="text-lg font-bold text-[var(--foreground)]">Patient Check-In & Intake Roster</h3>
                <p className="text-xs text-[var(--foreground)] opacity-60 mt-0.5">Real-time status of registered radiology patients</p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left text-[var(--foreground)] opacity-90">
                <thead className="text-xs uppercase bg-[var(--background)]/80 text-[var(--foreground)] opacity-80 border-b border-[var(--glass-border)]">
                  <tr>
                    <th scope="col" className="px-5 py-3.5">Patient ID</th>
                    <th scope="col" className="px-5 py-3.5">Accession #</th>
                    <th scope="col" className="px-5 py-3.5">Patient Name</th>
                    <th scope="col" className="px-5 py-3.5">Gender / Age</th>
                    <th scope="col" className="px-5 py-3.5">Modality</th>
                    <th scope="col" className="px-5 py-3.5">Priority</th>
                    <th scope="col" className="px-5 py-3.5">Status</th>
                    <th scope="col" className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)]/50">
                  {loadingCases ? (
                    <tr>
                      <td colSpan={8} className="px-5 py-8 text-center text-[var(--foreground)] opacity-60 text-xs font-medium">
                        Loading patient roster...
                      </td>
                    </tr>
                  ) : receptionCases.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-5 py-8 text-center text-[var(--foreground)] opacity-60 text-xs font-medium">
                        No active patient cases registered today.
                      </td>
                    </tr>
                  ) : (
                    receptionCases.map((c: any) => {
                      const priority = c.urgencyLevel || c.priority || 'NORMAL';
                      const isCritical = priority.toUpperCase().includes('CRITICAL') || priority.toUpperCase().includes('EMERGENCY');
                      const isHigh = priority.toUpperCase().includes('HIGH');
                      return (
                        <tr key={c.id} className="hover:bg-hospital-blue/5 transition-colors">
                          <td className="px-5 py-4 font-mono font-bold text-hospital-blue">
                            {c.patientId || c.patientIdentifier || `PAT-${c.id.slice(0, 6)}`}
                          </td>
                          <td className="px-5 py-4 font-mono text-xs font-bold text-sky-400">
                            <span className="px-2 py-0.5 rounded-lg bg-sky-500/10 border border-sky-500/20">
                              {c.accessionNumber || `ACC-${(c.id || '').slice(0, 8).toUpperCase()}`}
                            </span>
                          </td>
                          <td className="px-5 py-4 font-semibold text-[var(--foreground)] flex items-center gap-2">
                            <span>{c.patientName || c.name || 'Anonymous / Unregistered'}</span>
                            {c.isVip && (
                              <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center gap-1">
                                <svg className="h-3 w-3 fill-amber-400" viewBox="0 0 20 20">
                                  <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                                </svg>
                                VIP
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-4 text-xs opacity-80">
                            {c.gender || 'M'}, {c.age || 'N/A'}
                          </td>
                          <td className="px-5 py-4 font-semibold">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>{c.modality || c.requestedModality || 'Diagnostic'}</span>
                              {(c.modality || c.requestedModality || '').toLowerCase().includes('portable') && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center gap-0.5">
                                  <span>🛞</span> Portable
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-5 py-4">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                                isCritical
                                  ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                                  : isHigh
                                  ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                                  : 'bg-hospital-blue/15 text-hospital-blue border border-hospital-blue/30'
                              }`}
                            >
                              {priority}
                            </span>
                          </td>
                          <td className="px-5 py-4">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                                c.status === 'Completed'
                                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                  : c.status === 'In Progress' || c.status === 'Assigned'
                                  ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                                  : 'bg-hospital-blue/15 text-hospital-blue border border-hospital-blue/30'
                              }`}
                            >
                              {c.status || 'Pending'}
                            </span>
                          </td>
                          <td className="px-5 py-4 text-right">
                            <button
                              onClick={() => setPatientToRemove(c)}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-500/10 text-rose-400 border border-rose-500/20 hover:bg-rose-500/20 transition-all flex items-center gap-1 ml-auto cursor-pointer"
                              title="Remove Patient Intake"
                            >
                              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                              <span>Remove</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </AuthenticatedLayout>
    );
  }

  // If ER user, render dedicated Trauma Board directly on the dashboard (everything else removed)
  if (isER) {
    return (
      <AuthenticatedLayout>
        <EmergencyBoardContent />
      </AuthenticatedLayout>
    );
  }

  // If Radiographer / Staff user, render dedicated Radiographer Operations Console directly on home page
  if (isRadiographerOrStaff) {
    return (
      <AuthenticatedLayout>
        <RadiographerDashboardContent />
      </AuthenticatedLayout>
    );
  }

  return (
    <AuthenticatedLayout>
      {/* Welcome Section */}
      <div className="relative mb-10 overflow-hidden clay-card p-8 md:p-10">
        <div className="absolute top-0 right-0 -z-10 h-64 w-64 rounded-full bg-hospital-blue/10 blur-3xl" />
        <div className="max-w-2xl">
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-[var(--foreground)] mb-3">
            {user.username === 'er_user' ? 'Welcome ER user' : `Welcome back, ${user.username}!`}
          </h1>
          <p className="text-[var(--foreground)] opacity-70 leading-relaxed text-sm md:text-base">
            You are signed in as a <span className="text-hospital-blue font-semibold">{user.roles.join(', ')}</span>. Below is your specialized workspace showing authorization status and available system capabilities.
          </p>
          {user.roles.some((r) => ['Administrator', 'Supervisor'].includes(r)) && (
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                onClick={() => router.push('/staff')}
                className="clay-btn clay-btn-primary px-4 py-2.5 text-sm"
              >
                Manage Staff & Leaves &rarr;
              </button>
              <button
                onClick={() => router.push('/assignments')}
                className="clay-btn clay-btn-outline px-4 py-2.5 text-sm"
              >
                Live Assignments Tracker &rarr;
              </button>
              <button
                onClick={() => router.push('/scheduler')}
                className="clay-btn clay-btn-outline px-4 py-2.5 text-sm"
              >
                OR Case Scheduler &rarr;
              </button>
              <button
                onClick={() => router.push('/dashboard/supervisor')}
                className="clay-btn clay-btn-primary px-4 py-2.5 text-sm"
              >
                Supervisor Console &rarr;
              </button>
              <button
                onClick={() => router.push('/dashboard/radiographer')}
                className="clay-btn clay-btn-secondary px-4 py-2.5 text-sm"
              >
                Radiographer Board &rarr;
              </button>
              {user.roles.includes('Administrator') && (
                <button
                  onClick={() => router.push('/dashboard/health')}
                  className="clay-btn clay-btn-outline px-4 py-2.5 text-sm opacity-75 hover:opacity-100"
                >
                  Infrastructure Panel &rarr;
                </button>
              )}
            </div>
          )}
          {!user.roles.some((r) => ['Administrator', 'Supervisor'].includes(r)) && (
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                onClick={() => router.push('/dashboard/radiographer')}
                className="clay-btn clay-btn-secondary px-4 py-2.5 text-sm"
              >
                My Radiographer Board &rarr;
              </button>
            </div>
          )}
        </div>
      </div>

      {user.roles.includes('Administrator') && (
        <>
          {/* Info Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
            <div className="clay-card p-6">
              <div className="h-10 w-10 rounded-lg bg-hospital-blue/10 text-hospital-blue flex items-center justify-center mb-4">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
              </div>
              <h3 className="font-semibold text-[var(--foreground)] mb-2">Session Secure</h3>
              <p className="text-xs text-[var(--foreground)] opacity-70 leading-normal">
                Active JWT tokens signed via server key. Automatically refreshed on expiration.
              </p>
              <div className="mt-4 flex flex-col gap-1.5 font-mono text-[10px] text-[var(--foreground)] opacity-50 border-t border-[var(--glass-border)] pt-3">
                <div className="flex justify-between">
                  <span>Access Token:</span>
                  <span className="text-emerald-500 truncate max-w-[120px]">{accessToken ? 'Active (Bearer)' : 'None'}</span>
                </div>
              </div>
            </div>

            <div className="clay-card p-6">
              <div className="h-10 w-10 rounded-lg bg-hospital-blue/10 text-hospital-blue flex items-center justify-center mb-4">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
              </div>
              <h3 className="font-semibold text-[var(--foreground)] mb-2">Role Permissions</h3>
              <p className="text-xs text-[var(--foreground)] opacity-70 leading-normal">
                Your access privileges are managed dynamically based on the verified TDD Volume 16 RBAC matrix.
              </p>
              <div className="mt-4 flex flex-col gap-1.5 font-mono text-[10px] text-[var(--foreground)] opacity-50 border-t border-[var(--glass-border)] pt-3">
                <div className="flex justify-between">
                  <span>Access Layer:</span>
                  <span className="text-hospital-blue font-semibold">{user.roles.includes('Administrator') ? 'ROOT_ADMIN' : 'STANDARD_ACCESS'}</span>
                </div>
              </div>
            </div>

            <div className="clay-card p-6">
              <div className="h-10 w-10 rounded-lg bg-hospital-blue/10 text-hospital-blue flex items-center justify-center mb-4">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="font-semibold text-[var(--foreground)] mb-2">System Auditing</h3>
              <p className="text-xs text-[var(--foreground)] opacity-70 leading-normal">
                All state transitions and manual overrides require a text justification log mapped back to the database router.
              </p>
              <div className="mt-4 flex flex-col gap-1.5 font-mono text-[10px] text-[var(--foreground)] opacity-50 border-t border-[var(--glass-border)] pt-3">
                <div className="flex justify-between">
                  <span>Compliance Level:</span>
                  <span className="text-amber-400">TDD Volume 17 Rule 4</span>
                </div>
              </div>
            </div>
          </div>

          {/* Roles Capabilities Matrix Info */}
          <div className="clay-card p-6">
            <h3 className="text-lg font-bold text-[var(--foreground)] mb-4">RBAC Systems Overview</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left text-[var(--foreground)] opacity-70">
                <thead className="text-xs uppercase bg-[var(--background)]/80 text-[var(--foreground)] opacity-90 border-b border-[var(--glass-border)]">
                  <tr>
                    <th scope="col" className="px-6 py-3">Role</th>
                    <th scope="col" className="px-6 py-3">Description</th>
                    <th scope="col" className="px-6 py-3">System Permissions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50">
                  <tr>
                    <td className="px-6 py-4 font-semibold text-[var(--foreground)]">Administrator</td>
                    <td className="px-6 py-4">Full core and database configurations</td>
                    <td className="px-6 py-4 text-emerald-400">Owner Access (All Modules)</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-4 font-semibold text-[var(--foreground)]">Supervisor</td>
                    <td className="px-6 py-4">Shift operations and forced override authorization</td>
                    <td className="px-6 py-4 text-hospital-blue">Edit / Manual Override Logs</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-4 font-semibold text-[var(--foreground)]">Staff</td>
                    <td className="px-6 py-4">Perform diagnostic scans & shift assignments</td>
                    <td className="px-6 py-4 text-[var(--foreground)] opacity-90">Accept / Reject Shifts</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </AuthenticatedLayout>
  );
}



