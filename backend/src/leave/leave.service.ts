import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationService } from '../notification/notification.service';
import { AppGateway } from '../websocket/app.gateway';
import { validateBR005 } from '../common/business-rules.validator';

@Injectable()
export class LeaveService {
  private readonly logger = new Logger(LeaveService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly notificationService: NotificationService,
    private readonly gateway: AppGateway,
  ) {}

  async findAll(
    page = 1,
    limit = 20,
    query?: { staffId?: string; status?: string; search?: string },
  ) {
    const skip = (page - 1) * limit;
    const where: any = {};

    if (query?.staffId && query.staffId.trim() !== '') {
      where.staffId = query.staffId.trim();
    }
    if (query?.status && query.status !== 'ALL') {
      where.status = { equals: query.status, mode: 'insensitive' };
    }
    if (query?.search && query.search.trim() !== '') {
      const q = query.search.trim();
      where.OR = [
        { staff: { firstName: { contains: q, mode: 'insensitive' } } },
        { staff: { lastName: { contains: q, mode: 'insensitive' } } },
        { staff: { employeeNumber: { contains: q, mode: 'insensitive' } } },
        { reason: { contains: q, mode: 'insensitive' } },
        { leaveType: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.leaveRequest.findMany({
        where,
        skip,
        take: limit,
        orderBy: { startDate: 'desc' },
        include: {
          staff: {
            include: {
              department: true,
            },
          },
          leaveTypeRelation: true,
          approvedByUser: {
            select: {
              id: true,
              username: true,
            },
          },
        },
      }),
      this.prisma.leaveRequest.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      data: data.map((item) => ({
        ...item,
        leaveType: item.leaveTypeRelation,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages,
      },
    };
  }

  async getCalendar(query?: { startDate?: string; endDate?: string }) {
    const where: any = { status: 'Approved' };

    if (query?.startDate || query?.endDate) {
      where.AND = [];
      if (query.startDate) {
        where.AND.push({ endDate: { gte: new Date(query.startDate) } });
      }
      if (query.endDate) {
        where.AND.push({ startDate: { lte: new Date(query.endDate) } });
      }
    }

    const results = await this.prisma.leaveRequest.findMany({
      where,
      orderBy: { startDate: 'asc' },
      include: {
        staff: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeNumber: true,
            department: {
              select: {
                name: true,
              },
            },
          },
        },
        leaveTypeRelation: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    return results.map((item) => ({
      ...item,
      leaveType: item.leaveTypeRelation,
    }));
  }

  async create(
    actorId: string | null,
    data: {
      staffId?: string;
      userId?: string;
      startDate: string;
      endDate: string;
      reason?: string;
      leaveTypeId?: string;
      leaveType?: string;
    },
  ) {
    let resolvedStaffId = data.staffId?.trim() || '';

    // If staffId not directly passed or empty, resolve from user profile
    if (!resolvedStaffId && data.userId) {
      const user = await this.prisma.user.findUnique({
        where: { id: data.userId },
        include: { staff: true },
      });

      if (user?.staffId) {
        resolvedStaffId = user.staffId;
      } else if (user?.staff) {
        resolvedStaffId = user.staff.id;
      } else if (user?.email) {
        const staffByEmail = await this.prisma.staff.findFirst({
          where: { email: { equals: user.email, mode: 'insensitive' } },
        });
        if (staffByEmail) {
          resolvedStaffId = staffByEmail.id;
          await this.prisma.user.update({
            where: { id: user.id },
            data: { staffId: staffByEmail.id },
          }).catch(() => {});
        }
      }

      if (!resolvedStaffId && user) {
        // Find existing department
        const dept =
          (await this.prisma.department.findFirst({
            where: { name: { contains: 'Radiology', mode: 'insensitive' } },
          })) || (await this.prisma.department.findFirst());

        if (dept) {
          const newStaff = await this.prisma.staff.create({
            data: {
              userId: user.id,
              employeeNumber: `EMP-${Date.now().toString().slice(-6)}`,
              firstName: user.username,
              lastName: 'Clinician',
              email: user.email,
              mobileNumber: '0000000000',
              departmentId: dept.id,
              employmentStatus: 'Full-Time',
              isActive: true,
              status: 'Active',
              availability: 'Available',
            },
          });
          resolvedStaffId = newStaff.id;
        }
      }
    }

    // If still no resolved staff, fallback to first active staff
    if (!resolvedStaffId) {
      const anyStaff = await this.prisma.staff.findFirst({
        where: { isActive: true },
      });
      if (anyStaff) {
        resolvedStaffId = anyStaff.id;
      } else {
        throw new BadRequestException(
          'No active staff profile found. Please select a valid staff member.',
        );
      }
    }

    const staff = await this.prisma.staff.findUnique({
      where: { id: resolvedStaffId },
    });
    if (!staff) {
      throw new NotFoundException(
        `Staff profile with ID ${resolvedStaffId} not found`,
      );
    }

    let leaveTypeId = data.leaveTypeId;
    const leaveTypeNameInput = data.leaveType || 'Annual Leave';

    if (!leaveTypeId) {
      const existingType = await this.prisma.leaveType.findFirst({
        where: {
          OR: [
            { name: { equals: leaveTypeNameInput, mode: 'insensitive' } },
            {
              name: {
                contains: leaveTypeNameInput.split(' ')[0],
                mode: 'insensitive',
              },
            },
          ],
        },
      });
      if (existingType) {
        leaveTypeId = existingType.id;
      } else {
        const newType = await this.prisma.leaveType.create({
          data: {
            name: leaveTypeNameInput,
            description: `${leaveTypeNameInput} entitlement`,
          },
        });
        leaveTypeId = newType.id;
      }
    }

    const leaveTypeObj = await this.prisma.leaveType.findFirst({
      where: { id: leaveTypeId },
    });
    const leaveTypeName = leaveTypeObj ? leaveTypeObj.name : leaveTypeNameInput;

    // BR-005 Validation
    await validateBR005(
      this.prisma,
      resolvedStaffId,
      new Date(data.startDate),
      new Date(data.endDate),
    );

    const leaveRequest = await this.prisma.leaveRequest.create({
      data: {
        staffId: resolvedStaffId,
        leaveTypeId,
        leaveType: leaveTypeName,
        startDate: new Date(data.startDate),
        endDate: new Date(data.endDate),
        reason: data.reason || null,
        status: 'Submitted',
      },
      include: {
        staff: true,
        leaveTypeRelation: true,
      },
    });

    const mapped = {
      ...leaveRequest,
      leaveType: leaveRequest.leaveTypeRelation,
    };

    await this.auditService.logEvent(
      'LEAVE_REQUESTED',
      actorId,
      {
        leaveRequestId: mapped.id,
        staffId: mapped.staffId,
        staffName: `${mapped.staff.firstName} ${mapped.staff.lastName}`,
        startDate: data.startDate,
        endDate: data.endDate,
        leaveType: mapped.leaveType?.name || mapped.leaveType,
      },
      `Leave request submitted for staff "${mapped.staff.firstName} ${mapped.staff.lastName}" starting ${data.startDate} to ${data.endDate}.`,
    );

    // 1. Notify all Supervisors and Administrators
    try {
      const supervisorRoles = await this.prisma.role.findMany({
        where: {
          OR: [
            { name: { equals: 'Supervisor', mode: 'insensitive' } },
            { name: { equals: 'Administrator', mode: 'insensitive' } },
            { name: { equals: 'Department Administrator', mode: 'insensitive' } },
            { rolePermissions: { some: { permission: { code: 'leave.approve' } } } },
          ],
        },
      });
      const supervisorRoleIds = supervisorRoles.map((r) => r.id);

      const supervisorUsers = await this.prisma.user.findMany({
        where: {
          roleId: { in: supervisorRoleIds },
          isActive: true,
        },
      });

      const staffName = `${mapped.staff.firstName} ${mapped.staff.lastName}`;

      for (const sup of supervisorUsers) {
        if (!sup?.id || sup.id === actorId) continue;
        await this.notificationService
          .queueAlert(
            'LEAVE_REQUESTED',
            sup.id,
            'New Leave Request Submitted',
            `${staffName} requested ${leaveTypeName} from ${data.startDate} to ${data.endDate}.`,
            {
              leaveRequestId: mapped.id,
              staffId: mapped.staffId,
              staffName,
              startDate: data.startDate,
              endDate: data.endDate,
              leaveType: leaveTypeName,
              status: 'Submitted',
            },
          )
          .catch((err) => {
            this.logger.warn(
              `Failed to queue leave alert for supervisor user ${sup.id}: ${err.message}`,
            );
          });
      }
    } catch (err: any) {
      this.logger.warn(`Error resolving supervisor notifications: ${err.message}`);
    }

    // 2. Broadcast real-time WebSocket events
    this.gateway.broadcast('leave_requested', mapped);
    this.gateway.broadcast('leave_created', mapped);
    this.gateway.broadcast('leave_updated', mapped);

    return mapped;
  }

  async updateStatus(
    id: string,
    status: 'Pending Review' | 'Approved' | 'Rejected',
    approvedByUserId: string,
    supervisorNote?: string,
  ) {
    const leave = await this.prisma.leaveRequest.findUnique({
      where: { id },
      include: {
        staff: true,
      },
    });
    if (!leave) {
      throw new NotFoundException(`Leave request with ID ${id} not found`);
    }

    // Role check for supervisor/admin
    const user = await this.prisma.user.findUnique({
      where: { id: approvedByUserId },
      include: { role: true },
    });
    if (
      !user ||
      (user.role.name !== 'Supervisor' && user.role.name !== 'Administrator')
    ) {
      throw new ForbiddenException(
        'Restrict approval and rejection authority exclusively to accounts possessing Supervisor or Administrator access roles.',
      );
    }

    // Sequential transitions (allows approval/rejection from either Submitted or Pending Review)
    if (status === 'Pending Review') {
      if (leave.status !== 'Submitted') {
        throw new BadRequestException(
          `Cannot transition from ${leave.status} to Pending Review`,
        );
      }
    } else if (status === 'Approved' || status === 'Rejected') {
      if (leave.status !== 'Pending Review' && leave.status !== 'Submitted') {
        throw new BadRequestException(
          `Cannot transition from ${leave.status} to ${status}. Request must be in Submitted or Pending Review status.`,
        );
      }
    }

    if (status === 'Approved') {
      // 1. Existing overlapping leave check
      const overlappingLeave = await this.prisma.leaveRequest.findFirst({
        where: {
          staffId: leave.staffId,
          status: 'Approved',
          id: { not: leave.id },
          startDate: { lte: leave.endDate },
          endDate: { gte: leave.startDate },
        },
      });
      if (overlappingLeave) {
        throw new BadRequestException(
          'Clinician has alternative overlapping approved leave logs during the requested window.',
        );
      }

      // 2. Shift Conflicts
      const shiftConflict = await this.prisma.staffShift.findFirst({
        where: {
          staffId: leave.staffId,
          status: 'Published',
          shiftDate: {
            gte: leave.startDate,
            lte: leave.endDate,
          },
        },
      });
      if (shiftConflict) {
        throw new BadRequestException(
          'Clinician is rostered on an active, published shift during the requested period.',
        );
      }

      // 3. Coverage Impact
      const start = new Date(leave.startDate);
      const end = new Date(leave.endDate);

      const deptId = leave.staff?.departmentId;
      const totalStaff = await this.prisma.staff.count({
        where: {
          ...(deptId ? { departmentId: deptId } : {}),
          isActive: true,
          status: 'Active',
        },
      });

      const config = await this.prisma.systemConfig.findFirst({
        where: { configKey: 'MIN_DEPARTMENT_STAFF' },
      });
      const minStaff = config
        ? parseInt(config.configValue || config.value || '2', 10)
        : 2;

      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const currentDate = new Date(d);
        const leavesCount = await this.prisma.leaveRequest.count({
          where: {
            status: 'Approved',
            staff: {
              departmentId: leave.staff.departmentId,
              isActive: true,
              status: 'Active',
            },
            startDate: { lte: currentDate },
            endDate: { gte: currentDate },
            id: { not: leave.id },
          },
        });

        if (totalStaff - leavesCount - 1 < minStaff) {
          throw new BadRequestException(
            `Approving this leave drops the active floor staff count in the department below the institutional minimum baseline of ${minStaff} on ${currentDate.toISOString().split('T')[0]}.`,
          );
        }
      }
    }

    let updatedReason = leave.reason;
    if (status === 'Rejected' && supervisorNote) {
      updatedReason = leave.reason
        ? `${leave.reason} [Supervisor Rejection Note: ${supervisorNote}]`
        : `[Supervisor Rejection Note: ${supervisorNote}]`;
    }

    // Atomically update status and flip availability to Off Duty on approval
    const result = await this.prisma.$transaction(async (tx) => {
      const updatedLeave = await tx.leaveRequest.update({
        where: { id },
        data: {
          status,
          approvedBy: approvedByUserId,
          approvedAt: status === 'Approved' ? new Date() : null,
          ...(updatedReason !== leave.reason ? { reason: updatedReason } : {}),
        },
        include: {
          staff: true,
          leaveTypeRelation: true,
        },
      });

      if (status === 'Approved') {
        await tx.staff.update({
          where: { id: leave.staffId },
          data: {
            availability: 'Off Duty',
          },
        });
      }

      return {
        ...updatedLeave,
        leaveType: updatedLeave?.leaveTypeRelation ?? (updatedLeave as any)?.leaveType ?? null,
      };
    });

    let eventType = 'LEAVE_DECLARED';
    if (status === 'Approved') eventType = 'LEAVE_APPROVED';
    else if (status === 'Rejected') eventType = 'LEAVE_REJECTED';
    else if (status === 'Pending Review') eventType = 'LEAVE_PENDING_REVIEW';

    const staffName = leave.staff
      ? `${leave.staff.firstName || ''} ${leave.staff.lastName || ''}`.trim()
      : (leave.staffId || 'Staff Member');

    await this.auditService.logEvent(
      eventType,
      approvedByUserId,
      {
        leaveRequestId: id,
        staffId: leave.staffId,
        staffName,
        status,
        ...(supervisorNote ? { supervisorNote } : {}),
      },
      `Leave request for "${staffName}" has been transitioned to ${status} by supervisor.${supervisorNote ? ` Note: ${supervisorNote}` : ''}`,
    );

    // 1. Notify the requesting clinician user
    try {
      const clinicianUserId = leave.staff?.userId;
      let clinicianUser = clinicianUserId
        ? await this.prisma.user.findUnique({ where: { id: clinicianUserId } })
        : null;
      if (!clinicianUser && leave.staffId) {
        clinicianUser = await this.prisma.user.findFirst({
          where: { staffId: leave.staffId },
        });
      }

      if (clinicianUser) {
        let notifTitle = 'Leave Request Update';
        let notifBody = `Your leave request for ${new Date(leave.startDate).toISOString().split('T')[0]} to ${new Date(leave.endDate).toISOString().split('T')[0]} is now ${status}.`;

        if (status === 'Approved') {
          notifTitle = 'Leave Request Approved ✅';
          notifBody = `Your leave request from ${new Date(leave.startDate).toISOString().split('T')[0]} to ${new Date(leave.endDate).toISOString().split('T')[0]} has been APPROVED.`;
        } else if (status === 'Rejected') {
          notifTitle = 'Leave Request Rejected ❌';
          notifBody = `Your leave request was rejected.${supervisorNote ? ` Reason: ${supervisorNote}` : ''}`;
        } else if (status === 'Pending Review') {
          notifTitle = 'Leave Request In Review 🟡';
          notifBody = `Your leave request is currently undergoing supervisor review.`;
        }

        await this.notificationService
          .queueAlert(
            `LEAVE_${status.toUpperCase().replace(/\s+/g, '_')}`,
            clinicianUser.id,
            notifTitle,
            notifBody,
            {
              leaveRequestId: id,
              staffId: leave.staffId,
              status,
              ...(supervisorNote ? { supervisorNote } : {}),
            },
          )
          .catch((err) => {
            this.logger.warn(
              `Failed to queue status notification for user ${clinicianUser?.id}: ${err.message}`,
            );
          });
      }
    } catch (err: any) {
      this.logger.warn(
        `Error resolving clinician status notification: ${err.message}`,
      );
    }

    // Auto-resolve supervisor LEAVE_REQUESTED notifications for this request
    if (status === 'Approved' || status === 'Rejected') {
      try {
        const pendingLeaveNotifs = await this.prisma.notification.findMany({
          where: {
            eventType: 'LEAVE_REQUESTED',
            payload: { contains: id },
            status: { in: ['Created', 'Queued', 'Sent', 'Delivered'] },
          },
        });
        for (const n of pendingLeaveNotifs) {
          await this.prisma.notification.update({
            where: { id: n.id },
            data: { status: 'Viewed', deliveryStatus: 'Read', readAt: new Date() },
          }).catch(() => {});
        }
      } catch (e) {}
    }

    // 2. Broadcast real-time WebSocket events
    this.gateway.broadcast('leave_updated', result);
    this.gateway.broadcast('leave_status_changed', {
      id: result.id,
      status,
      staffId: result.staffId,
    });

    return result;
  }

  async cancel(id: string, userId: string) {
    const leave = await this.prisma.leaveRequest.findUnique({
      where: { id },
      include: { staff: true },
    });
    if (!leave) {
      throw new NotFoundException(`Leave request with ID ${id} not found`);
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { role: true },
    });
    const isAdminOrSup =
      user &&
      ['Supervisor', 'Administrator', 'Department Administrator'].includes(
        user.role.name,
      );
    const isOwner =
      leave.staff.userId === userId || user?.staffId === leave.staffId;

    if (!isAdminOrSup && !isOwner) {
      throw new ForbiddenException(
        'You are not authorized to cancel this leave request',
      );
    }

    if (leave.status === 'Approved') {
      await this.prisma.staff
        .update({
          where: { id: leave.staffId },
          data: { availability: 'Available' },
        })
        .catch(() => {});
    }

    const deleted = await this.prisma.leaveRequest.delete({
      where: { id },
    });

    this.gateway.broadcast('leave_updated', { id, action: 'cancelled' });
    this.gateway.broadcast('leave_status_changed', {
      id,
      status: 'Cancelled',
      staffId: leave.staffId,
    });

    return { success: true, message: 'Leave request cancelled successfully' };
  }
}

