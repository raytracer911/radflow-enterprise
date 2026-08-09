import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateEquipmentDto, UpdateEquipmentDto } from './equipment.dto';
import { randomUUID } from 'crypto';

export interface EquipmentRecord {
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
  createdAt: string;
  updatedAt: string;
}

const DEFAULT_EQUIPMENT: EquipmentRecord[] = [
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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
    notes: 'STAT Trauma dual-source scanner with ultra-fast whole-body pediatric/adult trauma presets.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

@Injectable()
export class EquipmentService {
  private memoryEquipment: EquipmentRecord[] = [...DEFAULT_EQUIPMENT];

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private async loadFromConfig(): Promise<EquipmentRecord[]> {
    try {
      const config = await this.prisma.systemConfig.findUnique({
        where: { key: 'hospital_equipment_inventory' },
      });
      if (config?.value) {
        const parsed = JSON.parse(config.value);
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.memoryEquipment = parsed;
          return parsed;
        }
      }
    } catch {
      // fallback to memory
    }
    return this.memoryEquipment;
  }

  private async saveToConfig(): Promise<void> {
    try {
      await this.prisma.systemConfig.upsert({
        where: { key: 'hospital_equipment_inventory' },
        create: {
          key: 'hospital_equipment_inventory',
          value: JSON.stringify(this.memoryEquipment),
        },
        update: {
          value: JSON.stringify(this.memoryEquipment),
        },
      });
    } catch {
      // memory persist is fine
    }
  }

  async getAll(): Promise<EquipmentRecord[]> {
    return this.loadFromConfig();
  }

  async getById(id: string): Promise<EquipmentRecord> {
    const list = await this.loadFromConfig();
    const item = list.find((e) => e.id === id);
    if (!item) {
      throw new NotFoundException(`Equipment with ID "${id}" was not found.`);
    }
    return item;
  }

  async create(actorId: string, dto: CreateEquipmentDto): Promise<EquipmentRecord> {
    await this.loadFromConfig();

    const now = new Date().toISOString();
    const newRecord: EquipmentRecord = {
      id: randomUUID(),
      name: dto.name,
      modality: dto.modality,
      room: dto.room,
      manufacturer: dto.manufacturer || 'Standard Clinical Hardware',
      model: dto.model || 'Standard Edition',
      serialNumber: dto.serialNumber || `SN-${dto.modality.slice(0, 3).toUpperCase()}-${Math.floor(10000 + Math.random() * 90000)}`,
      aeTitle: dto.aeTitle || `${dto.modality.slice(0, 4).toUpperCase()}_${dto.room.slice(0, 4).replace(/\s+/g, '_').toUpperCase()}`,
      ipAddress: dto.ipAddress || '192.168.10.100',
      port: dto.port || 104,
      status: (dto.status as any) || 'Operational',
      isPortable: dto.isPortable ?? (dto.modality.toLowerCase().includes('portable') || dto.modality === 'C-Arm'),
      department: dto.department || 'Diagnostic Radiology',
      lastServiceDate: dto.lastServiceDate || now,
      nextServiceDate: dto.nextServiceDate || new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString(),
      notes: dto.notes || '',
      createdAt: now,
      updatedAt: now,
    };

    this.memoryEquipment.unshift(newRecord);
    await this.saveToConfig();

    if (actorId) {
      await this.auditService.logEvent(
        'CONFIG_UPDATED',
        actorId,
        { equipmentId: newRecord.id, name: newRecord.name, modality: newRecord.modality },
        `Registered new scanner/machine "${newRecord.name}" (${newRecord.modality}) in ${newRecord.room}.`,
      );
    }

    return newRecord;
  }

  async update(actorId: string, id: string, dto: UpdateEquipmentDto): Promise<EquipmentRecord> {
    await this.loadFromConfig();
    const index = this.memoryEquipment.findIndex((e) => e.id === id);
    if (index === -1) {
      throw new NotFoundException(`Equipment with ID "${id}" was not found.`);
    }

    const existing = this.memoryEquipment[index];
    const updated: EquipmentRecord = {
      ...existing,
      ...dto,
      status: (dto.status as any) || existing.status,
      updatedAt: new Date().toISOString(),
    };

    this.memoryEquipment[index] = updated;
    await this.saveToConfig();

    if (actorId) {
      await this.auditService.logEvent(
        'CONFIG_UPDATED',
        actorId,
        { equipmentId: id, name: updated.name, status: updated.status },
        `Updated machine/scanner "${updated.name}" status to "${updated.status}".`,
      );
    }

    return updated;
  }

  async remove(actorId: string, id: string): Promise<{ success: boolean; message: string }> {
    await this.loadFromConfig();
    const index = this.memoryEquipment.findIndex((e) => e.id === id);
    if (index === -1) {
      throw new NotFoundException(`Equipment with ID "${id}" was not found.`);
    }

    const removed = this.memoryEquipment.splice(index, 1)[0];
    await this.saveToConfig();

    if (actorId) {
      await this.auditService.logEvent(
        'CONFIG_UPDATED',
        actorId,
        { equipmentId: id, name: removed.name },
        `Removed machine/scanner "${removed.name}" (${removed.modality}) from active hospital fleet.`,
      );
    }

    return {
      success: true,
      message: `Machine "${removed.name}" (${removed.modality}) has been removed from inventory.`,
    };
  }
}
