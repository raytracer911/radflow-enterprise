import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RouterService } from '../router/router.service';
import { IntegrationService } from '../integration/integration.service';
import { AuditService } from '../audit/audit.service';
import { AppGateway } from '../websocket/app.gateway';
import { NotificationService } from '../notification/notification.service';
import { EmergencyPriority } from '@prisma/client';
import { validateBR002 } from '../common/business-rules.validator';

@Injectable()
export class EmergencyService {
  constructor(
    private prisma: PrismaService,
    private routerService: RouterService,
    private integrationService: IntegrationService,
    private auditService: AuditService,
    private gateway: AppGateway,
    private notificationService: NotificationService,
  ) {}

  private validateTransition(currentStatus: string, newStatus: string) {
    const normalize = (status: string) => {
      if (status === 'Pending') return 'Created';
      if (status === 'Sent') return 'Assigned';
      if (status === 'Processing') return 'In Progress';
      return status;
    };

    const cur = normalize(currentStatus);
    const next = normalize(newStatus);

    if (cur === next) return; // Allow duplicate status transitions as no-ops

    const VALID_TRANSITIONS: Record<string, string[]> = {
      Created: ['Assigned', 'Cancelled'],
      Assigned: ['Accepted', 'Created', 'Cancelled', 'Escalated'],
      Accepted: ['In Progress', 'Cancelled', 'Escalated'],
      'In Progress': ['Completed', 'Cancelled'],
      Completed: ['Closed'],
      Escalated: ['Assigned', 'Created', 'Cancelled'],
      Closed: [],
      Cancelled: [],
    };

    const allowed = VALID_TRANSITIONS[cur] || [];
    if (!allowed.includes(next)) {
      throw new BadRequestException(
        `Invalid state transition for emergency request from ${currentStatus} to ${newStatus}`,
      );
    }
  }

