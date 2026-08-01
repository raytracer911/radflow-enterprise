import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { validateBR006 } from '../common/business-rules.validator';

@Injectable()
export class ShiftService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  // ==================== LEGACY SHIFTS (COMPATIBILITY) ====================

  async findAll() {
    return this.prisma.shift.findMany();
  }

  async findOne(id: string) {
    const shift = await this.prisma.shift.findUnique({
      where: { id },
    });
    if (!shift) {
      throw new NotFoundException(`Shift template with ID ${id} not found`);
    }
    return shift;
  }

  async create(data: {
    name: string;
    startTime: string;
    endTime: string;
    durationHours: number;
    shiftType: string;
    isSeasonal?: boolean;
    isRamadan?: boolean;
    notes?: string;
  }) {
    const baseDate = '2026-06-09T';
    const startIso = data.startTime.includes('T')
      ? data.startTime
      : `${baseDate}${data.startTime}:00Z`;
    const endIso = data.endTime.includes('T')
      ? data.endTime
      : `${baseDate}${data.endTime}:00Z`;

    return this.prisma.shift.create({
      data: {
        name: data.name,
        startTime: new Date(startIso),
        endTime: new Date(endIso),
        durationHours: data.durationHours,
        shiftType: data.shiftType,
        isSeasonal: data.isSeasonal || false,
        isRamadan: data.isRamadan || false,
        notes: data.notes || null,
      },
    });
  }

  async update(
    id: string,
    data: {
      name?: string;
      startTime?: string;
      endTime?: string;
      durationHours?: number;
      shiftType?: string;
    },
  ) {
    await this.findOne(id);
    const updateData: any = { ...data };
    const baseDate = '2026-06-09T';

    if (data.startTime) {
      const startIso = data.startTime.includes('T')
        ? data.startTime
        : `${baseDate}${data.startTime}:00Z`;
      updateData.startTime = new Date(startIso);
    }
    if (data.endTime) {
      const endIso = data.endTime.includes('T')
        ? data.endTime
        : `${baseDate}${data.endTime}:00Z`;
      updateData.endTime = new Date(endIso);
    }

    return this.prisma.shift.update({
      where: { id },
      data: updateData,
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prisma.shift.delete({
      where: { id },
    });
  }

  // ==================== NEW SCHEDULING SYSTEM (SHIFT TEMPLATES & STAFF SHIFTS) ====================

  async findAllStaffShifts(query?: {
    date?: string;
    startDate?: string;
    endDate?: string;
    status?: string;
  }) {
    const where: any = {};

    if (query) {
      if (query.date) {
        where.shiftDate = new Date(query.date);
      } else if (query.startDate || query.endDate) {
        where.shiftDate = {};
        if (query.startDate) {
          where.shiftDate.gte = new Date(query.startDate);
        }
        if (query.endDate) {
          where.shiftDate.lte = new Date(query.endDate);
        }
      }
      if (query.status) {
        where.status = query.status;
      }
    }

    return this.prisma.staffShift.findMany({
      where,
      orderBy: { shiftDate: 'asc' },
      include: {
        staff: {
          include: {
            department: true,
          },
        },
        shiftTemplate: true,
        assignedByUser: {
          select: {
            id: true,
            username: true,
          },
        },
      },
    });
  }

  async findAllTemplates() {
    return this.prisma.shiftTemplate.findMany({
      include: {
        department: true,
      },
      orderBy: { shiftName: 'asc' },
    });
  }

  async createTemplate(
    actorId: string | null,
    data: {
      shiftName: string;
      startTime: string;
      endTime: string;
      durationHours: number;
      isSeasonal?: boolean;
      isRamadan?: boolean;
      departmentId?: string;
    },
  ) {
    // Check if shift template name already exists
    const existing = await this.prisma.shiftTemplate.findFirst({
      where: { shiftName: data.shiftName },
    });
    if (existing) {
      throw new ConflictException(
        `Shift template with name "${data.shiftName}" already exists`,
      );
    }

    // Parse time strings
    const baseDate = '1970-01-01T';
    const startIso = data.startTime.includes('T')
      ? data.startTime
      : `${baseDate}${data.startTime.length === 5 ? data.startTime + ':00' : data.startTime}Z`;
    const endIso = data.endTime.includes('T')
      ? data.endTime
      : `${baseDate}${data.endTime.length === 5 ? data.endTime + ':00' : data.endTime}Z`;

    const template = await this.prisma.shiftTemplate.create({
      data: {
        shiftName: data.shiftName,
        startTime: new Date(startIso),
        endTime: new Date(endIso),
        durationHours: data.durationHours,
        active: true,
        isSeasonal: data.isSeasonal || false,
        isRamadan: data.isRamadan || false,
        departmentId: data.departmentId || null,
      },
    });

    await this.auditService.logEvent(
      'SHIFT_TEMPLATE_CREATED',
      actorId,
      { templateId: template.id, shiftName: template.shiftName },
      `Shift template "${template.shiftName}" created.`,
    );

    return template;
  }

  async updateTemplate(
    actorId: string | null,
    id: string,
    data: {
      shiftName?: string;
      startTime?: string;
      endTime?: string;
      durationHours?: number;
      active?: boolean;
      isSeasonal?: boolean;
      isRamadan?: boolean;
      departmentId?: string;
    },
  ) {
    const original = await this.prisma.shiftTemplate.findUnique({
      where: { id },
    });
    if (!original) {
      throw new NotFoundException(`Shift template with ID ${id} not found`);
    }

    if (data.shiftName && data.shiftName !== original.shiftName) {
      const existing = await this.prisma.shiftTemplate.findFirst({
        where: { shiftName: data.shiftName },
      });
      if (existing) {
        throw new ConflictException(
          `Shift template with name "${data.shiftName}" already exists`,
        );
      }
    }

    const updateData: any = { ...data };
    const baseDate = '1970-01-01T';

    if (data.startTime) {
      const startIso = data.startTime.includes('T')
        ? data.startTime
        : `${baseDate}${data.startTime.length === 5 ? data.startTime + ':00' : data.startTime}Z`;
      updateData.startTime = new Date(startIso);
    }
    if (data.endTime) {
      const endIso = data.endTime.includes('T')
        ? data.endTime
        : `${baseDate}${data.endTime.length === 5 ? data.endTime + ':00' : data.endTime}Z`;
      updateData.endTime = new Date(endIso);
    }

    const template = await this.prisma.shiftTemplate.update({
      where: { id },
      data: updateData,
    });

    await this.auditService.logEvent(
      'SHIFT_TEMPLATE_UPDATED',
      actorId,
      {
        templateId: id,
        previous: {
          shiftName: original.shiftName,
          active: original.active,
        },
        updated: {
          shiftName: template.shiftName,
          active: template.active,
        },
      },
      `Shift template "${template.shiftName}" updated.`,
    );

    return template;
  }

  async assignShift(
    actorId: string,
    data: {
      staffId: string;
      shiftTemplateId: string;
      shiftDate: string;
      isSeasonal?: boolean;
      isRamadan?: boolean;
      departmentId?: string;
      status?: string;
    },
  ) {
    // Verify staff exists
    const staff = await this.prisma.staff.findUnique({
      where: { id: data.staffId },
    });
    if (!staff) {
      throw new NotFoundException(
        `Staff clinician with ID ${data.staffId} not found`,
      );
    }

    // Verify shift template exists
    const template = await this.prisma.shiftTemplate.findUnique({
      where: { id: data.shiftTemplateId },
    });
    if (!template) {
      throw new NotFoundException(
        `Shift template with ID ${data.shiftTemplateId} not found`,
      );
    }

    const parsedDate = new Date(data.shiftDate);
    if (isNaN(parsedDate.getTime())) {
      throw new BadRequestException(
        `Invalid shift date format: ${data.shiftDate}`,
      );
    }

    // BR-006 Validation
    await validateBR006(this.prisma, data.staffId, parsedDate);

    const staffShift = await this.prisma.staffShift.create({
      data: {
        staffId: data.staffId,
        shiftTemplateId: data.shiftTemplateId,
        shiftDate: parsedDate,
        assignedBy: actorId,
        isSeasonal:
          data.isSeasonal !== undefined ? data.isSeasonal : template.isSeasonal,
        isRamadan:
          data.isRamadan !== undefined ? data.isRamadan : template.isRamadan,
        departmentId: data.departmentId || template.departmentId || null,
        status: data.status || 'Draft',
      },
      include: {
        staff: true,
        shiftTemplate: true,
        shift: true,
      },
    });

    await this.auditService.logEvent(
      'SHIFT_ASSIGNED',
      actorId,
      {
        staffShiftId: staffShift.id,
        staffId: staffShift.staffId,
        staffName: `${staffShift.staff.firstName} ${staffShift.staff.lastName}`,
        shiftTemplateId: staffShift.shiftTemplateId,
        shiftName:
          staffShift.shiftTemplate?.shiftName ||
          staffShift.shift?.name ||
          'Custom Shift',
        shiftDate: data.shiftDate,
        status: staffShift.status,
      },
      `Daily shift schedule committed: staff "${staffShift.staff.firstName} ${staffShift.staff.lastName}" paired to template "${staffShift.shiftTemplate?.shiftName || staffShift.shift?.name || 'Custom Shift'}" on ${data.shiftDate} (Status: ${staffShift.status}).`,
    );

    return staffShift;
  }

  async publishSchedule(
    actorId: string,
    data: { startDate: string; endDate: string; departmentId?: string },
  ) {
    const start = new Date(data.startDate);
    const end = new Date(data.endDate);

    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw new BadRequestException(
        'Invalid date parameters for publication range.',
      );
    }

    const whereClause: any = {
      shiftDate: {
        gte: start,
        lte: end,
      },
      status: 'Draft',
    };

    if (data.departmentId) {
      whereClause.departmentId = data.departmentId;
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const staffShifts = await tx.staffShift.findMany({
        where: whereClause,
      });

      const updated = await tx.staffShift.updateMany({
        where: whereClause,
        data: { status: 'Published' },
      });

      return { count: updated.count, shiftIds: staffShifts.map((s) => s.id) };
    });

    await this.auditService.logEvent(
      'SCHEDULE_PUBLISHED',
      actorId,
      {
        startDate: data.startDate,
        endDate: data.endDate,
        departmentId: data.departmentId || null,
        affectedCount: result.count,
      },
      `Rotational schedule published for range ${data.startDate} to ${data.endDate}. Published ${result.count} shifts.`,
    );

    return { success: true, count: result.count };
  }

  async editShiftTimes(
    actorId: string,
    shiftId: string,
    data: { startTime: string; endTime: string; durationHours?: number },
  ) {
    const staffShift = await this.prisma.staffShift.findUnique({
      where: { id: shiftId },
      include: { staff: true },
    });
    if (!staffShift) {
      throw new NotFoundException(`Staff shift with ID ${shiftId} not found`);
    }

    const baseDate = '1970-01-01T';
    const startIso = data.startTime.includes('T')
      ? data.startTime
      : `${baseDate}${data.startTime.length === 5 ? data.startTime + ':00' : data.startTime}Z`;
    const endIso = data.endTime.includes('T')
      ? data.endTime
      : `${baseDate}${data.endTime.length === 5 ? data.endTime + ':00' : data.endTime}Z`;

    const updated = await this.prisma.staffShift.update({
      where: { id: shiftId },
      data: {
        startTime: new Date(startIso),
        endTime: new Date(endIso),
        durationHours: data.durationHours
          ? Number(data.durationHours)
          : undefined,
      },
    });

    await this.auditService.logEvent(
      'STAFF_SHIFT_TIMES_EDITED',
      actorId,
      {
        shiftId,
        staffId: staffShift.staffId,
        staffName: `${staffShift.staff.firstName} ${staffShift.staff.lastName}`,
        startTime: data.startTime,
        endTime: data.endTime,
      },
      `Shift times edited for clinician ${staffShift.staff.firstName} ${staffShift.staff.lastName} on ${staffShift.shiftDate.toISOString().split('T')[0]}: ${data.startTime} - ${data.endTime}.`,
    );

    return updated;
  }

  async moveStaffShift(actorId: string, shiftId: string, departmentId: string) {
    const staffShift = await this.prisma.staffShift.findUnique({
      where: { id: shiftId },
      include: { staff: true },
    });
    if (!staffShift) {
      throw new NotFoundException(`Staff shift with ID ${shiftId} not found`);
    }

    const dept = await this.prisma.department.findUnique({
      where: { id: departmentId },
    });
    if (!dept) {
      throw new NotFoundException(
        `Department with ID ${departmentId} not found`,
      );
    }

    const updated = await this.prisma.staffShift.update({
      where: { id: shiftId },
      data: { departmentId },
    });

    await this.auditService.logEvent(
      'STAFF_SHIFT_MOVED',
      actorId,
      {
        shiftId,
        staffId: staffShift.staffId,
        staffName: `${staffShift.staff.firstName} ${staffShift.staff.lastName}`,
        oldDepartmentId: staffShift.departmentId,
        newDepartmentId: departmentId,
        newDepartmentName: dept.name,
      },
      `Clinician ${staffShift.staff.firstName} ${staffShift.staff.lastName} reallocated to department ${dept.name} mid-shift.`,
    );

    return updated;
  }

  async extendShift(
    actorId: string,
    shiftId: string,
    data: { extendMinutes: number },
  ) {
    const staffShift = await this.prisma.staffShift.findUnique({
      where: { id: shiftId },
      include: { staff: true, shiftTemplate: true, shift: true },
    });
    if (!staffShift) {
      throw new NotFoundException(`Staff shift with ID ${shiftId} not found`);
    }

    // Determine current end time
    const templateEndTime =
      staffShift.shiftTemplate?.endTime || staffShift.shift?.endTime;
    if (!templateEndTime) {
      throw new BadRequestException('No base end time defined for this shift.');
    }
    const currentEndTime = staffShift.endTime || templateEndTime;
    const extendedTime = new Date(
      currentEndTime.getTime() + data.extendMinutes * 60000,
    );

    const updated = await this.prisma.staffShift.update({
      where: { id: shiftId },
      data: {
        endTime: extendedTime,
      },
    });

    const formattedEndTime = extendedTime
      .toISOString()
      .split('T')[1]
      .substring(0, 5);

    await this.auditService.logEvent(
      'STAFF_SHIFT_EXTENDED',
      actorId,
      {
        shiftId,
        staffId: staffShift.staffId,
        staffName: `${staffShift.staff.firstName} ${staffShift.staff.lastName}`,
        extendMinutes: data.extendMinutes,
        newEndTime: formattedEndTime,
      },
      `Shift extended by ${data.extendMinutes} minutes for clinician ${staffShift.staff.firstName} ${staffShift.staff.lastName}. New end time: ${formattedEndTime}.`,
    );

    return updated;
  }

  async replaceStaff(
    actorId: string,
    shiftId: string,
    replacementStaffId: string,
  ) {
    // Fetch original shift
    const staffShift = await this.prisma.staffShift.findUnique({
      where: { id: shiftId },
      include: { staff: true },
    });
    if (!staffShift) {
      throw new NotFoundException(`Staff shift with ID ${shiftId} not found`);
    }

    const oldStaffId = staffShift.staffId;

    // Fetch replacement clinician
    const replacement = await this.prisma.staff.findUnique({
      where: { id: replacementStaffId },
    });
    if (!replacement) {
      throw new NotFoundException(
        `Replacement staff clinician with ID ${replacementStaffId} not found`,
      );
    }

    // Verify replacement clinician is not already assigned a shift on that date
    const conflictingShift = await this.prisma.staffShift.findFirst({
      where: {
        staffId: replacementStaffId,
        shiftDate: staffShift.shiftDate,
      },
    });
    if (conflictingShift) {
      throw new ConflictException(
        `Replacement staff member already has a shift on ${staffShift.shiftDate.toISOString().split('T')[0]}`,
      );
    }

    // Perform replacement and cascade update active assignments transactionally
    const updatedShift = await this.prisma.$transaction(async (tx) => {
      // 1. Update StaffShift staffId
      const updated = await tx.staffShift.update({
        where: { id: shiftId },
        data: { staffId: replacementStaffId },
      });

      // 2. Cascade update active assignments on this date
      const shiftDateStr = staffShift.shiftDate.toISOString().split('T')[0];
      const startOfDay = new Date(`${shiftDateStr}T00:00:00.000Z`);
      const endOfDay = new Date(`${shiftDateStr}T23:59:59.999Z`);

      // Find active assignments
      const activeAssignments = await tx.assignment.findMany({
        where: {
          assignedStaffId: oldStaffId,
          status: { in: ['Created', 'Assigned', 'Confirmed', 'In Progress'] },
          OR: [
            {
              emergencyRequest: {
                createdAt: {
                  gte: startOfDay,
                  lte: endOfDay,
                },
              },
            },
            {
              theatreRequest: {
                scheduledDatetime: {
                  gte: startOfDay,
                  lte: endOfDay,
                },
              },
            },
          ],
        },
      });

      for (const assign of activeAssignments) {
        await tx.assignment.update({
          where: { id: assign.id },
          data: { assignedStaffId: replacementStaffId },
        });

        // Log override action in assignment history
        await tx.assignmentHistory.create({
          data: {
            assignmentId: assign.id,
            oldStatus: assign.status,
            newStatus: assign.status,
            changedBy: actorId,
            reason: `Supervisor hot-swap: substituted clinician from ${staffShift.staff.firstName} ${staffShift.staff.lastName} to ${replacement.firstName} ${replacement.lastName}.`,
          },
        });
      }

      return updated;
    });

    await this.auditService.logEvent(
      'STAFF_SHIFT_REPLACED',
      actorId,
      {
        shiftId,
        oldStaffId,
        oldStaffName: `${staffShift.staff.firstName} ${staffShift.staff.lastName}`,
        newStaffId: replacementStaffId,
        newStaffName: `${replacement.firstName} ${replacement.lastName}`,
      },
      `Supervisor intervention: clinician ${staffShift.staff.firstName} ${staffShift.staff.lastName} replaced with ${replacement.firstName} ${replacement.lastName} for shift on ${staffShift.shiftDate.toISOString().split('T')[0]}.`,
    );

    return updatedShift;
  }

  async findRotationSchedules(staffId: string) {
    const staff = await this.prisma.staff.findUnique({
      where: { id: staffId },
    });
    if (!staff) {
      throw new NotFoundException(
        `Staff clinician with ID ${staffId} not found`,
      );
    }

    return this.prisma.staffShift.findMany({
      where: { staffId },
      orderBy: { shiftDate: 'asc' },
      include: {
        shiftTemplate: true,
        assignedByUser: {
          select: {
            username: true,
          },
        },
      },
    });
  }
}
