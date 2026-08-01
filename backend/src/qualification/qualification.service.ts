import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class QualificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async findAll(activeOnly = false) {
    const where: any = {};
    if (activeOnly) {
      where.active = true;
    }
    return this.prisma.qualification.findMany({
      where,
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: string) {
    const qual = await this.prisma.qualification.findUnique({
      where: { id },
    });
    if (!qual) {
      throw new NotFoundException(`Qualification with ID ${id} not found`);
    }
    return qual;
  }

  async create(
    actorId: string | null,
    data: { name: string; description?: string; code?: string },
  ) {
    // Check if name or code already exists
    const existing = await this.prisma.qualification.findFirst({
      where: {
        OR: [{ name: data.name }, ...(data.code ? [{ code: data.code }] : [])],
      },
    });

    if (existing) {
      throw new ConflictException('Qualification name or code already exists');
    }

    const newQual = await this.prisma.qualification.create({
      data: {
        name: data.name,
        description: data.description || null,
        code: data.code || null,
        active: true,
      },
    });

    await this.auditService.logEvent(
      'QUALIFICATION_CREATED',
      actorId,
      { qualificationId: newQual.id, name: newQual.name, code: newQual.code },
      `Qualification capability "${newQual.name}" created.`,
    );

    return newQual;
  }

  async update(
    actorId: string | null,
    id: string,
    data: {
      name?: string;
      description?: string;
      code?: string;
      active?: boolean;
    },
  ) {
    const original = await this.findOne(id);

    if (data.name && data.name !== original.name) {
      const existing = await this.prisma.qualification.findUnique({
        where: { name: data.name },
      });
      if (existing) {
        throw new ConflictException('Qualification name already exists');
      }
    }

    if (data.code && data.code !== original.code) {
      const existing = await this.prisma.qualification.findUnique({
        where: { code: data.code },
      });
      if (existing) {
        throw new ConflictException('Qualification code already exists');
      }
    }

    const updatedQual = await this.prisma.qualification.update({
      where: { id },
      data: {
        name: data.name,
        description: data.description,
        code: data.code,
        active: data.active,
      },
    });

    await this.auditService.logEvent(
      'QUALIFICATION_UPDATED',
      actorId,
      {
        qualificationId: id,
        previous: {
          name: original.name,
          description: original.description,
          code: original.code,
          active: original.active,
        },
        updated: {
          name: updatedQual.name,
          description: updatedQual.description,
          code: updatedQual.code,
          active: updatedQual.active,
        },
      },
      `Qualification capability "${updatedQual.name}" updated.`,
    );

    return updatedQual;
  }

  async disable(actorId: string | null, id: string) {
    const original = await this.findOne(id);
    if (!original.active) {
      return original;
    }

    const updatedQual = await this.prisma.qualification.update({
      where: { id },
      data: { active: false },
    });

    await this.auditService.logEvent(
      'QUALIFICATION_DISABLED',
      actorId,
      { qualificationId: id, name: original.name },
      `Qualification capability "${original.name}" soft disabled.`,
    );

    return updatedQual;
  }
}