  async findAll() {
    return this.prisma.emergencyRequest.findMany({
      include: {
        assignment: {
          include: {
            staff: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  // Active un-closed queue paginated and sorted by priority (Critical Trauma 1 at top)
  async findAllUnclosed(page: number, limit: number) {
    const skip = (page - 1) * limit;
    const take = limit;

    const where = {
      status: {
        notIn: ['Completed', 'Closed', 'Cancelled'],
      },
    };

    const [requests, total] = await Promise.all([
      this.prisma.emergencyRequest.findMany({
        where,
        skip,
        take,
        include: {
          assignment: {
            include: {
              staff: true,
            },
          },
        },
        orderBy: [
          { triagePriority: 'asc' }, // Level 1 (Critical) -> Level 2 (High) -> Level 3 (Urgent)
          { createdAt: 'desc' },
        ],
      }),
      this.prisma.emergencyRequest.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      requests,
      meta: {
        total,
        page,
        limit,
        totalPages,
      },
    };
  }

  // Fetch all requests (including completed/closed) paginated
  async findAllRequests(page: number, limit: number) {
    const skip = (page - 1) * limit;
    const take = limit;

    const [requests, total] = await Promise.all([
      this.prisma.emergencyRequest.findMany({
        skip,
        take,
        include: {
          assignment: {
            include: {
              staff: true,
            },
          },
        },
        orderBy: [{ triagePriority: 'asc' }, { createdAt: 'desc' }],
      }),
      this.prisma.emergencyRequest.count(),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      requests,
      meta: {
        total,
        page,
        limit,
        totalPages,
      },
    };
  }

  // Fetch absolute clinical parameters for a specific emergency case
  async findOne(id: string) {
    const req = await this.prisma.emergencyRequest.findUnique({
      where: { id },
      include: {
        assignment: {
          include: {
            staff: true,
          },
        },
      },
    });

    if (!req) {
      throw new NotFoundException(`Emergency request with ID ${id} not found`);
    }

    return req;
  }

  // Create ED Trauma Request (Bypass standard queue, auto-assign immediately if Critical)
  async create(data: {
    patientIdentifier: string;
    location: string;
    requestType?: string;
    priority?: 'Critical' | 'High' | 'Normal';
    requestedModality?: string;
    notes?: string;
    // Compatibility fields
    patientId?: string;
    accessionNumber?: string;
    modality?: string;
    triagePriority?: number;
    urgencyLevel?: string;
    durationMinutes?: number;
    requestingUserId?: string;
  }) {
    // BR-002 Validation
    await validateBR002(this.prisma, {
      location: data.location,
      priority:
        data.priority ||
        (data.triagePriority === 1
          ? 'Critical'
          : data.triagePriority === 2
            ? 'High'
            : 'Normal') ||
        data.urgencyLevel,
      requestingUserId: data.requestingUserId,
    });
    const patientIdentifier = data.patientIdentifier || 'UNKNOWN';
    const patientId = data.patientId || patientIdentifier;
    const accessionNumber =
      data.accessionNumber ||
      `ACC-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

    const finalPriorityValue =
      data.priority ||
      (data.triagePriority === 1
        ? 'Critical'
        : data.triagePriority === 2
          ? 'High'
          : 'Normal');
    const dbPriority =
      finalPriorityValue === 'Critical'
        ? EmergencyPriority.Critical
        : finalPriorityValue === 'High'
          ? EmergencyPriority.High
          : EmergencyPriority.Normal;

    const triagePriority =
      data.triagePriority ||
      (dbPriority === EmergencyPriority.Critical
        ? 1
        : dbPriority === EmergencyPriority.High
          ? 2
          : 3);
    const urgencyLevel = data.urgencyLevel || finalPriorityValue;
    const modality = data.requestedModality || data.modality || 'CT';
    const requestType = data.requestType || 'Diagnostic Scan';

    // Resolve default requestingUserId (fallback to system admin)
    let requestingUserId = data.requestingUserId;
    if (!requestingUserId) {
      const adminUser = await this.prisma.user.findFirst({
        where: {
          role: {
            name: 'Administrator',
          },
        },
      });
      requestingUserId =
        adminUser?.id || (await this.prisma.user.findFirst())?.id;
    }
    if (!requestingUserId) {
      throw new BadRequestException(
        'No system users found to request this emergency case',
      );
    }

    let modalityId: string | undefined = undefined;
    const dbModality = await this.prisma.modality.findUnique({
      where: { name: modality },
    });
    if (dbModality) {
      modalityId = dbModality.id;
    }

    // 1. Create the Emergency Request record (Default status is Created)
    const newRequest = await this.prisma.emergencyRequest.create({
      data: {
        patientId,
        accessionNumber,
        location: data.location,
        modality,
        triagePriority,
        durationMinutes: data.durationMinutes || 60,
        status: 'Created',
        isAcknowledged: false,
        patientIdentifier,
        requestingUserId,
        urgencyLevel,
        modalityId,
        requestType,
        priority: dbPriority,
        requestedModality: modality,
        notes: data.notes || null,
      },
    });

    console.log(
      `[Bypass Gate] Emergency request ${newRequest.id} created (Priority: ${dbPriority}).`,
    );

    // 2. Bypass Rule: Immediate auto-assignment if Critical priority
    let routingResult: any = null;
    if (dbPriority === EmergencyPriority.Critical) {
      console.log(
        `[Bypass Gate] Bypassing standard queues for Critical priority request ${newRequest.id}. Triggering immediate auto-route.`,
      );
      try {
        routingResult = await this.routerService.assignRequest(
          newRequest.id,
          'emergency',
          requestingUserId,
        );
        console.log(
          `[Bypass Gate] Emergency request ${newRequest.id} successfully auto-assigned to candidate.`,
        );
      } catch (err) {
        console.warn(
          `[Bypass Gate warning] Immediate routing failed: ${err instanceof Error ? err.message : String(err)}. Keeping pending.`,
        );
      }
    }

    // 3. Sync with external RIS/HL7 systems based on administrative toggles
    await this.integrationService.syncWithRIS('emergency', newRequest);
    await this.integrationService.dispatchHL7Event(
      'EMERGENCY_REQUEST_CREATED',
      { requestId: newRequest.id, patientId: newRequest.patientId },
    );

    // 4. Audit Trail
    await this.auditService.logEvent(
      'EMERGENCY_REQUEST_CREATED',
      requestingUserId,
      { requestId: newRequest.id, patientId: newRequest.patientId },
      `Emergency trauma request ${newRequest.id} created for patient ${patientId} (Priority: ${dbPriority}).`,
    );

    // 5. Escalation timer matrix for Critical requests
    if (dbPriority === EmergencyPriority.Critical) {
      this.initializeEscalationTimer(newRequest.id, requestingUserId);
    }

    this.gateway.broadcast('emergency_request_updated', newRequest);
    this.gateway.broadcast('Emergency Created', newRequest);
    this.gateway.broadcast('Emergency Updated', newRequest);

    return {
      request: newRequest,
      routingResult,
    };
  }

  // Acknowledge assignment
  async acknowledge(id: string) {
    const req = await this.prisma.emergencyRequest.findUnique({
      where: { id },
      include: {
        assignment: true,
      },
    });

    if (!req) {
      throw new NotFoundException(`Emergency request with ID ${id} not found`);
    }

    if (req.isAcknowledged) {
      return req;
    }

    this.validateTransition(req.status, 'Accepted');

    const updated = await this.prisma.emergencyRequest.update({
      where: { id },
      data: {
        isAcknowledged: true,
        acknowledgedAt: new Date(),
        status: 'Accepted',
      },
    });

    // Update technologist availability to Busy and procedure timestamp
    if (req.assignment) {
      await this.prisma.staff.update({
        where: { id: req.assignment.assignedStaffId! },
        data: {
          availability: 'Busy',
          lastProcedureCompletedAt: new Date(),
        },
      });

      await this.prisma.assignment.update({
        where: { id: req.assignment.id },
        data: {
          status: 'Accepted',
        },
      });

      const staffUser = await this.prisma.staff.findUnique({
        where: { id: req.assignment.assignedStaffId! },
        select: { userId: true },
      });
      const actorUserId = staffUser?.userId || req.assignment.createdBy;

      await this.prisma.assignmentHistory.create({
        data: {
          assignmentId: req.assignment.id,
          oldStatus: req.assignment.status,
          newStatus: 'Accepted',
          changedBy: actorUserId,
          reason: 'Request acknowledged',
        },
      });

      await this.auditService.logEvent(
        'EMERGENCY_REQUEST_ACKNOWLEDGED',
        actorUserId,
        { requestId: id, assignmentId: req.assignment.id },
        `Emergency request ${id} acknowledged by radiographer.`,
      );
    }

    // Sync HL7 acknowledgement event
    await this.integrationService.dispatchHL7Event(
      'EMERGENCY_REQUEST_ACKNOWLEDGED',
      { requestId: id },
    );

    console.log(
      `[Acknowledge success] Request ${id} acknowledged by technologist.`,
    );

    if (req.assignment) {
      const updatedAssignment = await this.prisma.assignment.findUnique({
        where: { id: req.assignment.id },
      });
      this.gateway.broadcast('assignment_updated', updatedAssignment);
      this.gateway.broadcast('Assignment Updated', updatedAssignment);
    }
    this.gateway.broadcast('emergency_request_updated', updated);
    this.gateway.broadcast('Emergency Updated', updated);

    return updated;
  }

  // Complete procedure
  async complete(id: string) {
    const req = await this.prisma.emergencyRequest.findUnique({
      where: { id },
      include: {
        assignment: true,
      },
    });

    if (!req) {
      throw new NotFoundException(`Emergency request with ID ${id} not found`);
    }

    this.validateTransition(req.status, 'Completed');

    const updated = await this.prisma.emergencyRequest.update({
      where: { id },
      data: {
        status: 'Completed',
      },
    });

    // Reset technologist availability to Available
    if (req.assignment) {
      await this.prisma.staff.update({
        where: { id: req.assignment.assignedStaffId! },
        data: {
          availability: 'Available',
          lastProcedureCompletedAt: new Date(),
        },
      });

      await this.prisma.assignment.update({
        where: { id: req.assignment.id },
        data: {
          status: 'Completed',
          completedAt: new Date(),
        },
      });

      const staffUser = await this.prisma.staff.findUnique({
        where: { id: req.assignment.assignedStaffId! },
        select: { userId: true },
      });
      const actorUserId = staffUser?.userId || req.assignment.createdBy;

      await this.prisma.assignmentHistory.create({
        data: {
          assignmentId: req.assignment.id,
          oldStatus: req.assignment.status,
          newStatus: 'Completed',
          changedBy: actorUserId,
          reason: 'Request completed',
        },
      });

      await this.auditService.logEvent(
        'EMERGENCY_REQUEST_COMPLETED',
        actorUserId,
        { requestId: id, assignmentId: req.assignment.id },
        `Emergency procedure for request ${id} marked completed.`,
      );
    }

    // Sync HL7 completed event
    await this.integrationService.dispatchHL7Event(
      'EMERGENCY_REQUEST_COMPLETED',
      { requestId: id },
    );

    if (req.assignment) {
      const updatedAssignment = await this.prisma.assignment.findUnique({
        where: { id: req.assignment.id },
      });
      this.gateway.broadcast('assignment_updated', updatedAssignment);
      this.gateway.broadcast('Assignment Updated', updatedAssignment);
    }
    this.gateway.broadcast('emergency_request_updated', updated);
    this.gateway.broadcast('Emergency Updated', updated);

    return updated;
  }

  // Programmatically trigger SLA breach escalation loop
  async escalate(id: string, actorId: string | null) {
    const req = await this.prisma.emergencyRequest.findUnique({
      where: { id },
    });
    if (!req) {
      throw new NotFoundException(`Emergency request with ID ${id} not found`);
    }

    this.validateTransition(req.status, 'Escalated');

    const updated = await this.prisma.emergencyRequest.update({
      where: { id },
      data: {
        status: 'Escalated',
        isEscalated: true,
        escalatedAt: new Date(),
      },
    });

    await this.auditService.logEvent(
      'EMERGENCY_ESCALATED',
      actorId,
      { requestId: id },
      `Emergency request ${id} has breached SLA responses and was escalated.`,
    );

    this.gateway.broadcast('emergency_request_updated', updated);
    this.gateway.broadcast('Emergency Updated', updated);
    this.gateway.broadcast('Escalation Triggered', updated);

    return updated;
  }

  // Archive the emergency request record cleanly once diagnostic imaging captures are successfully processed
  async close(id: string, actorId: string | null) {
    const req = await this.prisma.emergencyRequest.findUnique({
      where: { id },
      include: { assignment: true },
    });
    if (!req) {
      throw new NotFoundException(`Emergency request with ID ${id} not found`);
    }

    this.validateTransition(req.status, 'Closed');

    const updated = await this.prisma.$transaction(async (tx) => {
      const updatedReq = await tx.emergencyRequest.update({
        where: { id },
        data: { status: 'Closed' },
      });

      if (
        req.assignment &&
        req.assignment.status !== 'Completed' &&
        req.assignment.status !== 'Cancelled' &&
        req.assignment.status !== 'Closed'
      ) {
        await tx.assignment.update({
          where: { id: req.assignment.id },
          data: { status: 'Closed', completedAt: new Date() },
        });

        if (req.assignment.assignedStaffId) {
          await tx.staff.update({
            where: { id: req.assignment.assignedStaffId },
            data: { availability: 'Available' },
          });
        }
      }

      return updatedReq;
    });

    await this.auditService.logEvent(
      'EMERGENCY_CLOSED',
      actorId,
      { requestId: id },
      `Emergency request ${id} was closed and archived.`,
    );

    if (req.assignment) {
      const updatedAssignment = await this.prisma.assignment.findUnique({
        where: { id: req.assignment.id },
      });
      this.gateway.broadcast('assignment_updated', updatedAssignment);
      this.gateway.broadcast('Assignment Updated', updatedAssignment);
    }
    this.gateway.broadcast('emergency_request_updated', updated);
    this.gateway.broadcast('Emergency Updated', updated);

    return updated;
  }

  // Cancel the emergency request record cleanly
  async cancel(id: string, actorId: string | null) {
    const req = await this.prisma.emergencyRequest.findUnique({
      where: { id },
      include: { assignment: true },
    });
    if (!req) {
      throw new NotFoundException(`Emergency request with ID ${id} not found`);
    }

    this.validateTransition(req.status, 'Cancelled');

    const updated = await this.prisma.$transaction(async (tx) => {
      const updatedReq = await tx.emergencyRequest.update({
        where: { id },
        data: { status: 'Cancelled' },
      });

      if (
        req.assignment &&
        req.assignment.status !== 'Completed' &&
        req.assignment.status !== 'Cancelled' &&
        req.assignment.status !== 'Closed'
      ) {
        await tx.assignment.update({
          where: { id: req.assignment.id },
          data: { status: 'Cancelled' },
        });

        if (req.assignment.assignedStaffId) {
          await tx.staff.update({
            where: { id: req.assignment.assignedStaffId },
            data: { availability: 'Available' },
          });
        }
      }

      return updatedReq;
    });

    await this.auditService.logEvent(
      'EMERGENCY_CANCELLED',
      actorId,
      { requestId: id },
      `Emergency request ${id} was cancelled.`,
    );

    if (req.assignment) {
      const updatedAssignment = await this.prisma.assignment.findUnique({
        where: { id: req.assignment.id },
      });
      this.gateway.broadcast('assignment_updated', updatedAssignment);
      this.gateway.broadcast('Assignment Updated', updatedAssignment);
    }
    this.gateway.broadcast('emergency_request_updated', updated);
    this.gateway.broadcast('Emergency Updated', updated);

    return updated;
  }

  // 5-Minute response escalation tracking for Critical priority
  private initializeEscalationTimer(requestId: string, actorId: string | null) {
    // Check in 2.5 minutes (150s) to send early reminder notifications
    setTimeout(async () => {
      const req = await this.prisma.emergencyRequest.findUnique({
        where: { id: requestId },
        include: { assignment: true },
      });
      if (
        req &&
        !req.isAcknowledged &&
        req.status !== 'Completed' &&
        req.status !== 'Closed' &&
        req.status !== 'Cancelled'
      ) {
        console.warn(
          `[2.5m Escalation Alert] Request ${req.id} (Critical) is UNACKNOWLEDGED. Sending reminders.`,
        );

        if (req.assignment?.assignedStaffId) {
          const staff = await this.prisma.staff.findUnique({
            where: { id: req.assignment.assignedStaffId },
            select: { userId: true },
          });
          if (staff?.userId) {
            await this.notificationService
              .queueAlert(
                'USER_REMINDER_LEVEL_1',
                staff.userId,
                'Reminder: Pending Case Assignment',
                `Critical trauma request ${req.id} requires acknowledgment. Please respond immediately.`,
                { parentNotificationId: req.id },
              )
              .catch(() => {});
          }
        }

        // Check in another 2.5 minutes (5 minutes total) for the timeout breach
        setTimeout(async () => {
          const reqFinal = await this.prisma.emergencyRequest.findUnique({
            where: { id: requestId },
            include: { assignment: true },
          });
          if (
            reqFinal &&
            !reqFinal.isAcknowledged &&
            reqFinal.status !== 'Completed' &&
            reqFinal.status !== 'Closed' &&
            reqFinal.status !== 'Cancelled'
          ) {
            console.error(
              `[5m Escalation Failure] Request ${reqFinal.id} ignored for 5m. Escalating directly to supervisor!`,
            );

            try {
              await this.escalate(requestId, actorId);
            } catch (e) {}

            // Reassign automatically
            if (reqFinal.assignment) {
              const staffUser = await this.prisma.staff.findUnique({
                where: { id: reqFinal.assignment.assignedStaffId! },
                select: { userId: true },
              });
              const userId = staffUser?.userId || reqFinal.assignment.createdBy;
              try {
                await this.routerService.reassign(
                  reqFinal.assignment.id,
                  userId,
                  `SLA Breach: 5-minute response timeout`,
                );
              } catch (err: any) {
                console.error(
                  `[5m Escalation Reassignment Failure]: ${err.message}`,
                );
              }
            }
          }
        }, 150000); // 150s
      }
    }, 150000); // 150s
  }
}
