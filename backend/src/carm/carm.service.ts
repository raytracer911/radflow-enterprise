import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from '../notification/notification.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class CArmService {
  private readonly logger = new Logger(CArmService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
    private readonly auditService: AuditService,
  ) {}

  private validateTransition(currentStatus: string, newStatus: string) {
    const normalize = (status: string) => {
      if (status === 'Pending') return 'Created';
      return status;
    };
    const cur = normalize(currentStatus);
    const next = normalize(newStatus);
    if (cur === next) return;

    const VALID_TRANSITIONS: Record<string, string[]> = {
      Created: ['Assigned', 'Cancelled'],
      Assigned: ['Confirmed', 'Created', 'Cancelled'],
      Confirmed: ['In Progress', 'Cancelled'],
      'In Progress': ['Completed', 'Cancelled'],
      Completed: [],
      Cancelled: [],
    };

    const allowed = VALID_TRANSITIONS[cur] || [];
    if (!allowed.includes(next)) {
      throw new BadRequestException(
        `Invalid state transition for C-Arm request from ${currentStatus} to ${newStatus}`,
      );
    }
  }

  // Create a child C-Arm operator request subordinate to a parent surgical case record
  async create(
    actorId: string,
    data: {
      theatreRequestId: string;
      scheduledDatetime: string;
      assignedStaffId?: string;
      theatreRoomId?: string;
      qualificationLock?: boolean;
    },
  ) {
    const parentCase = await this.prisma.theatreRequest.findUnique({
      where: { id: data.theatreRequestId },
    });

    if (!parentCase) {
      throw new NotFoundException(
        `Parent surgical case with ID ${data.theatreRequestId} not found`,
      );
    }

    const lock =
      data.qualificationLock !== undefined ? data.qualificationLock : true;

    if (data.assignedStaffId) {
      const staff = await this.prisma.staff.findUnique({
        where: { id: data.assignedStaffId },
        include: {
          staffQualifications: {
            include: { qualification: true },
          },
        },
      });

      if (!staff) {
        throw new NotFoundException(
          `Staff profile with ID ${data.assignedStaffId} not found`,
        );
      }

      if (lock) {
        const hasCArmCertification = staff.staffQualifications.some(
          (sq) =>
            sq.qualification.name.toUpperCase() === 'C-ARM' ||
            sq.qualification.code?.toUpperCase() === 'C-ARM',
        );
        if (!hasCArmCertification) {
          throw new BadRequestException(
            `Cannot assign staff ${staff.firstName} ${staff.lastName}. Technologist does not possess the mandatory C-Arm Certification.`,
          );
        }
      }
    }

    const request = await this.prisma.cArmRequest.create({
      data: {
        theatreRequestId: data.theatreRequestId,
        scheduledDatetime: new Date(data.scheduledDatetime),
        assignedStaffId: data.assignedStaffId || null,
        reminderSent: false,
        status: 'Created',
        theatreRoomId:
          data.theatreRoomId || parentCase.theatreRoom || parentCase.location,
        scheduledIncisionTime: new Date(data.scheduledDatetime),
        equipmentStatus: 'Pending',
        qualificationLock: lock,
        countdownAlertFired: false,
      },
    });

    await this.auditService.logEvent(
      'CARM_REQUEST_CREATED',
      actorId,
      { cArmRequestId: request.id, parentCaseId: data.theatreRequestId },
      `Subordinate C-Arm request ${request.id} created for theatre case ${data.theatreRequestId}.`,
    );

    return request;
  }

  // Explicitly bind an available, qualified C-Arm certified technologist to the operating room schedule slot
  async assign(actorId: string, id: string, data: { staffId: string }) {
    const request = await this.prisma.cArmRequest.findUnique({
      where: { id },
    });

    if (!request) {
      throw new NotFoundException(`C-Arm request with ID ${id} not found`);
    }

    this.validateTransition(request.status, 'Assigned');

    const staff = await this.prisma.staff.findUnique({
      where: { id: data.staffId },
      include: {
        staffQualifications: {
          include: { qualification: true },
        },
      },
    });

    if (!staff) {
      throw new NotFoundException(
        `Staff profile with ID ${data.staffId} not found`,
      );
    }

    if (request.qualificationLock) {
      const hasCArmCertification = staff.staffQualifications.some(
        (sq) =>
          sq.qualification.name.toUpperCase() === 'C-ARM' ||
          sq.qualification.code?.toUpperCase() === 'C-ARM',
      );
      if (!hasCArmCertification) {
        throw new BadRequestException(
          `Technologist ${staff.firstName} ${staff.lastName} does not possess the mandatory 'C-Arm Certification' (C-ARM) qualification required for this slot.`,
        );
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      // Release old staff if any
      if (request.assignedStaffId) {
        await tx.staff.update({
          where: { id: request.assignedStaffId },
          data: { availability: 'Available' },
        });
      }

      // Update C-Arm request
      const updatedRequest = await tx.cArmRequest.update({
        where: { id },
        data: {
          assignedStaffId: data.staffId,
          status: 'Assigned',
        },
      });

      // Update staff availability to Busy during surgical times
      await tx.staff.update({
        where: { id: data.staffId },
        data: { availability: 'Busy' },
      });

      return updatedRequest;
    });

    await this.auditService.logEvent(
      'CARM_STAFF_ASSIGNED',
      actorId,
      { cArmRequestId: id, staffId: data.staffId },
      `Staff clinician ${data.staffId} explicitly assigned to C-Arm request ${id}.`,
    );

    return updated;
  }

  // Fire real-time background notification or SMS alert pings to the assigned operator's device registrations
  async sendReminder(actorId: string, id: string) {
    const request = await this.prisma.cArmRequest.findUnique({
      where: { id },
      include: {
        assignedStaff: {
          include: { user: true },
        },
      },
    });

    if (!request) {
      throw new NotFoundException(`C-Arm request with ID ${id} not found`);
    }

    if (!request.assignedStaffId) {
      throw new BadRequestException(
        `Cannot send reminder: No technologist has been assigned to C-Arm request ${id}`,
      );
    }

    const userId = request.assignedStaff?.userId;
    if (userId) {
      try {
        await this.notificationService.queueAlert(
          'CARM_REMINDER',
          userId,
          'Surgical C-Arm Deployment Reminder',
          `You are assigned to operate the C-Arm in Theatre Room ${request.theatreRoomId || 'OR'} at ${request.scheduledDatetime.toISOString()}. Please ensure the equipment is deployed.`,
          {
            cArmRequestId: id,
            theatreRoomId: request.theatreRoomId || '',
          },
        );
      } catch (err: any) {
        this.logger.error(
          `Failed to queue BullMQ C-Arm notification reminder: ${err.message || err}`,
        );
      }
    } else {
      this.logger.warn(
        `No userId linked to staff assignee ${request.assignedStaffId}. SMS/App reminder skipped.`,
      );
    }

    const updated = await this.prisma.cArmRequest.update({
      where: { id },
      data: { reminderSent: true },
    });

    await this.auditService.logEvent(
      'CARM_REMINDER_SENT',
      actorId,
      { cArmRequestId: id, staffId: request.assignedStaffId },
      `C-Arm operator deployment reminder fired to staff ${request.assignedStaffId}.`,
    );

    return updated;
  }

  // Log successful surgical fluoroscopy execution and transition the workflow record to 'Completed'
  async complete(actorId: string, id: string) {
    const request = await this.prisma.cArmRequest.findUnique({
      where: { id },
    });

    if (!request) {
      throw new NotFoundException(`C-Arm request with ID ${id} not found`);
    }

    this.validateTransition(request.status, 'Completed');

    if (request.status === 'Completed') {
      return request;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const updatedReq = await tx.cArmRequest.update({
        where: { id },
        data: {
          status: 'Completed',
          equipmentStatus: 'Deployed',
        },
      });

      if (request.assignedStaffId) {
        await tx.staff.update({
          where: { id: request.assignedStaffId },
          data: {
            availability: 'Available',
            lastProcedureCompletedAt: new Date(),
          },
        });
      }

      return updatedReq;
    });

    await this.auditService.logEvent(
      'CARM_COMPLETED',
      actorId,
      { cArmRequestId: id },
      `C-Arm surgical fluoroscopy execution completed for request ${id}. Operator released.`,
    );

    return updated;
  }
}
