import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AppLogger } from '../logger/app-logger.service';

@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: AppLogger,
  ) {}

  async logEvent(
    eventType: string,
    actorId: string | null,
    payload: any,
    reason?: string,
    ipAddress?: string,
    deviceId?: string,
    oldValue?: any,
    newValue?: any,
  ) {
    const serializedPayload = payload ? JSON.stringify(payload) : null;
    const finalReason = reason || `System mutation: ${eventType}`;

    // Stream audit trail entry to the segregated Audit log file
    this.logger.audit(finalReason, 'AuditService', {
      eventType,
      actorId,
      payload,
      ipAddress,
      deviceId,
      oldValue,
      newValue,
    });

    let moduleName = 'SYSTEM';
    const upperType = eventType.toUpperCase();
    if (
      upperType.includes('AUTH') ||
      upperType.includes('LOGIN') ||
      upperType.includes('USER') ||
      upperType.includes('ROLE') ||
      upperType.includes('PERMISSION') ||
      upperType.includes('PASSWORD') ||
      upperType.includes('LOCKOUT')
    ) {
      moduleName = 'AUTH';
    } else if (
      upperType.includes('EMERGENCY') ||
      upperType.includes('TRIAGE') ||
      upperType.includes('THEATRE') ||
      upperType.includes('CARM') ||
      upperType.includes('PATIENT')
    ) {
      moduleName = 'TRIAGE';
    } else if (
      upperType.includes('INTEGRATION') ||
      upperType.includes('HL7') ||
      upperType.includes('ROUTER')
    ) {
      moduleName = 'INTEGRATION';
    }

    return this.prisma.auditLog.create({
      data: {
        eventType,
        actorId,
        payload: serializedPayload,
        reason: finalReason,
        userId: actorId, // Populated for backward compatibility
        ipAddress,
        deviceId,
        oldValue: oldValue || null,
        newValue: newValue || null,
        action: eventType,
        module: moduleName,
        entityType: 'System',
        metadata: payload || null,
      },
    });
  }

  // Retrieve and paginate raw historical tracking logs
  async findAll(page: number, limit: number, search?: string, sort?: string) {
    const skip = (page - 1) * limit;
    const take = limit;

    // Build filter search query
    const where: any = {};
    if (search && search.trim() !== '') {
      where.OR = [
        { eventType: { contains: search, mode: 'insensitive' } },
        { reason: { contains: search, mode: 'insensitive' } },
        { action: { contains: search, mode: 'insensitive' } },
      ];
    }

    // Build sorting parameters
    let orderBy: any = { createdAt: 'desc' };
    if (sort) {
      const parts = sort.split(':');
      const sortField = parts[0];
      const sortDir = parts[1] === 'asc' ? 'asc' : 'desc';
      if (['createdAt', 'eventType', 'actorId', 'reason'].includes(sortField)) {
        orderBy = { [sortField]: sortDir };
      }
    }

    const [logs, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        skip,
        take,
        orderBy,
        include: {
          user: {
            select: {
              id: true,
              username: true,
              email: true,
            },
          },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      logs,
      meta: {
        total,
        page,
        limit,
        totalPages,
      },
    };
  }

  // Fetch individual raw historical configuration audit details
  async findOne(id: string) {
    const log = await this.prisma.auditLog.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            email: true,
          },
        },
      },
    });

    if (!log) {
      throw new NotFoundException(`Audit log with ID ${id} not found`);
    }

    return log;
  }
}
