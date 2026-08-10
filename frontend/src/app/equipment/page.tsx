"use client";

import React, { useState, useEffect, useMemo, useRef } from 'react';
import AuthenticatedLayout from '../components/layouts/AuthenticatedLayout';
import { useAuthStore } from '@/store/authStore';
import { getApiBaseUrl, getAuthToken } from '@/utils/apiUrl';
import { notify, confirmDialog } from '@/utils/dialog';

const STORAGE_KEY = 'radflow_equipment_inventory';

/**
 * The API wraps every response as { success, message, data }. Reading the raw
 * body therefore yields an object, not the array/record the caller expects.
 */
const unwrap = (payload: any) =>
  payload && typeof payload === 'object' && !Array.isArray(payload) && 'data' in payload
    ? payload.data
    : payload;

/** Lower-cases only real strings, so a missing field can never crash a render. */
const low = (value: unknown) => (typeof value === 'string' ? value.toLowerCase() : '');

/**
 * Repairs records coming from the API or the localStorage backup.
 *
 * Older builds stored the raw { success, message, data } envelope instead of the
 * machine itself, so saved inventories can contain entries with no name or
 * modality. Those are discarded here; anything salvageable gets safe defaults.
 */
const normalizeEquipment = (raw: any): EquipmentItem | null => {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.name !== 'string' || typeof raw.modality !== 'string') return null;
  return {
    ...raw,
    id: typeof raw.id === 'string' && raw.id ? raw.id : `eq-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: raw.name,
    modality: raw.modality,
    room: typeof raw.room === 'string' ? raw.room : '',
    manufacturer: typeof raw.manufacturer === 'string' ? raw.manufacturer : '',
    model: typeof raw.model === 'string' ? raw.model : '',
    serialNumber: typeof raw.serialNumber === 'string' ? raw.serialNumber : '',
    aeTitle: typeof raw.aeTitle === 'string' ? raw.aeTitle : '',
    ipAddress: typeof raw.ipAddress === 'string' ? raw.ipAddress : '',
    port: typeof raw.port === 'number' ? raw.port : 104,
    status: raw.status || 'Operational',
    isPortable: Boolean(raw.isPortable),
    department: typeof raw.department === 'string' ? raw.department : '',
  } as EquipmentItem;
};

const normalizeList = (list: any): EquipmentItem[] =>
  Array.isArray(list) ? list.map(normalizeEquipment).filter((x): x is EquipmentItem => x !== null) : [];

export interface EquipmentItem {
  id: string;
  name: string;
  modality: string;
  room: string;
  manufacturer: string;
  model: string;
  serialNumber: string;
  aeTitle: string;
  ipAddress: string;
  port: number;
  status: 'Operational' | 'In Use' | 'Maintenance' | 'Calibrating' | 'Offline';
  isPortable: boolean;
  department: string;
  lastServiceDate?: string;
  nextServiceDate?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

const MODALITY_OPTIONS = [
  { id: 'C-Arm', label: 'C-Arm (Fluoroscopy)', icon: '🦾', color: 'border-indigo-500/40 text-indigo-400 bg-indigo-500/10' },
  { id: 'CBCT', label: 'CBCT (Loop-X Neurosurgery 3D)', icon: '🧠', color: 'border-teal-500/40 text-teal-400 bg-teal-500/10' },
  { id: 'X-Ray', label: 'X-Ray (Static & Mobile)', icon: '🩻', color: 'border-amber-500/40 text-amber-400 bg-amber-500/10' },
  { id: 'CT', label: 'CT (Computed Tomography)', icon: '⭕', color: 'border-rose-500/40 text-rose-400 bg-rose-500/10' },
  { id: 'MRI', label: 'MRI (Magnetic Resonance)', icon: '🧲', color: 'border-purple-500/40 text-purple-400 bg-purple-500/10' },
  { id: 'Ultrasound', label: 'Ultrasound & POCUS', icon: '📡', color: 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10' },
  { id: 'BMD', label: 'BMD (Bone Densitometry/DEXA)', icon: '🦴', color: 'border-fuchsia-500/40 text-fuchsia-400 bg-fuchsia-500/10' },
  { id: 'Mammogram', label: 'Mammogram (3D/2D)', icon: '🎗️', color: 'border-pink-500/40 text-pink-400 bg-pink-500/10' },
  { id: 'Fluoroscopy', label: 'Fluoroscopy (GI/Interventional)', icon: '🎥', color: 'border-sky-500/40 text-sky-400 bg-sky-500/10' },
];

export default function EquipmentManagementPage() {
  const { user } = useAuthStore();
  const [equipmentList, setEquipmentList] = useState<EquipmentItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filter & Search states
  const [selectedModality, setSelectedModality] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Modal / Drawer state for adding new machine
  const [isAddDrawerOpen, setIsAddDrawerOpen] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    modality: 'CT',
    room: '',
    manufacturer: '',
    model: '',
    serialNumber: '',
    aeTitle: '',
    ipAddress: '192.168.10.50',
    port: 104,
    status: 'Operational',
    isPortable: false,
    department: 'Diagnostic Radiology',
    notes: '',
  });

  // Tracks whether the initial load has finished, so the backup effect below
  // cannot overwrite stored data before it has been read back.
  const hasLoadedRef = useRef(false);

  const fetchEquipment = async () => {
    try {
      setIsLoading(true);
      const token = getAuthToken();
      const baseUrl = getApiBaseUrl();
      const res = await fetch(`${baseUrl}/equipment`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!res.ok) {
        throw new Error('API fetch failed');
      }

      // Responses are wrapped as { success, message, data } — unwrap before use.
      const data = unwrap(await res.json());
      if (Array.isArray(data)) {
        setEquipmentList(normalizeList(data));
        setErrorMsg(null);
      } else {
        // Unexpected shape: fall back to the local copy rather than wiping the
        // fleet, which is what previously erased every registered machine.
        throw new Error('Unexpected response shape');
      }
    } catch {
      // Local fallback — keep whatever was last stored.
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) setEquipmentList(normalizeList(parsed));
        } catch {
          /* corrupt backup: leave the current list untouched */
        }
      }
    } finally {
      hasLoadedRef.current = true;
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchEquipment();
  }, []);

  // Save to localStorage as a secondary backup.
  // Guarded: this effect also runs on mount with the initial empty array, which
  // used to overwrite the saved fleet with "[]" before the load had a chance to
  // restore it — destroying the backup as well as the server copy.
  useEffect(() => {
    if (!hasLoadedRef.current) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(equipmentList));
  }, [equipmentList]);

  // Modality quick presets for Add Machine form
  const handleModalityChange = (modality: string) => {
    let defaultRoom = 'Main Radiology Bay 1';
    let defaultDept = 'Diagnostic Radiology';
    let isPortableDefault = false;
    let defaultManufacturer = '';
    let defaultModel = '';
    let defaultNotes = '';

    if (modality === 'C-Arm') {
      defaultRoom = 'OR Suite 4 (Surgical)';
      defaultDept = 'Theatre Support';
      isPortableDefault = true;
    } else if (modality === 'CBCT') {
      defaultRoom = 'Neurosurgery OR Suite 1 (Theatre)';
      defaultDept = 'Theatre Support';
      isPortableDefault = true;
      defaultManufacturer = 'Brainlab';
      defaultModel = 'Loop-X Mobile Robotic 3D CBCT';
      defaultNotes = 'Intraoperative 2D/3D cone-beam robotic imaging system for neurosurgery, cranial and spinal navigation.';
    } else if (modality === 'CT') {
      defaultRoom = 'Trauma CT Bay 1';
      defaultDept = 'Emergency Imaging';
    } else if (modality === 'MRI') {
      defaultRoom = 'MRI Suite 3';
    } else if (modality === 'Ultrasound') {
      defaultRoom = 'ED US Bay 2';
      defaultDept = 'Emergency Imaging';
      isPortableDefault = true;
    } else if (modality === 'BMD') {
      defaultRoom = 'Bone Densitometry Rm 110';
    } else if (modality === 'Mammogram') {
      defaultRoom = "Women's Health Imaging Suite";
    } else if (modality === 'Fluoroscopy') {
      defaultRoom = 'Interventional Fluoro Bay 2';
      defaultDept = 'Interventional Radiology';
    }

    setFormData((prev) => ({
      ...prev,
      modality,
      room: prev.room || defaultRoom,
      department: defaultDept,
      isPortable: isPortableDefault,
      manufacturer: prev.manufacturer || defaultManufacturer,
      model: prev.model || defaultModel,
      notes: prev.notes || defaultNotes,
      aeTitle: `${modality.slice(0, 4).toUpperCase()}_${Math.floor(10 + Math.random() * 90)}`,
    }));
  };

  // Open Add modal pre-populated with a specific modality
  const handleOpenAddForModality = (modalityId: string) => {
    handleModalityChange(modalityId);
    setIsAddDrawerOpen(true);
  };

  // Add new machine handler
  const handleAddEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.room.trim()) {
      notify('Please provide machine name and physical room/location.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const token = getAuthToken();
      const baseUrl = getApiBaseUrl();
      const res = await fetch(`${baseUrl}/equipment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(formData),
      });

      let createdItem: EquipmentItem;
      let savedToServer = false;
      if (res.ok) {
        createdItem = normalizeEquipment(unwrap(await res.json())) ?? ({ ...formData, id: `eq-${Date.now()}` } as any);
        savedToServer = true;
      } else {
        // Fallback local create
        createdItem = {
          id: `eq-${Date.now()}`,
          name: formData.name,
          modality: formData.modality,
          room: formData.room,
          manufacturer: formData.manufacturer || 'Standard Clinical Equipment',
          model: formData.model || 'Standard Edition',
          serialNumber: formData.serialNumber || `SN-${formData.modality.slice(0, 3).toUpperCase()}-${Math.floor(10000 + Math.random() * 90000)}`,
          aeTitle: formData.aeTitle || `${formData.modality.slice(0, 4).toUpperCase()}_NEW`,
          ipAddress: formData.ipAddress,
          port: Number(formData.port) || 104,
          status: formData.status as any,
          isPortable: formData.isPortable,
          department: formData.department,
          lastServiceDate: new Date().toISOString(),
          nextServiceDate: new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString(),
          notes: formData.notes,
          createdAt: new Date().toISOString(),
        };
      }

      setEquipmentList((prev) => [createdItem, ...prev]);
      if (savedToServer) {
        notify(`Successfully registered ${createdItem.name} (${createdItem.modality}) to fleet!`, 'success');
      } else {
        // Don't claim a save that didn't happen — it is only in this browser.
        notify(
          `${createdItem.name} saved on this device only — the server could not be reached, so it will not appear elsewhere.`,
          'error',
        );
      }
      setIsAddDrawerOpen(false);
      // Reset form
      setFormData({
        name: '',
        modality: 'CT',
        room: '',
        manufacturer: '',
        model: '',
        serialNumber: '',
        aeTitle: '',
        ipAddress: '192.168.10.50',
        port: 104,
        status: 'Operational',
        isPortable: false,
        department: 'Diagnostic Radiology',
        notes: '',
      });
    } catch {
      notify('Failed to register equipment. Please check connection.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Quick Status Update
  const handleUpdateStatus = async (item: EquipmentItem, newStatus: EquipmentItem['status']) => {
    try {
      const token = getAuthToken();
      const baseUrl = getApiBaseUrl();
      const res = await fetch(`${baseUrl}/equipment/${item.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) throw new Error('Status update rejected by server');

      setEquipmentList((prev) =>
        prev.map((e) => (e.id === item.id ? { ...e, status: newStatus } : e))
      );
      notify(`Updated ${item.name} status to "${newStatus}"`, 'success');
    } catch {
      // Optimistic local update
      setEquipmentList((prev) =>
        prev.map((e) => (e.id === item.id ? { ...e, status: newStatus } : e))
      );
      notify(`Status changed to "${newStatus}" on this device only — not saved to the server.`, 'error');
    }
  };

  // Delete / Remove Single Machine Handler
  const handleRemoveEquipment = async (item: EquipmentItem) => {
    const confirmed = await confirmDialog(
      `Are you sure you want to remove and decommission ${item.name} (${item.modality} - ${item.serialNumber}) from the active hospital imaging fleet?`
    );

    if (!confirmed) return;

    try {
      const token = getAuthToken();
      const baseUrl = getApiBaseUrl();
      const res = await fetch(`${baseUrl}/equipment/${item.id}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Removal rejected by server');

      setEquipmentList((prev) => prev.filter((e) => e.id !== item.id));
      notify(`Machine "${item.name}" has been removed from active inventory.`, 'success');
    } catch {
      // Local fallback removal — say so, rather than implying it was persisted.
      setEquipmentList((prev) => prev.filter((e) => e.id !== item.id));
      notify(`"${item.name}" removed on this device only — the server could not be reached.`, 'error');
    }
  };

  // Clear All Machines Handler
  const handleClearAllEquipment = async () => {
    const confirmed = await confirmDialog(
      'Are you sure you want to remove all machines and scanners from the fleet inventory? This will clear the entire list.'
    );

    if (!confirmed) return;

    try {
      const token = getAuthToken();
      const baseUrl = getApiBaseUrl();
      await fetch(`${baseUrl}/equipment/clear-all`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      setEquipmentList([]);
      localStorage.removeItem(STORAGE_KEY);
      notify('All machines and scanners have been removed from the fleet.', 'success');
    } catch {
      setEquipmentList([]);
      localStorage.removeItem(STORAGE_KEY);
      notify('All machines cleared.', 'success');
    }
  };

  // Filtered Equipment
  const filteredEquipment = useMemo(() => {
    return equipmentList.filter((item) => {
      // Modality filter
      if (selectedModality !== 'ALL' && low(item.modality) !== low(selectedModality)) {
        return false;
      }
      // Status filter
      if (selectedStatus !== 'ALL' && item.status !== selectedStatus) {
        return false;
      }
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = low(item.name).includes(q);
        const matchesRoom = low(item.room).includes(q);
        const matchesSerial = low(item.serialNumber).includes(q);
        const matchesAe = low(item.aeTitle).includes(q);
        const matchesModel = low(item.model).includes(q);
        const matchesModality = low(item.modality).includes(q);
        return matchesName || matchesRoom || matchesSerial || matchesAe || matchesModel || matchesModality;
      }
      return true;
    });
  }, [equipmentList, selectedModality, selectedStatus, searchQuery]);

  // KPI Metrics
  const totalCount = equipmentList.length;
  const operationalCount = equipmentList.filter((e) => e.status === 'Operational').length;
  const inUseCount = equipmentList.filter((e) => e.status === 'In Use').length;
  const maintenanceCount = equipmentList.filter((e) => e.status === 'Maintenance' || e.status === 'Calibrating').length;
  const portableCount = equipmentList.filter((e) => e.isPortable).length;

  return (
    <AuthenticatedLayout>
      <div className="space-y-8 max-w-[1600px] mx-auto pb-16">
        {/* Top Header Banner */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--glass-border)] pb-6">
          <div>
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-2xl bg-hospital-blue/15 border border-hospital-blue/30 text-hospital-blue flex items-center justify-center text-2xl shadow-lg">
                🏥
              </div>
              <div>
                <h1 className="text-2xl md:text-3xl font-black text-[var(--foreground)] tracking-tight">
                  Scanners & Diagnostic Machines
                </h1>
                <p className="text-xs md:text-sm text-[var(--foreground)] opacity-70 mt-0.5">
                  Supervisor & Administrator Hardware Fleet Inventory • Real-time Modality Monitoring
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {equipmentList.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllEquipment}
                className="clay-btn text-rose-400 hover:text-white bg-rose-500/10 hover:bg-rose-600 border border-rose-500/30 px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
                title="Remove All Machines"
              >
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
                <span>Clear All</span>
              </button>
            )}

            <button
              type="button"
              onClick={fetchEquipment}
              className="clay-btn clay-btn-outline px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-all hover:scale-102"
              title="Refresh Fleet Status"
            >
              <svg className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              <span>Sync Fleet</span>
            </button>

            <button
              type="button"
              id="add-machine-btn"
              onClick={() => setIsAddDrawerOpen(true)}
              className="clay-btn clay-btn-primary px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer shadow-lg shadow-hospital-blue/30 transition-all hover:scale-102"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
              </svg>
              <span>Add Scanner / Machine</span>
            </button>
          </div>
        </div>

        {/* 4 KPI Stat Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {/* Card 1: Total Fleet */}
          <div className="clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] border border-[var(--glass-border)] shadow-xl relative overflow-hidden">
            <div className="h-14 w-14 rounded-2xl bg-hospital-blue/15 border border-hospital-blue/30 text-hospital-blue flex items-center justify-center text-2xl shrink-0 shadow-lg">
              🏢
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-wider text-[var(--foreground)] opacity-60">
                Total Fleet Units
              </div>
              <div className="text-3xl font-black text-[var(--foreground)] tracking-tight mt-0.5">
                {totalCount}
              </div>
              <div className="text-[10px] text-[var(--foreground)] opacity-60 mt-1 font-mono">
                {portableCount} Mobile / Portable Units
              </div>
            </div>
          </div>

          {/* Card 2: Operational & Ready */}
          <div className="clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] border border-emerald-500/30 bg-gradient-to-b from-emerald-500/[0.04] to-transparent shadow-xl relative overflow-hidden">
            <div className="h-14 w-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center text-2xl shrink-0 shadow-lg">
              🟢
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-wider text-emerald-400">
                Operational & Ready
              </div>
              <div className="text-3xl font-black text-emerald-300 tracking-tight mt-0.5">
                {operationalCount}
              </div>
              <div className="text-[10px] text-emerald-400/80 mt-1 font-mono">
                Ready for immediate intake
              </div>
            </div>
          </div>

          {/* Card 3: In Use / Scanning */}
          <div className="clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] border border-amber-500/30 bg-gradient-to-b from-amber-500/[0.04] to-transparent shadow-xl relative overflow-hidden">
            <div className="h-14 w-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center text-2xl shrink-0 shadow-lg">
              🟡
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-wider text-amber-400">
                In Use / Active Scan
              </div>
              <div className="text-3xl font-black text-amber-300 tracking-tight mt-0.5">
                {inUseCount}
              </div>
              <div className="text-[10px] text-amber-400/80 mt-1 font-mono">
                Active examination in progress
              </div>
            </div>
          </div>

          {/* Card 4: Under Maintenance */}
          <div className="clay-card p-6 flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] border border-rose-500/30 bg-gradient-to-b from-rose-500/[0.04] to-transparent shadow-xl relative overflow-hidden">
            <div className="h-14 w-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center text-2xl shrink-0 shadow-lg">
              🔧
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-wider text-rose-400">
                Service & Maintenance
              </div>
              <div className="text-3xl font-black text-rose-300 tracking-tight mt-0.5">
                {maintenanceCount}
              </div>
              <div className="text-[10px] text-rose-400/80 mt-1 font-mono">
                QA calibration / Bio-Med hold
              </div>
            </div>
          </div>
        </div>

        {/* Add Machine Drawer / Form Modal */}
        {isAddDrawerOpen && (
          <div className="clay-card p-6 md:p-8 rounded-3xl border-2 border-hospital-blue/40 shadow-2xl space-y-6 relative overflow-hidden bg-gradient-to-b from-hospital-blue/[0.05] to-transparent animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-[var(--glass-border)] pb-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-hospital-blue/20 text-hospital-blue flex items-center justify-center text-xl font-bold">
                  ➕
                </div>
                <div>
                  <h3 className="text-lg font-black text-[var(--foreground)] tracking-tight">
                    Register New Diagnostic Machine / Scanner
                  </h3>
                  <p className="text-xs text-[var(--foreground)] opacity-70">
                    Add imaging hardware to the hospital roster for real-time dispatch and supervisor management
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsAddDrawerOpen(false)}
                className="h-8 w-8 rounded-full bg-[var(--background)]/80 border border-[var(--glass-border)] text-[var(--foreground)] opacity-70 hover:opacity-100 flex items-center justify-center text-sm font-bold cursor-pointer transition-all"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddEquipment} className="space-y-6">
              {/* Modality Selector Pills */}
              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-wider text-[var(--foreground)] opacity-80">
                  Select Modality Type <span className="text-rose-400">*</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                  {MODALITY_OPTIONS.map((m) => {
                    const isSelected = formData.modality === m.id;
                    return (
                      <button
                        type="button"
                        key={m.id}
                        onClick={() => handleModalityChange(m.id)}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                          isSelected
                            ? 'bg-hospital-blue/20 border-hospital-blue text-white shadow-md shadow-hospital-blue/20 scale-[1.02]'
                            : 'bg-[var(--background)]/60 border-[var(--glass-border)] text-[var(--foreground)] opacity-70 hover:opacity-100 hover:border-[var(--foreground)]/40'
                        }`}
                      >
                        <span className="text-lg">{m.icon}</span>
                        <div className="truncate">
                          <div className="text-xs font-black truncate">{m.id}</div>
                          <div className="text-[10px] opacity-60 truncate">{m.label.split('(')[0]}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Core Details Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Machine Name */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--foreground)] opacity-80">
                    Machine / Scanner Name <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Siemens SOMATOM Force Dual-Source CT"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                  />
                </div>

                {/* Physical Room / Location */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--foreground)] opacity-80">
                    Physical Room / Bay Location <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. ED Trauma Bay Suite 1"
                    value={formData.room}
                    onChange={(e) => setFormData({ ...formData, room: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                  />
                </div>

                {/* Department Assignment */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--foreground)] opacity-80">
                    Department Assignment
                  </label>
                  <select
                    value={formData.department}
                    onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                  >
                    <option value="Diagnostic Radiology">Diagnostic Radiology</option>
                    <option value="Emergency Imaging">Emergency Imaging</option>
                    <option value="Theatre Support">Theatre Support / Surgical</option>
                    <option value="Interventional Radiology">Interventional Radiology</option>
                    <option value="Women's Health Imaging">Women's Health Imaging</option>
                  </select>
                </div>
              </div>

              {/* Technical Specifications Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Manufacturer */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--foreground)] opacity-80">
                    Manufacturer
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Siemens, GE, Philips, Hologic, Canon"
                    value={formData.manufacturer}
                    onChange={(e) => setFormData({ ...formData, manufacturer: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                  />
                </div>

                {/* Model */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--foreground)] opacity-80">
                    Model Edition
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Revolution EVO, Artis zee, Selenia 3D"
                    value={formData.model}
                    onChange={(e) => setFormData({ ...formData, model: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                  />
                </div>

                {/* Serial Number */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--foreground)] opacity-80">
                    Serial Number / Asset Tag
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. SN-RAD-98231"
                    value={formData.serialNumber}
                    onChange={(e) => setFormData({ ...formData, serialNumber: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue font-mono"
                  />
                </div>

                {/* Initial Status */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--foreground)] opacity-80">
                    Initial Status
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                  >
                    <option value="Operational">Operational / Ready</option>
                    <option value="In Use">In Use / Active Scan</option>
                    <option value="Maintenance">Under Maintenance</option>
                    <option value="Calibrating">Calibrating</option>
                    <option value="Offline">Offline / Standby</option>
                  </select>
                </div>
              </div>

              {/* DICOM & Mobility Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
                {/* AE Title */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--foreground)] opacity-80">
                    DICOM AE Title
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. CT_TRAUMA_01"
                    value={formData.aeTitle}
                    onChange={(e) => setFormData({ ...formData, aeTitle: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue font-mono"
                  />
                </div>

                {/* DICOM IP */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--foreground)] opacity-80">
                    Network IP / Port
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="192.168.10.50"
                      value={formData.ipAddress}
                      onChange={(e) => setFormData({ ...formData, ipAddress: e.target.value })}
                      className="w-2/3 px-3 py-2.5 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-xs text-[var(--foreground)] font-mono"
                    />
                    <input
                      type="number"
                      placeholder="104"
                      value={formData.port}
                      onChange={(e) => setFormData({ ...formData, port: Number(e.target.value) })}
                      className="w-1/3 px-3 py-2.5 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-xs text-[var(--foreground)] font-mono"
                    />
                  </div>
                </div>

                {/* Mobile / Portable Unit Toggle */}
                <div className="pt-4 flex items-center gap-3">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={formData.isPortable}
                      onChange={(e) => setFormData({ ...formData, isPortable: e.target.checked })}
                      className="h-4 w-4 rounded border-gray-400 text-hospital-blue focus:ring-hospital-blue cursor-pointer"
                    />
                    <span className="text-xs font-bold text-[var(--foreground)]">
                      Mobile / Portable Unit (Bedside / Ward / OR)
                    </span>
                  </label>
                </div>
              </div>

              {/* Notes */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[var(--foreground)] opacity-80">
                  Engineering & Clinical Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Equipped with pediatric low-dose protocols and emergency cardiac gating package."
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--glass-border)]">
                <button
                  type="button"
                  onClick={() => setIsAddDrawerOpen(false)}
                  className="clay-btn clay-btn-outline px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="clay-btn clay-btn-primary px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer shadow-lg shadow-hospital-blue/30"
                >
                  {isSubmitting ? 'Registering...' : 'Save & Register Scanner'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Filter Toolbar & Search (Visible when machines exist) */}
        {equipmentList.length > 0 && (
          <div className="clay-card p-5 rounded-2xl border border-[var(--glass-border)] shadow-xl space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              {/* Modality Filter Pills */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 max-w-full">
                <button
                  type="button"
                  onClick={() => setSelectedModality('ALL')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                    selectedModality === 'ALL'
                      ? 'bg-hospital-blue text-white shadow-md shadow-hospital-blue/30'
                      : 'bg-[var(--background)]/70 text-[var(--foreground)] opacity-70 hover:opacity-100 border border-[var(--glass-border)]'
                  }`}
                >
                  All Modalities ({equipmentList.length})
                </button>

                {MODALITY_OPTIONS.map((m) => {
                  const count = equipmentList.filter((e) => low(e.modality) === low(m.id)).length;
                  const isSelected = low(selectedModality) === low(m.id);
                  return (
                    <button
                      type="button"
                      key={m.id}
                      onClick={() => setSelectedModality(m.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1.5 ${
                        isSelected
                          ? 'bg-hospital-blue text-white shadow-md shadow-hospital-blue/30'
                          : 'bg-[var(--background)]/70 text-[var(--foreground)] opacity-70 hover:opacity-100 border border-[var(--glass-border)]'
                      }`}
                    >
                      <span>{m.icon}</span>
                      <span>{m.id}</span>
                      <span className="opacity-70 font-mono text-[10px]">({count})</span>
                    </button>
                  );
                })}
              </div>

              {/* Status Filter & Search */}
              <div className="flex items-center gap-3 shrink-0">
                <select
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-[var(--background)]/70 border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="Operational">Operational 🟢</option>
                  <option value="In Use">In Use 🟡</option>
                  <option value="Maintenance">Maintenance 🔧</option>
                  <option value="Calibrating">Calibrating ⚙️</option>
                  <option value="Offline">Offline ⚪</option>
                </select>

                <div className="relative w-full sm:w-64">
                  <input
                    type="text"
                    placeholder="Search scanners, rooms, AE titles..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-8 pr-3 py-2 rounded-xl bg-[var(--background)]/70 border border-[var(--glass-border)] text-xs text-[var(--foreground)] focus:outline-none focus:border-hospital-blue w-full shadow-inner"
                  />
                  <svg className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--foreground)] opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Empty Fleet State or Filtered Empty State */}
        {equipmentList.length === 0 ? (
          <div className="clay-card p-12 text-center rounded-3xl border border-[var(--glass-border)] space-y-6 bg-gradient-to-b from-[var(--glass-bg)] to-transparent">
            <div className="h-20 w-20 rounded-3xl bg-hospital-blue/10 border border-hospital-blue/20 text-hospital-blue flex items-center justify-center text-4xl mx-auto shadow-xl">
              🏥
            </div>
            <div className="space-y-2 max-w-lg mx-auto">
              <h3 className="text-xl font-black text-[var(--foreground)] tracking-tight">
                No Machines or Scanners in Fleet
              </h3>
              <p className="text-xs text-[var(--foreground)] opacity-70 leading-relaxed">
                The hardware registry is currently empty. You can register machines and scanners (C-Arm, CBCT, X-Ray, CT, MRI, Ultrasound, BMD, Mammogram, Fluoroscopy) for your hospital.
              </p>
            </div>

            {/* Quick Modality Registration Presets */}
            <div className="space-y-3 pt-2">
              <div className="text-[11px] font-black uppercase tracking-wider text-[var(--foreground)] opacity-60">
                Click a Modality to Register a New Machine:
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 max-w-2xl mx-auto">
                {MODALITY_OPTIONS.map((m) => (
                  <button
                    type="button"
                    key={m.id}
                    onClick={() => handleOpenAddForModality(m.id)}
                    className="px-3.5 py-2 rounded-xl bg-[var(--background)]/80 border border-[var(--glass-border)] hover:border-hospital-blue hover:scale-105 text-xs font-bold text-[var(--foreground)] flex items-center gap-2 cursor-pointer transition-all shadow-md"
                  >
                    <span>{m.icon}</span>
                    <span>+ Add {m.id}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setIsAddDrawerOpen(true)}
                className="clay-btn clay-btn-primary px-6 py-3 rounded-2xl text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 shadow-xl shadow-hospital-blue/30 cursor-pointer hover:scale-105 transition-all"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                </svg>
                <span>Add Scanner / Machine</span>
              </button>
            </div>
          </div>
        ) : filteredEquipment.length === 0 ? (
          <div className="clay-card p-12 text-center rounded-3xl border border-[var(--glass-border)] space-y-3">
            <div className="text-4xl">🔍</div>
            <h3 className="text-base font-bold text-[var(--foreground)]">No Scanners Found</h3>
            <p className="text-xs text-[var(--foreground)] opacity-60 max-w-md mx-auto">
              No imaging machines match the selected filter criteria ({selectedModality !== 'ALL' ? selectedModality : 'All Modalities'}). Try adjusting the search query or resetting filters.
            </p>
            <button
              type="button"
              onClick={() => { setSelectedModality('ALL'); setSelectedStatus('ALL'); setSearchQuery(''); }}
              className="clay-btn clay-btn-outline px-4 py-2 rounded-xl text-xs font-bold cursor-pointer inline-block mt-2"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {filteredEquipment.map((item) => {
              const modalityConfig = MODALITY_OPTIONS.find(
                (m) => low(m.id) === low(item.modality)
              ) || { icon: '🏥', color: 'border-slate-500/40 text-slate-400 bg-slate-500/10' };

              const isOperational = item.status === 'Operational';
              const isInUse = item.status === 'In Use';
              const isMaintenance = item.status === 'Maintenance' || item.status === 'Calibrating';

              return (
                <div
                  key={item.id}
                  className={`clay-card p-6 rounded-2xl border transition-all duration-300 hover:scale-[1.015] shadow-xl relative overflow-hidden flex flex-col justify-between ${
                    isOperational
                      ? 'border-emerald-500/30 bg-gradient-to-b from-emerald-500/[0.03] to-transparent'
                      : isInUse
                      ? 'border-amber-500/30 bg-gradient-to-b from-amber-500/[0.03] to-transparent'
                      : 'border-rose-500/30 bg-gradient-to-b from-rose-500/[0.03] to-transparent'
                  }`}
                >
                  <div className="space-y-4">
                    {/* Header with Modality Icon & Status Pill */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`h-12 w-12 rounded-2xl flex items-center justify-center text-xl shrink-0 border shadow-lg ${modalityConfig.color}`}
                        >
                          {modalityConfig.icon}
                        </div>
                        <div>
                          <h3 className="text-sm font-black text-[var(--foreground)] tracking-tight leading-snug">
                            {item.name}
                          </h3>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-white/10 text-[var(--foreground)] border border-[var(--glass-border)]">
                              {item.modality}
                            </span>
                            {item.isPortable && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400 border border-sky-500/30 flex items-center gap-1">
                                <span>🛞</span> Mobile Unit
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Status Badge */}
                      {isOperational ? (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1.5 shrink-0 shadow-sm">
                          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                          OPERATIONAL
                        </span>
                      ) : isInUse ? (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1.5 shrink-0 shadow-sm">
                          <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping" />
                          IN USE
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-500/20 text-rose-300 border border-rose-500/40 flex items-center gap-1.5 shrink-0 shadow-sm">
                          <span className="h-2 w-2 rounded-full bg-rose-400" />
                          {item.status.toUpperCase()}
                        </span>
                      )}
                    </div>

                    {/* Room & Department Location */}
                    <div className="p-3 rounded-xl bg-[var(--background)]/70 border border-[var(--glass-border)] space-y-1.5 text-xs">
                      <div className="flex items-center justify-between text-[var(--foreground)]">
                        <span className="opacity-70">Location / Bay:</span>
                        <span className="font-bold flex items-center gap-1">
                          <span>📍</span> {item.room}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[var(--foreground)]">
                        <span className="opacity-70">Department:</span>
                        <span className="font-semibold text-hospital-blue">{item.department}</span>
                      </div>
                    </div>

                    {/* Technical Specs Inset */}
                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between text-[11px] font-mono text-[var(--foreground)] opacity-80">
                        <span>Model & Mfr:</span>
                        <span className="font-semibold truncate max-w-[200px]">
                          {item.manufacturer} {item.model}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono text-[var(--foreground)] opacity-80">
                        <span>Serial Number:</span>
                        <span className="font-bold text-sky-400">{item.serialNumber}</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono text-[var(--foreground)] opacity-80">
                        <span>AE Title:</span>
                        <span className="font-bold text-emerald-400">{item.aeTitle}</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono text-[var(--foreground)] opacity-80">
                        <span>Network IP:</span>
                        <span>{item.ipAddress}:{item.port}</span>
                      </div>
                    </div>

                    {/* Clinical Notes */}
                    {item.notes && (
                      <p className="text-[11px] text-[var(--foreground)] opacity-70 italic line-clamp-2 bg-white/5 p-2 rounded-lg border border-[var(--glass-border)]">
                        &quot;{item.notes}&quot;
                      </p>
                    )}
                  </div>

                  {/* Actions & Status Switcher Footer */}
                  <div className="pt-4 mt-4 border-t border-[var(--glass-border)] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-[var(--foreground)] opacity-60">
                        Change Status:
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(item, 'Operational')}
                          className={`px-2 py-1 rounded text-[10px] font-black transition-all cursor-pointer ${
                            item.status === 'Operational'
                              ? 'bg-emerald-500 text-white shadow-sm'
                              : 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                          }`}
                          title="Set Operational"
                        >
                          Ready
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(item, 'In Use')}
                          className={`px-2 py-1 rounded text-[10px] font-black transition-all cursor-pointer ${
                            item.status === 'In Use'
                              ? 'bg-amber-500 text-white shadow-sm'
                              : 'bg-amber-500/10 text-amber-400 hover:bg-amber-500/20'
                          }`}
                          title="Set In Use"
                        >
                          In Use
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(item, 'Maintenance')}
                          className={`px-2 py-1 rounded text-[10px] font-black transition-all cursor-pointer ${
                            item.status === 'Maintenance'
                              ? 'bg-rose-500 text-white shadow-sm'
                              : 'bg-rose-500/10 text-rose-400 hover:bg-rose-500/20'
                          }`}
                          title="Set Maintenance"
                        >
                          Maint
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveEquipment(item)}
                      className="w-full py-2 px-3 rounded-xl text-xs font-bold text-rose-400 hover:text-white bg-rose-500/10 hover:bg-rose-600 border border-rose-500/30 transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                      <span>Decommission / Remove</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AuthenticatedLayout>
  );
}
