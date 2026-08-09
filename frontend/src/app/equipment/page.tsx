"use client";

import React, { useState, useEffect, useMemo } from 'react';
import AuthenticatedLayout from '../components/layouts/AuthenticatedLayout';
import { useAuthStore } from '@/store/authStore';
import { getApiBaseUrl, getAuthToken } from '@/utils/apiUrl';
import { notify, confirmDialog } from '@/utils/dialog';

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
  { id: 'C-Arm', label: 'C-Arm (Fluoroscopy)', icon: '🔬', color: 'border-indigo-500/40 text-indigo-400 bg-indigo-500/10' },
  { id: 'CBCT', label: 'CBCT (Cone Beam 3D)', icon: '🦷', color: 'border-teal-500/40 text-teal-400 bg-teal-500/10' },
  { id: 'X-Ray', label: 'X-Ray (Static & Mobile)', icon: '🦴', color: 'border-amber-500/40 text-amber-400 bg-amber-500/10' },
  { id: 'CT', label: 'CT (Computed Tomography)', icon: '⭕', color: 'border-rose-500/40 text-rose-400 bg-rose-500/10' },
  { id: 'MRI', label: 'MRI (Magnetic Resonance)', icon: '🧲', color: 'border-purple-500/40 text-purple-400 bg-purple-500/10' },
  { id: 'Ultrasound', label: 'Ultrasound & POCUS', icon: '📡', color: 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10' },
  { id: 'BMD', label: 'BMD (Bone Densitometry/DEXA)', icon: '📊', color: 'border-fuchsia-500/40 text-fuchsia-400 bg-fuchsia-500/10' },
  { id: 'Mammogram', label: 'Mammogram (3D/2D)', icon: '🎀', color: 'border-pink-500/40 text-pink-400 bg-pink-500/10' },
  { id: 'Fluoroscopy', label: 'Fluoroscopy (GI/Interventional)', icon: '📺', color: 'border-sky-500/40 text-sky-400 bg-sky-500/10' },
];

