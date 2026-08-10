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

const DEFAULT_EQUIPMENT: EquipmentRecord[] = [];

@Injectable()
export class EquipmentService {
  private memoryEquipment: EquipmentRecord[] = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private async loadFromConfig(): Promise<EquipmentRecord[]> {
    try {
      const config = await this.prisma.systemConfig.findUnique({
        where: { key: 'hospital_equipment_inventory' },
      });
      if (config && config.value !== undefined) {
        const parsed = JSON.parse(config.value);
        if (Array.isArray(parsed)) {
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

    // Only apply fields the caller actually sent. Spreading the whole DTO would
    // overwrite untouched fields (e.g. name, modality) with `undefined` on a
    // partial update such as a status-only change, corrupting the record.
    const providedFields = Object.fromEntries(
      Object.entries(dto).filter(([, value]) => value !== undefined),
    );

    const updated: EquipmentRecord = {
      ...existing,
      ...providedFields,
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

  async clearAll(actorId: string): Promise<{ success: boolean; count: number }> {
    const previousCount = this.memoryEquipment.length;
    this.memoryEquipment = [];
    await this.saveToConfig();

    if (actorId) {
      await this.auditService.logEvent(
        'CONFIG_UPDATED',
        actorId,
        { count: previousCount },
        `Cleared all machines and scanners from hospital fleet inventory.`,
      );
    }

    return { success: true, count: previousCount };
  }
}
