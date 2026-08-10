import {
  Injectable,
  OnModuleInit,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { IntegrationService } from '../integration/integration.service';
import { AuditService } from '../audit/audit.service';
import { AppGateway } from '../websocket/app.gateway';
import { validateBR003 } from '../common/business-rules.validator';

@Injectable()
export class TheatreService implements OnModuleInit {
  private readonly logger = new Logger(TheatreService.name);
  private countdownInterval: NodeJS.Timeout | null = null;
  private alertLogs: string[] = [];

  constructor(
    private prisma: PrismaService,
    private integrationService: IntegrationService,
    private auditService: AuditService,
    private gateway: AppGateway,
  ) {}

  onModuleInit() {
    this.startCountdownCheck();
  }

  // Start background interval to check countdown alerts (runs every 10s for real-time verification)
  startCountdownCheck() {
    if (this.countdownInterval) return;

    this.countdownInterval = setInterval(async () => {
      try {
        await this.checkUpcomingIncisions();
      } catch (err: any) {
        this.logger.warn(`[TheatreService] Incision sweep error (reconnecting): ${err?.message || err}`);
      }
    }, 10000);
  }

  async checkUpcomingIncisions() {
    const now = new Date();
    const targetTime = new Date(now.getTime() + 30 * 60 * 1000); // 30 minutes from now

    // Query assigned OR cases within 30 minutes that haven't fired alerts
    const upcomingTheatreRequests = await this.prisma.theatreRequest.findMany({
      where: {
        status: { in: ['Sent', 'Accepted', 'In Progress'] },
        countdownAlertFired: false,
        OR: [
          {
            scheduledTime: {
              lte: targetTime,
              gte: now,
            },
          },
          {
            scheduledDatetime: {
              lte: targetTime,
              gte: now,
            },
          },
        ],
      },
      include: {
        assignment: {
          include: {
            staff: true,
          },
        },
      },
    });

    for (const req of upcomingTheatreRequests) {
      if (req.assignment && req.assignment.staff) {
        const technologistName = `${req.assignment.staff.firstName} ${req.assignment.staff.lastName}`;
        const alertMsg = `[Surgical Countdown Alert] Incision in 30 minutes for Patient ${req.patientId} at Location ${req.location}. C-Arm must be deployed. Assigned Tech: ${technologistName}.`;

        console.warn(alertMsg);
        this.alertLogs.push(alertMsg);

        // Mark alert as fired
        await this.prisma.theatreRequest.update({
          where: { id: req.id },
          data: { countdownAlertFired: true },
        });

        // Set staff availability state to 'Busy' (high-priority track) if not already
        await this.prisma.staff.update({
          where: { id: req.assignment.assignedStaffId! },
          data: { availability: 'Busy' },
        });

        // Dispatch HL7 Countdown Alert Event
        await this.integrationService.dispatchHL7Event(
          'SURGICAL_COUNTDOWN_TRIGGERED',
          { requestId: req.id, patientId: req.patientId },
        );
      }
    }
  }

  // Fetch countdown alerts list
  getAlertLogs() {
    return this.alertLogs;
  }

  async findAll() {
    return this.prisma.theatreRequest.findMany({
      include: {
        assignment: {
          include: {
            staff: true,
          },
        },
        cArmRequests: true,
      },
      orderBy: {
        scheduledTime: 'asc',
      },
    });
  }

  // Chronological timeline feed of upcoming surgical operations requiring on-site imaging support
  async findSchedule() {
    return this.prisma.theatreRequest.findMany({
      where: {
        status: {
          notIn: ['Cancelled', 'Closed', 'Completed'],
        },
      },
      include: {
        assignment: {
          include: {
            staff: true,
          },
        },
        cArmRequests: {
          include: {
            assignedStaff: true,
          },
        },
      },
      orderBy: {
        scheduledDatetime: 'asc',
      },
    });
  }

  private validateTransition(currentStatus: string, newStatus: string) {
    const normalize = (status: string) => {
      if (status === 'Pending') return 'Scheduled';
      if (status === 'Sent') return 'Assigned';
      if (status === 'Accepted') return 'Confirmed';
      if (status === 'Processing') return 'In Progress';
      return status;
    };

    const cur = normalize(currentStatus);
    const next = normalize(newStatus);

    if (cur === next) return; // Allow duplicate status transitions as no-ops

    const VALID_TRANSITIONS: Record<string, string[]> = {
      Scheduled: ['Assigned', 'Cancelled'],
      Assigned: ['Confirmed', 'Scheduled', 'Cancelled'],
      Confirmed: ['In Progress', 'Cancelled'],
      'In Progress': ['Completed', 'Cancelled'],
      Completed: [],
      Cancelled: [],
    };

    const allowed = VALID_TRANSITIONS[cur] || [];
    if (!allowed.includes(next)) {
      throw new BadRequestException(
        `Invalid state transition for theatre request from ${currentStatus} to ${newStatus}`,
      );
    }
  }

  private validateCArmTransition(currentStatus: string, newStatus: string) {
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

  // Book a Theatre Case
  async create(data: {
    patientId?: string;
    accessionNumber?: string;
    location?: string;
    scheduledTime?: string;
    modality?: string;
    durationMinutes?: number;
    procedureName: string;
    theatreRoom: string;
    scheduledDatetime: string;
    requestingUserId?: string;
    cArmRequired?: boolean;
    notes?: string;
  }) {
    // BR-003 Validation
    validateBR003({
      scheduledDatetime:
        data.scheduledDatetime || data.scheduledTime || new Date(),
      durationMinutes: data.durationMinutes || 60,
      theatreRoom: data.theatreRoom || data.location || '',
    });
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
        'No system users found to book this surgical case',
      );
    }

    const accessionNumber =
      data.accessionNumber ||
      `ACC-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

    const modalityName = data.modality || 'XR';
    let modalityId: string | undefined = undefined;
    if (modalityName) {
      const dbModality = await this.prisma.modality.findUnique({
        where: { name: modalityName },
      });
      if (dbModality) {
        modalityId = dbModality.id;
      }
    }

    const scheduledDate = new Date(
      data.scheduledDatetime || data.scheduledTime || new Date(),
    );

    // Use transaction to ensure theatre request and linked C-Arm request are created atomically
    const newRequest = await this.prisma.$transaction(async (tx) => {
      const created = await tx.theatreRequest.create({
        data: {
          patientId: data.patientId || 'UNKNOWN',
          accessionNumber,
          location: data.location || data.theatreRoom,
          scheduledTime: scheduledDate,
          modality: modalityName,
          durationMinutes: data.durationMinutes || 60,
          status: 'Scheduled',
          countdownAlertFired: false,
          procedureName: data.procedureName,
          theatreRoom: data.theatreRoom,
          scheduledDatetime: scheduledDate,
          requestingUserId,
          modalityId,
          cArmRequired: data.cArmRequired || false,
          notes: data.notes || null,
        },
      });

      if (data.cArmRequired) {
        await tx.cArmRequest.create({
          data: {
            theatreRequestId: created.id,
            theatreRoomId: created.theatreRoom,
            scheduledIncisionTime: created.scheduledDatetime,
            equipmentStatus: 'Pending',
            qualificationLock: true,
            countdownAlertFired: false,
            scheduledDatetime: created.scheduledDatetime,
            status: 'Created',
          },
        });
      }

      return created;
    });

    // Sync with external RIS/HL7 systems based on administrative toggles
    await this.integrationService.syncWithRIS('theatre', newRequest);
    await this.integrationService.dispatchHL7Event('THEATRE_REQUEST_CREATED', {
      requestId: newRequest.id,
      patientId: newRequest.patientId,
    });

    // Audit Log
    await this.auditService.logEvent(
      'THEATRE_REQUEST_CREATED',
      requestingUserId,
      { requestId: newRequest.id, procedureName: data.procedureName },
      `Surgical theatre request ${newRequest.id} created: ${data.procedureName} scheduled at ${data.scheduledDatetime}.`,
    );

    this.gateway.broadcast('theatre_request_updated', newRequest);

    return newRequest;
  }

  // Update schedule booking
  async update(
    id: string,
    data: {
      scheduledDatetime?: string;
      scheduledTime?: string;
      theatreRoom?: string;
      location?: string;
      procedureName?: string;
      status?: string;
      cArmRequired?: boolean;
      notes?: string;
    },
    actorId?: string | null,
  ) {
    const req = await this.prisma.theatreRequest.findUnique({ where: { id } });
    if (!req) {
      throw new NotFoundException(`Theatre request with ID ${id} not found`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await tx.theatreRequest.findUnique({
        where: { id },
        include: { cArmRequests: true },
      });
      if (!current) {
        throw new NotFoundException(`Theatre request with ID ${id} not found`);
      }

      if (data.status) {
        this.validateTransition(current.status, data.status);
      }

      if (data.scheduledDatetime || data.scheduledTime || data.theatreRoom) {
        validateBR003({
          scheduledDatetime:
            data.scheduledDatetime ||
            data.scheduledTime ||
            current.scheduledDatetime ||
            current.scheduledTime,
          durationMinutes: current.durationMinutes || 60,
          theatreRoom:
            data.theatreRoom || current.theatreRoom || current.location || '',
        });
      }

      const updateData: any = { ...data };
      if (data.scheduledDatetime || data.scheduledTime) {
        const newTime = new Date(data.scheduledDatetime || data.scheduledTime!);
        updateData.scheduledTime = newTime;
        updateData.scheduledDatetime = newTime;
        updateData.countdownAlertFired = false;
      }

      if (data.theatreRoom) {
        updateData.location = data.theatreRoom;
      }

      const result = await tx.theatreRequest.update({
        where: { id },
        data: updateData,
      });

      // Handle C-Arm trigger lock updates
      const hasExistingCArm =
        current.cArmRequests && current.cArmRequests.length > 0;
      const willNeedCArm =
        data.cArmRequired !== undefined
          ? data.cArmRequired
          : current.cArmRequired;

      if (willNeedCArm && !hasExistingCArm) {
        await tx.cArmRequest.create({
          data: {
            theatreRequestId: result.id,
            theatreRoomId: result.theatreRoom,
            scheduledIncisionTime: result.scheduledDatetime,
            equipmentStatus: 'Pending',
            qualificationLock: true,
            countdownAlertFired: false,
            scheduledDatetime: result.scheduledDatetime,
            status: 'Created',
          },
        });
      } else if (!willNeedCArm && hasExistingCArm) {
        await tx.cArmRequest.deleteMany({
          where: { theatreRequestId: result.id },
        });
      } else if (willNeedCArm && hasExistingCArm) {
        await tx.cArmRequest.updateMany({
          where: { theatreRequestId: result.id },
          data: {
            theatreRoomId: result.theatreRoom,
            scheduledIncisionTime: result.scheduledDatetime,
            scheduledDatetime: result.scheduledDatetime,
          },
        });
      }

      return result;
    });

    // Sync HL7 update event
    await this.integrationService.dispatchHL7Event('THEATRE_REQUEST_UPDATED', {
      requestId: id,
      status: updated.status,
    });

    // Audit Log
    const actor = actorId || req.requestingUserId;
    await this.auditService.logEvent(
      'THEATRE_REQUEST_UPDATED',
      actor,
      { requestId: id, changes: data },
      `Theatre request ${id} schedule details updated.`,
    );

    this.gateway.broadcast('theatre_request_updated', updated);

    return updated;
  }

  // Cancel surgical request state
  async cancelCase(id: string, actorId: string | null) {
    const req = await this.prisma.theatreRequest.findUnique({
      where: { id },
      include: { assignment: true },
    });
    if (!req) {
      throw new NotFoundException(`Theatre request with ID ${id} not found`);
    }

    this.validateTransition(req.status, 'Cancelled');

    const updated = await this.prisma.$transaction(async (tx) => {
      const updatedReq = await tx.theatreRequest.update({
        where: { id },
        data: {
          status: 'Cancelled',
        },
      });

      // Cancel all linked C-Arm requests too
      await tx.cArmRequest.updateMany({
        where: { theatreRequestId: id },
        data: { status: 'Cancelled', equipmentStatus: 'Cancelled' },
      });

      if (req.assignment) {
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
      'THEATRE_REQUEST_CANCELLED',
      actorId,
      { requestId: id },
      `Theatre request ${id} cancelled. Staff released if assigned.`,
    );

    if (req.assignment) {
      const updatedAssignment = await this.prisma.assignment.findUnique({
        where: { id: req.assignment.id },
      });
      this.gateway.broadcast('assignment_updated', updatedAssignment);
    }
    this.gateway.broadcast('theatre_request_updated', updated);

    return updated;
  }

  // Create CArmRequest coverage linked to a TheatreRequest
  async createCArmRequest(
    theatreRequestId: string,
    data: {
      theatreRoomId?: string;
      scheduledIncisionTime?: string;
      qualificationLock?: boolean;
    },
  ) {
    const theatreRequest = await this.prisma.theatreRequest.findUnique({
      where: { id: theatreRequestId },
      include: {
        assignment: {
          include: {
            staff: {
              include: {
                staffQualifications: {
                  include: { qualification: true },
                },
              },
            },
          },
        },
      },
    });

    if (!theatreRequest) {
      throw new NotFoundException(
        `Theatre request with ID ${theatreRequestId} not found`,
      );
    }

    const lock =
      data.qualificationLock !== undefined ? data.qualificationLock : true;

    // Advanced Surgical Qualification Validation Guard check
    if (lock && theatreRequest.assignment?.staff) {
      const staff = theatreRequest.assignment.staff;
      const hasCArmCertification = staff.staffQualifications.some(
        (sq) =>
          sq.qualification.name.toUpperCase() === 'C-ARM' ||
          sq.qualification.code?.toUpperCase() === 'C-ARM',
      );
      if (!hasCArmCertification) {
        throw new BadRequestException(
          `Cannot request qualification-locked C-Arm coverage. The currently assigned technologist (${staff.firstName} ${staff.lastName}) does not possess the mandatory 'C-Arm Certification' (C-ARM).`,
        );
      }
    }

    const cArmRequest = await this.prisma.cArmRequest.create({
      data: {
        theatreRequestId,
        theatreRoomId: data.theatreRoomId || theatreRequest.location,
        scheduledIncisionTime: new Date(
          data.scheduledIncisionTime || theatreRequest.scheduledTime,
        ),
        equipmentStatus: 'Pending',
        qualificationLock: lock,
        countdownAlertFired: false,
        scheduledDatetime: new Date(
          data.scheduledIncisionTime ||
            theatreRequest.scheduledDatetime ||
            theatreRequest.scheduledTime,
        ),
        assignedStaffId: theatreRequest.assignment?.assignedStaffId,
        status: 'Created',
      },
    });

    // Sync HL7 event
    await this.integrationService.dispatchHL7Event('C_ARM_REQUEST_CREATED', {
      cArmRequestId: cArmRequest.id,
      theatreRequestId: theatreRequest.id,
    });

    const updatedTheatreRequest = await this.prisma.theatreRequest.findUnique({
      where: { id: theatreRequestId },
      include: { cArmRequests: true },
    });
    this.gateway.broadcast('theatre_request_updated', updatedTheatreRequest);

    return cArmRequest;
  }

  // Update CArmRequest equipment status or lifecycle status
  async updateCArmStatus(cArmRequestId: string, status: string) {
    const cArmReq = await this.prisma.cArmRequest.findUnique({
      where: { id: cArmRequestId },
    });
    if (!cArmReq) {
      throw new NotFoundException(
        `C-Arm request with ID ${cArmRequestId} not found`,
      );
    }

    const isLifecycleStatus = [
      'Created',
      'Assigned',
      'Confirmed',
      'In Progress',
      'Completed',
      'Cancelled',
    ].includes(status);
    const isEquipmentStatus = ['Pending', 'Deployed', 'Maintenance'].includes(
      status,
    );

    if (!isLifecycleStatus && !isEquipmentStatus) {
      throw new BadRequestException(
        `Invalid status or equipment status: ${status}`,
      );
    }

    const updateData: any = {};
    if (isLifecycleStatus) {
      this.validateCArmTransition(cArmReq.status, status);
      updateData.status = status;
      if (status === 'Completed') {
        updateData.equipmentStatus = 'Deployed';
      } else if (status === 'Cancelled') {
        updateData.equipmentStatus = 'Cancelled';
      }
    }
    if (isEquipmentStatus) {
      updateData.equipmentStatus = status;
      if (status === 'Deployed') {
        updateData.status = 'Completed';
      }
    }

    const updated = await this.prisma.cArmRequest.update({
      where: { id: cArmRequestId },
      data: updateData,
    });

    // Sync HL7 event
    await this.integrationService.dispatchHL7Event('C_ARM_STATUS_UPDATED', {
      cArmRequestId,
      status: updated.equipmentStatus,
    });

    const updatedTheatreRequest = await this.prisma.theatreRequest.findUnique({
      where: { id: updated.theatreRequestId },
      include: { cArmRequests: true },
    });
    this.gateway.broadcast('theatre_request_updated', updatedTheatreRequest);

    return updated;
  }
}