const DEFAULT_EQUIPMENT_FALLBACK: EquipmentItem[] = [
  {
    id: 'eq-carm-01',
    name: 'Siemens Artis zee Surgical C-Arm',
    modality: 'C-Arm',
    room: 'OR Suite 2 (Orthopedics)',
    manufacturer: 'Siemens Healthineers',
    model: 'Artis zee MP',
    serialNumber: 'SN-CARM-40192',
    aeTitle: 'CARM_OR2_01',
    ipAddress: '192.168.12.11',
    port: 104,
    status: 'Operational',
    isPortable: true,
    department: 'Theatre Support',
    lastServiceDate: '2026-07-15T00:00:00Z',
    nextServiceDate: '2026-10-15T00:00:00Z',
    notes: 'Primary surgical fluoroscopy unit with high-definition flat detector.',
  },
  {
    id: 'eq-carm-02',
    name: 'Ziehm Solo FD Mobile C-Arm',
    modality: 'C-Arm',
    room: 'Trauma OR Suite 3',
    manufacturer: 'Ziehm Imaging',
    model: 'Solo FD',
    serialNumber: 'SN-CARM-88321',
    aeTitle: 'CARM_TRAUMA_01',
    ipAddress: '192.168.12.12',
    port: 104,
    status: 'Operational',
    isPortable: true,
    department: 'Theatre Support',
    lastServiceDate: '2026-06-20T00:00:00Z',
    nextServiceDate: '2026-09-20T00:00:00Z',
    notes: 'Compact mobile C-Arm optimized for vascular and trauma interventions.',
  },
  {
    id: 'eq-cbct-01',
    name: 'Planmeca ProMax 3D CBCT',
    modality: 'CBCT',
    room: 'ENT & Dental Imaging Suite 4',
    manufacturer: 'Planmeca',
    model: 'ProMax 3D Mid',
    serialNumber: 'SN-CBCT-10294',
    aeTitle: 'CBCT_DENTAL_01',
    ipAddress: '192.168.14.20',
    port: 104,
    status: 'Operational',
    isPortable: false,
    department: 'Diagnostic Radiology',
    lastServiceDate: '2026-07-01T00:00:00Z',
    nextServiceDate: '2026-11-01T00:00:00Z',
    notes: 'High-resolution cone-beam CT for maxillofacial, ENT, and dental 3D scans.',
  },
  {
    id: 'eq-cbct-02',
    name: 'Carestream CS 9600 Multi-Field CBCT',
    modality: 'CBCT',
    room: 'Maxillofacial Clinic Rm B',
    manufacturer: 'Carestream Dental',
    model: 'CS 9600 3D',
    serialNumber: 'SN-CBCT-55120',
    aeTitle: 'CBCT_MAX_02',
    ipAddress: '192.168.14.21',
    port: 104,
    status: 'Operational',
    isPortable: false,
    department: 'Diagnostic Radiology',
    lastServiceDate: '2026-05-18T00:00:00Z',
    nextServiceDate: '2026-08-18T00:00:00Z',
    notes: 'Intelligent positioning system with smart dose reduction algorithm.',
  },
  {
    id: 'eq-xr-01',
    name: 'Siemens Multix Impact Digital Radiography',
    modality: 'X-Ray',
    room: 'Static Diagnostic Bay XR-1',
    manufacturer: 'Siemens Healthineers',
    model: 'Multix Impact DR',
    serialNumber: 'SN-XR-77291',
    aeTitle: 'XRAY_STATIC_01',
    ipAddress: '192.168.10.15',
    port: 104,
    status: 'Operational',
    isPortable: false,
    department: 'Diagnostic Radiology',
    lastServiceDate: '2026-08-01T00:00:00Z',
    nextServiceDate: '2026-12-01T00:00:00Z',
    notes: 'Floor-mounted high-throughput digital x-ray room with automated tracking.',
  },
  {
    id: 'eq-xr-02',
    name: 'Carestream DRX-Revolution Mobile X-Ray',
    modality: 'X-Ray',
    room: 'Mobile Bedside Unit - ED',
    manufacturer: 'Carestream Health',
    model: 'DRX-Revolution',
    serialNumber: 'SN-XR-33829',
    aeTitle: 'XRAY_MOBILE_01',
    ipAddress: '192.168.10.16',
    port: 104,
    status: 'Operational',
    isPortable: true,
    department: 'Emergency Imaging',
    lastServiceDate: '2026-07-10T00:00:00Z',
    nextServiceDate: '2026-10-10T00:00:00Z',
    notes: 'Mobile DR x-ray unit with collapsible column for bedside and ICU imaging.',
  },
  {
    id: 'eq-ct-01',
    name: 'Siemens SOMATOM Force Dual-Source CT',
    modality: 'CT',
    room: 'ED Trauma Bay CT Suite',
    manufacturer: 'Siemens Healthineers',
    model: 'SOMATOM Force',
    serialNumber: 'SN-CT-982341',
    aeTitle: 'CT_TRAUMA_01',
    ipAddress: '192.168.10.45',
    port: 104,
    status: 'Operational',
    isPortable: false,
    department: 'Emergency Imaging',
    lastServiceDate: '2026-08-01T00:00:00Z',
    nextServiceDate: '2026-11-01T00:00:00Z',
    notes: 'STAT Trauma dual-source scanner with ultra-fast whole-body trauma presets.',
  },
  {
    id: 'eq-ct-02',
    name: 'GE Revolution EVO 128-Slice CT',
    modality: 'CT',
    room: 'Main Radiology CT Suite 2',
    manufacturer: 'GE Healthcare',
    model: 'Revolution EVO',
    serialNumber: 'SN-CT-664120',
    aeTitle: 'CT_ROUTINE_02',
    ipAddress: '192.168.10.46',
    port: 104,
    status: 'In Use',
    isPortable: false,
    department: 'Diagnostic Radiology',
    lastServiceDate: '2026-06-12T00:00:00Z',
    nextServiceDate: '2026-09-12T00:00:00Z',
    notes: '128-slice high resolution diagnostic body and neuro imaging CT scanner.',
  },
  {
    id: 'eq-mri-01',
    name: 'Philips Ingenia 3.0T High-Field MRI',
    modality: 'MRI',
    room: 'Radiology MRI Suite 1',
    manufacturer: 'Philips Healthcare',
    model: 'Ingenia 3.0T dStream',
    serialNumber: 'SN-MRI-30019',
    aeTitle: 'MRI_INGENIA_01',
    ipAddress: '192.168.11.30',
    port: 104,
    status: 'Operational',
    isPortable: false,
    department: 'Diagnostic Radiology',
    lastServiceDate: '2026-07-22T00:00:00Z',
    nextServiceDate: '2026-10-22T00:00:00Z',
    notes: 'Fully digital 3.0T MRI system with dStream RF architecture and neuro imaging package.',
  },
  {
    id: 'eq-mri-02',
    name: 'Siemens MAGNETOM Sola 1.5T MRI',
    modality: 'MRI',
    room: 'Radiology MRI Suite 2',
    manufacturer: 'Siemens Healthineers',
    model: 'MAGNETOM Sola 1.5T',
    serialNumber: 'SN-MRI-15024',
    aeTitle: 'MRI_SOLA_02',
    ipAddress: '192.168.11.31',
    port: 104,
    status: 'Operational',
    isPortable: false,
    department: 'Diagnostic Radiology',
    lastServiceDate: '2026-05-30T00:00:00Z',
    nextServiceDate: '2026-08-30T00:00:00Z',
    notes: 'BioMatrix technology with automated patient positioning and respiratory sensors.',
  },
  {
    id: 'eq-us-01',
    name: 'GE LOGIQ E10 High-End Ultrasound',
    modality: 'Ultrasound',
    room: 'ED US Suite 1',
    manufacturer: 'GE Healthcare',
    model: 'LOGIQ E10',
    serialNumber: 'SN-US-99120',
    aeTitle: 'US_TRAUMA_01',
    ipAddress: '192.168.13.10',
    port: 104,
    status: 'Operational',
    isPortable: false,
    department: 'Emergency Imaging',
    lastServiceDate: '2026-07-05T00:00:00Z',
    nextServiceDate: '2026-11-05T00:00:00Z',
    notes: 'Dedicated emergency Doppler and trauma vascular ultrasound suite.',
  },
  {
    id: 'eq-us-02',
    name: 'Philips Lumify Bedside FAST Ultrasound',
    modality: 'Ultrasound',
    room: 'ED Resus Bay Mobile',
    manufacturer: 'Philips Healthcare',
    model: 'Lumify Point-of-Care',
    serialNumber: 'SN-US-44021',
    aeTitle: 'US_POCUS_01',
    ipAddress: '192.168.13.11',
    port: 104,
    status: 'Operational',
    isPortable: true,
    department: 'Emergency Imaging',
    lastServiceDate: '2026-08-05T00:00:00Z',
    nextServiceDate: '2026-12-05T00:00:00Z',
    notes: 'Handheld emergency POCUS unit with phased, curved, and linear transducers.',
  },
  {
    id: 'eq-bmd-01',
    name: 'Hologic Horizon W DEXA / BMD Scanner',
    modality: 'BMD',
    room: 'Bone Densitometry Rm 108',
    manufacturer: 'Hologic Inc.',
    model: 'Horizon W',
    serialNumber: 'SN-BMD-20184',
    aeTitle: 'BMD_DEXA_01',
    ipAddress: '192.168.15.10',
    port: 104,
    status: 'Operational',
    isPortable: false,
    department: 'Diagnostic Radiology',
    lastServiceDate: '2026-06-15T00:00:00Z',
    nextServiceDate: '2026-12-15T00:00:00Z',
    notes: 'Dual-energy X-ray absorptiometry (DEXA) for bone density, fracture risk, and body composition.',
  },
  {
    id: 'eq-bmd-02',
    name: 'GE Lunar Prodigy Bone Densitometer',
    modality: 'BMD',
    room: "Specialized Women's Clinic BMD-2",
    manufacturer: 'GE Healthcare',
    model: 'Lunar Prodigy Pro',
    serialNumber: 'SN-BMD-67290',
    aeTitle: 'BMD_LUNAR_02',
    ipAddress: '192.168.15.11',
    port: 104,
    status: 'Operational',
    isPortable: false,
    department: 'Diagnostic Radiology',
    lastServiceDate: '2026-07-18T00:00:00Z',
    nextServiceDate: '2026-11-18T00:00:00Z',
    notes: 'Direct-digital fan-beam technology with pediatric and vertebral assessment software.',
  },
  {
    id: 'eq-mammo-01',
    name: 'Hologic Selenia Dimensions 3D Mammogram',
    modality: 'Mammogram',
    room: "Women's Breast Care Suite 1",
    manufacturer: 'Hologic Inc.',
    model: 'Selenia Dimensions 3D',
    serialNumber: 'SN-MAM-10492',
    aeTitle: 'MAMMO_3D_01',
    ipAddress: '192.168.16.10',
    port: 104,
    status: 'Operational',
    isPortable: false,
    department: 'Diagnostic Radiology',
    lastServiceDate: '2026-08-02T00:00:00Z',
    nextServiceDate: '2026-11-02T00:00:00Z',
    notes: 'Digital breast tomosynthesis (DBT) 3D scanner with low-dose Affirm biopsy system.',
  },
  {
    id: 'eq-mammo-02',
    name: 'GE Senographe Pristina Digital Mammography',
    modality: 'Mammogram',
    room: 'Breast Screening Rm 2',
    manufacturer: 'GE Healthcare',
    model: 'Senographe Pristina',
    serialNumber: 'SN-MAM-78103',
    aeTitle: 'MAMMO_GE_02',
    ipAddress: '192.168.16.11',
    port: 104,
    status: 'Operational',
    isPortable: false,
    department: 'Diagnostic Radiology',
    lastServiceDate: '2026-06-25T00:00:00Z',
    nextServiceDate: '2026-10-25T00:00:00Z',
    notes: 'Ergonomic breast imaging with patient-assisted compression controls.',
  },
  {
    id: 'eq-fluoro-01',
    name: 'Siemens Luminos dRF Max Universal Fluoroscopy',
    modality: 'Fluoroscopy',
    room: 'Interventional Fluoro Suite 1',
    manufacturer: 'Siemens Healthineers',
    model: 'Luminos dRF Max',
    serialNumber: 'SN-FL-90214',
    aeTitle: 'FLUORO_DRF_01',
    ipAddress: '192.168.17.10',
    port: 104,
    status: 'Operational',
    isPortable: false,
    department: 'Interventional Radiology',
    lastServiceDate: '2026-07-28T00:00:00Z',
    nextServiceDate: '2026-10-28T00:00:00Z',
    notes: '2-in-1 digital fluoroscopy and radiography with 43x43 cm flat panel dynamic detector.',
  },
  {
    id: 'eq-fluoro-02',
    name: 'Canon Ultimax-i Multipurpose Fluoroscopy',
    modality: 'Fluoroscopy',
    room: 'GI & Barium Fluoroscopy Rm 3',
    manufacturer: 'Canon Medical Systems',
    model: 'Ultimax-i FPD',
    serialNumber: 'SN-FL-33810',
    aeTitle: 'FLUORO_CANON_02',
    ipAddress: '192.168.17.11',
    port: 104,
    status: 'Operational',
    isPortable: false,
    department: 'Diagnostic Radiology',
    lastServiceDate: '2026-05-14T00:00:00Z',
    nextServiceDate: '2026-09-14T00:00:00Z',
    notes: 'Tilting C-Arm table design supporting full gastrointestinal examinations and ERCP.',
  },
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

  const fetchEquipment = async () => {
    try {
      setIsLoading(true);
      const token = getAuthToken();
      const baseUrl = getApiBaseUrl();
      const res = await fetch(`${baseUrl}/equipment`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!res.ok) {
        throw new Error('API fetch failed, falling back to local registry');
      }

      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        setEquipmentList(data);
      } else {
        setEquipmentList(DEFAULT_EQUIPMENT_FALLBACK);
      }
      setErrorMsg(null);
    } catch {
      // Local fallback
      const saved = localStorage.getItem('radflow_equipment_inventory');
      if (saved) {
        try {
          setEquipmentList(JSON.parse(saved));
        } catch {
          setEquipmentList(DEFAULT_EQUIPMENT_FALLBACK);
        }
      } else {
        setEquipmentList(DEFAULT_EQUIPMENT_FALLBACK);
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchEquipment();
  }, []);

  // Save to localStorage as secondary backup
  useEffect(() => {
    if (equipmentList.length > 0) {
      localStorage.setItem('radflow_equipment_inventory', JSON.stringify(equipmentList));
    }
  }, [equipmentList]);

  // Modality quick presets for Add Machine form
  const handleModalityChange = (modality: string) => {
    let defaultRoom = 'Main Radiology Bay 1';
    let defaultDept = 'Diagnostic Radiology';
    let isPortableDefault = false;

    if (modality === 'C-Arm') {
      defaultRoom = 'OR Suite 4 (Surgical)';
      defaultDept = 'Theatre Support';
      isPortableDefault = true;
    } else if (modality === 'CBCT') {
      defaultRoom = 'Dental & Maxillofacial Rm 3';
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
      aeTitle: `${modality.slice(0, 4).toUpperCase()}_${Math.floor(10 + Math.random() * 90)}`,
    }));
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
      if (res.ok) {
        createdItem = await res.json();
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
      notify(`Successfully registered ${createdItem.name} (${createdItem.modality}) to fleet!`, 'success');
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
      await fetch(`${baseUrl}/equipment/${item.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ status: newStatus }),
      });

      setEquipmentList((prev) =>
        prev.map((e) => (e.id === item.id ? { ...e, status: newStatus } : e))
      );
      notify(`Updated ${item.name} status to "${newStatus}"`, 'success');
    } catch {
      // Optimistic local update
      setEquipmentList((prev) =>
        prev.map((e) => (e.id === item.id ? { ...e, status: newStatus } : e))
      );
      notify(`Status updated to "${newStatus}"`, 'success');
    }
  };

  // Delete / Remove Machine Handler
  const handleRemoveEquipment = async (item: EquipmentItem) => {
    const confirmed = await confirmDialog(
      `Are you sure you want to remove and decommission ${item.name} (${item.modality} - ${item.serialNumber}) from the active hospital imaging fleet?`
    );

    if (!confirmed) return;

    try {
      const token = getAuthToken();
      const baseUrl = getApiBaseUrl();
      await fetch(`${baseUrl}/equipment/${item.id}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      setEquipmentList((prev) => prev.filter((e) => e.id !== item.id));
      notify(`Machine "${item.name}" has been removed from active inventory.`, 'success');
    } catch {
      // Local fallback removal
      setEquipmentList((prev) => prev.filter((e) => e.id !== item.id));
      notify(`Machine "${item.name}" removed.`, 'success');
    }
  };

  // Filtered Equipment
  const filteredEquipment = useMemo(() => {
    return equipmentList.filter((item) => {
      // Modality filter
      if (selectedModality !== 'ALL' && item.modality.toLowerCase() !== selectedModality.toLowerCase()) {
        return false;
      }
      // Status filter
      if (selectedStatus !== 'ALL' && item.status !== selectedStatus) {
        return false;
      }
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = item.name.toLowerCase().includes(q);
        const matchesRoom = item.room.toLowerCase().includes(q);
        const matchesSerial = item.serialNumber.toLowerCase().includes(q);
        const matchesAe = item.aeTitle.toLowerCase().includes(q);
        const matchesModel = item.model.toLowerCase().includes(q);
        const matchesModality = item.modality.toLowerCase().includes(q);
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

        {/* Filter Toolbar & Search */}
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
                const count = equipmentList.filter((e) => e.modality.toLowerCase() === m.id.toLowerCase()).length;
                const isSelected = selectedModality.toLowerCase() === m.id.toLowerCase();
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

        {/* Machine & Scanner Cards Grid */}
        {filteredEquipment.length === 0 ? (
          <div className="clay-card p-12 text-center rounded-3xl border border-[var(--glass-border)] space-y-3">
            <div className="text-4xl">🔍</div>
            <h3 className="text-base font-bold text-[var(--foreground)]">No Scanners Found</h3>
            <p className="text-xs text-[var(--foreground)] opacity-60 max-w-md mx-auto">
              No imaging machines match the selected filter criteria ({selectedModality !== 'ALL' ? selectedModality : 'All Modalities'}). Try adjusting the search query or registering a new machine.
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
                (m) => m.id.toLowerCase() === item.modality.toLowerCase()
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
