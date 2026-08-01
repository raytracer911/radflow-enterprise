import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RouterService } from '../router/router.service';
import { AuditService } from '../audit/audit.service';
import { AppGateway } from '../websocket/app.gateway';
import { WorkflowService, AssignmentState } from '../workflow/workflow.service';
import { NotificationService } from '../notification/notification.service';
import {
  validateBR001,
  validateBR004,
} from '../common/business-rules.validator';

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => RouterService))
    private readonly routerService: RouterService,
    private readonly auditService: AuditService,
    private readonly gateway: AppGateway,
    private readonly workflowService: WorkflowService,
    @Inject(forwardRef(() => NotificationService))
    private readonly notificationService: NotificationService,
  ) {}

  // POST /: Instantiate a new base assignment entry mapping out the type, target clinician, status, and initial urgency tracking metrics.
  async createAssignment(
    actorId: string,
    data: {
      assignmentType: string;
      assignedStaffId?: string;
      priority: string;
      status: string;
    },
  ) {
    // Validate creation
    await this.workflowService.assignmentStateMachine.transition(
      'Created',
      data.status as AssignmentState,
      {},
    );

    // BR-001 Validation
    await validateBR001(this.prisma, {
      assignedStaffId: data.assignedStaffId,
      assignmentType: data.assignmentType,
    });

    // BR-004 Validation
    if (
      data.assignedStaffId &&
      (data.assignmentType.toUpperCase() === 'C_ARM' ||
        data.assignmentType.toUpperCase() === 'C-ARM')
    ) {
      await validateBR004(this.prisma, data.assignedStaffId);
    }

    const assignment = await this.prisma.assignment.create({
      data: {
        assignmentType: data.assignmentType,
        assignedStaffId: data.assignedStaffId || null,
        priority: data.priority,
        status: data.status,
        createdBy: actorId,
      },
    });

    if (
      data.assignedStaffId &&
      (data.status === 'Assigned' || data.status === 'Sent')
    ) {
      await this.prisma.staff.update({
        where: { id: data.assignedStaffId },
        data: { availability: 'Busy' },
      });
    }

    await this.auditService.logEvent(
      'ASSIGNMENT_CREATED',
      actorId,
      { assignmentId: assignment.id, data },
      `Base assignment ${assignment.id} created manually.`,
    );

    this.gateway.broadcast('assignment_updated', assignment);
    this.gateway.broadcast('Assignment Created', assignment);
    this.gateway.broadcast('Assignment Updated', assignment);

    return assignment;
  }

  // POST /auto: Trigger the backend multi-weighted allocation engine
  async autoAssign(
    actorId: string,
    data: { requestId: string; requestType: 'theatre' | 'emergency' },
  ) {
    const result = await this.routerService.assignRequest(
      data.requestId,
      data.requestType,
      actorId,
    );

    if (result.escalated) {
      await this.auditService.logEvent(
        'AUTO_ASSIGN_FALLBACK',
        actorId,
        { requestId: data.requestId, requestType: data.requestType },
        `No candidates available. Request escalated to Unassigned_Escalated.`,
      );
      return result;
    }

    await this.auditService.logEvent(
      'AUTO_ASSIGN_TRIGGERED',
      actorId,
      {
        requestId: data.requestId,
        requestType: data.requestType,
        assignmentId: result.assignment?.id,
      },
      `Auto-assignment triggered for ${data.requestType} request ${data.requestId}.`,
    );

    return result;
  }

  // POST /manual: Explicit supervisor directive overriding automatic routing pipelines
  async manualAssign(
    actorId: string,
    data: {
      requestId: string;
      requestType: 'theatre' | 'emergency';
      staffId: string;
      reason: string;
    },
  ) {
    // BR-001 Validation
    await validateBR001(this.prisma, {
      assignedStaffId: data.staffId,
      assignmentType: data.requestType === 'theatre' ? 'THEATRE' : 'EMERGENCY',
    });

    // BR-004 Validation
    if (data.requestType === 'theatre') {
      const req = await this.prisma.theatreRequest.findUnique({
        where: { id: data.requestId },
        include: { cArmRequests: true },
      });
      const requiresCArm =
        req?.cArmRequests?.some((c: any) => c.qualificationLock) ||
        req?.cArmRequired;
      if (requiresCArm) {
        await validateBR004(this.prisma, data.staffId);
      }
    }

    const result = await this.routerService.manualOverride(
      data.requestId,
      data.requestType,
      data.staffId,
      actorId,
      data.reason,
    );

    await this.auditService.logEvent(
      'MANUAL_ASSIGN_TRIGGERED',
      actorId,
      {
        requestId: data.requestId,
        requestType: data.requestType,
        staffId: data.staffId,
        reason: data.reason,
      },
      `Manual assignment override triggered for ${data.requestType} request ${data.requestId} (Staff: ${data.staffId}).`,
    );

    return result;
  }

  // PATCH /:id/reassign: Clear previous clinician bindings and route the task to a fresh technologist record.
  async reassign(
    actorId: string,
    id: string,
    data: { staffId?: string; reason?: string },
  ) {
    if (!data.reason || data.reason.trim() === '') {
      throw new BadRequestException(
        'Reassigning an assignment requires an override reason payload',
      );
    }

    const assignment = await this.prisma.assignment.findUnique({
      where: { id },
      include: {
        theatreRequest: true,
        emergencyRequest: true,
      },
    });

    if (!assignment) {
      throw new NotFoundException(`Assignment with ID ${id} not found`);
    }

    if (
      assignment.status === 'Completed' ||
      assignment.status === 'Cancelled'
    ) {
      throw new BadRequestException(
        `Cannot reassign completed or cancelled assignments`,
      );
    }

    const linkedRequest =
      assignment.theatreRequest || assignment.emergencyRequest;
    const requestType = assignment.theatreRequest ? 'theatre' : 'emergency';

    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Release previous clinician if bound
      if (assignment.assignedStaffId) {
        await tx.staff.update({
          where: { id: assignment.assignedStaffId },
          data: { availability: 'Available' },
        });
      }

      // If manual target clinician is provided
      if (data.staffId) {
        // BR-001 Validation
        await validateBR001(tx, {
          assignedStaffId: data.staffId,
          assignmentType: assignment.assignmentType,
        });

        // BR-004 Validation
        const typeUpper = assignment.assignmentType
          ? assignment.assignmentType.toUpperCase()
          : '';
        if (typeUpper === 'C_ARM' || typeUpper === 'C-ARM') {
          await validateBR004(tx, data.staffId);
        }

        await this.workflowService.assignmentStateMachine.transition(
          assignment.status as AssignmentState,
          'Sent',
          {},
        );

        // Update current assignment status and staff ID
        const updatedAssignment = await tx.assignment.update({
          where: { id },
          data: {
            assignedStaffId: data.staffId,
            status: 'Sent',
            reassignmentCount: { increment: 1 },
          },
        });

        // Set new staff availability to Busy
        await tx.staff.update({
          where: { id: data.staffId },
          data: { availability: 'Busy' },
        });

        // Update Request status
        if (assignment.theatreRequest) {
          await tx.theatreRequest.update({
            where: { id: assignment.theatreRequest.id },
            data: { status: 'Sent' },
          });
        } else if (assignment.emergencyRequest) {
          await tx.emergencyRequest.update({
            where: { id: assignment.emergencyRequest.id },
            data: { status: 'Sent' },
          });
        }

        // Log history entry
        await tx.assignmentHistory.create({
          data: {
            assignmentId: id,
            oldStatus: assignment.status,
            newStatus: 'Sent',
            changedBy: actorId,
            reason:
              data.reason || 'Reassigned manually to a different clinician',
          },
        });

        return { assignment: updatedAssignment, mode: 'MANUAL' };
      } else {
        // If auto-reassignment: cancel the current assignment and trigger a fresh auto assignment
        if (!linkedRequest) {
          throw new BadRequestException(
            'Cannot auto-reassign an assignment without a linked request',
          );
        }

        await this.workflowService.assignmentStateMachine.transition(
          assignment.status as AssignmentState,
          'Cancelled',
          {},
        );

        // Cancel the current assignment record
        const cancelledAssignment = await tx.assignment.update({
          where: { id },
          data: {
            status: 'Cancelled',
            reassignmentCount: { increment: 1 },
          },
        });

        // Clear assignment binding on the request and set request back to Pending
        if (assignment.theatreRequest) {
          await tx.theatreRequest.update({
            where: { id: linkedRequest.id },
            data: { status: 'Pending', assignmentId: null },
          });
        } else {
          await tx.emergencyRequest.update({
            where: { id: linkedRequest.id },
            data: { status: 'Pending', assignmentId: null },
          });
        }

        // Log history entry
        await tx.assignmentHistory.create({
          data: {
            assignmentId: id,
            oldStatus: assignment.status,
            newStatus: 'Cancelled',
            changedBy: actorId,
            reason: data.reason || 'Cancelled for auto-reassignment routing',
          },
        });

        return {
          cancelledAssignmentId: id,
          requestToReassign: linkedRequest.id,
          requestType,
          mode: 'AUTO',
        };
      }
    });

    // If auto mode, run the routing engine outside the transaction block to avoid locking constraints
    if (result.mode === 'AUTO') {
      const routingResult = await this.routerService.assignRequest(
        result.requestToReassign!,
        result.requestType as 'theatre' | 'emergency',
        actorId,
      );

      if (routingResult.escalated) {
        await this.auditService.logEvent(
          'ASSIGNMENT_REASSIGN_FAILED',
          actorId,
          { assignmentId: id, mode: 'AUTO', reason: data.reason },
          `Auto-reassignment failed for assignment ${id}. Request escalated to Unassigned_Escalated.`,
        );
        return routingResult;
      }

      await this.auditService.logEvent(
        'REASSIGN_OVERRIDE',
        actorId,
        {
          assignmentId: id,
          newAssignmentId: routingResult.assignment?.id,
          mode: 'AUTO',
          reason: data.reason,
        },
        `Assignment ${id} auto-reassigned. New assignment: ${routingResult.assignment?.id}. Reason: ${data.reason}`,
      );

      if (routingResult.assignment) {
        this.gateway.broadcast('assignment_updated', routingResult.assignment);
        this.gateway.broadcast('Assignment Created', routingResult.assignment);
        this.gateway.broadcast('Assignment Updated', routingResult.assignment);
      }

      return routingResult;
    }

    await this.auditService.logEvent(
      'REASSIGN_OVERRIDE',
      actorId,
      {
        assignmentId: id,
        staffId: data.staffId,
        mode: 'MANUAL',
        reason: data.reason,
      },
      `Assignment ${id} manually reassigned to staff ${data.staffId}. Reason: ${data.reason}`,
    );

    this.gateway.broadcast('assignment_updated', result.assignment);
    this.gateway.broadcast('Assignment Updated', result.assignment);

    return result;
  }

  // PATCH /:id/cancel: Flag the assignment lifecycle state to 'Cancelled'.
  async cancel(actorId: string, id: string, reason: string) {
    if (!reason || reason.trim() === '') {
      throw new BadRequestException(
        'Cancelling an assignment requires an override reason payload',
      );
    }

    const assignment = await this.prisma.assignment.findUnique({
      where: { id },
      include: {
        theatreRequest: true,
        emergencyRequest: true,
      },
    });

    if (!assignment) {
      throw new NotFoundException(`Assignment with ID ${id} not found`);
    }

    if (assignment.status === 'Cancelled') {
      return assignment;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.workflowService.assignmentStateMachine.transition(
        assignment.status as AssignmentState,
        'Cancelled',
        {},
      );

      // 1. Update assignment status
      const updatedAssignment = await tx.assignment.update({
        where: { id },
        data: { status: 'Cancelled' },
      });

      // 2. Release clinician
      if (assignment.assignedStaffId) {
        await tx.staff.update({
          where: { id: assignment.assignedStaffId },
          data: { availability: 'Available' },
        });
      }

      // 3. Reset linked request to Pending and clear assignment mapping
      if (assignment.theatreRequest) {
        await tx.theatreRequest.update({
          where: { id: assignment.theatreRequest.id },
          data: { status: 'Pending', assignmentId: null },
        });
      } else if (assignment.emergencyRequest) {
        await tx.emergencyRequest.update({
          where: { id: assignment.emergencyRequest.id },
          data: { status: 'Pending', assignmentId: null },
        });
      }

      // 4. Log history
      await tx.assignmentHistory.create({
        data: {
          assignmentId: id,
          oldStatus: assignment.status,
          newStatus: 'Cancelled',
          changedBy: actorId,
          reason: reason,
        },
      });

      return updatedAssignment;
    });

    await this.auditService.logEvent(
      'CANCEL_OVERRIDE',
      actorId,
      { assignmentId: id, reason },
      `Assignment ${id} administratively cancelled by supervisor. Reason: ${reason}`,
    );

    this.gateway.broadcast('assignment_updated', updated);
    this.gateway.broadcast('Assignment Updated', updated);

    return updated;
  }

  // PATCH /:id/complete: Commit a final execution timestamp and release the clinician's availability state back to 'Available'.
  async complete(actorId: string, id: string) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id },
      include: {
        theatreRequest: true,
        emergencyRequest: true,
      },
    });

    if (!assignment) {
      throw new NotFoundException(`Assignment with ID ${id} not found`);
    }

    if (assignment.status === 'Completed') {
      return assignment;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.workflowService.assignmentStateMachine.transition(
        assignment.status as AssignmentState,
        'Completed',
        {},
      );

      const completedTime = new Date();
      const startTime = assignment.inProgressAt || assignment.createdAt;
      const completionTime = Math.round(
        (completedTime.getTime() - startTime.getTime()) / 1000,
      );

      // 1. Update assignment
      const updatedAssignment = await tx.assignment.update({
        where: { id },
        data: {
          status: 'Completed',
          completedAt: completedTime,
          completionTime,
        },
      });

      // 2. Release clinician
      if (assignment.assignedStaffId) {
        await tx.staff.update({
          where: { id: assignment.assignedStaffId },
          data: {
            availability: 'Available',
            lastProcedureCompletedAt: completedTime,
          },
        });
      }

      // 3. Set linked request to Completed
      if (assignment.theatreRequest) {
        await tx.theatreRequest.update({
          where: { id: assignment.theatreRequest.id },
          data: { status: 'Completed' },
        });
      } else if (assignment.emergencyRequest) {
        await tx.emergencyRequest.update({
          where: { id: assignment.emergencyRequest.id },
          data: { status: 'Completed' },
        });
      }

      // 4. History log
      await tx.assignmentHistory.create({
        data: {
          assignmentId: id,
          oldStatus: assignment.status,
          newStatus: 'Completed',
          changedBy: actorId,
          reason: 'Assignment completed',
        },
      });

      return updatedAssignment;
    });

    await this.auditService.logEvent(
      'ASSIGNMENT_COMPLETED',
      actorId,
      { assignmentId: id },
      `Assignment ${id} successfully completed.`,
    );

    this.gateway.broadcast('assignment_updated', updated);
    this.gateway.broadcast('Assignment Updated', updated);

    if (assignment.createdBy) {
      const templateId = assignment.emergencyRequest ? 'ntf012' : 'ntf006';
      await this.notificationService
        .queueAlert(
          templateId,
          assignment.createdBy,
          undefined,
          assignment.emergencyRequest
            ? `Emergency request ${assignment.emergencyRequest.emergencyNumber} has been completed by technologist.`
            : `Assignment ${assignment.assignmentNumber} has been completed by technologist.`,
          { assignmentId: assignment.id },
        )
        .catch(() => {});
    }

    return updated;
  }

  // PATCH /:id/accept: Clinician-driven endpoints allowing a staff member to acknowledge an issued dispatch task.
  async accept(actorId: string, id: string) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id },
      include: {
        theatreRequest: true,
        emergencyRequest: true,
      },
    });

    if (!assignment) {
      throw new NotFoundException(`Assignment with ID ${id} not found`);
    }

    if (assignment.status === 'Accepted') {
      return assignment;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.workflowService.assignmentStateMachine.transition(
        assignment.status as AssignmentState,
        'Accepted',
        {},
      );

      const acceptanceTime = Math.round(
        (new Date().getTime() - assignment.createdAt.getTime()) / 1000,
      );
      // 1. Update assignment
      const updatedAssignment = await tx.assignment.update({
        where: { id },
        data: {
          status: 'Accepted',
          acceptanceTime,
          acceptedAt: new Date(),
        },
      });

      // 2. Set staff availability to Busy
      if (assignment.assignedStaffId) {
        await tx.staff.update({
          where: { id: assignment.assignedStaffId },
          data: { availability: 'Busy' },
        });
      }

      // 3. Set linked request to Accepted
      if (assignment.theatreRequest) {
        await tx.theatreRequest.update({
          where: { id: assignment.theatreRequest.id },
          data: { status: 'Accepted' },
        });
      } else if (assignment.emergencyRequest) {
        await tx.emergencyRequest.update({
          where: { id: assignment.emergencyRequest.id },
          data: {
            status: 'Accepted',
            isAcknowledged: true,
            acknowledgedAt: new Date(),
          },
        });
      }

      // 4. Log history
      await tx.assignmentHistory.create({
        data: {
          assignmentId: id,
          oldStatus: assignment.status,
          newStatus: 'Accepted',
          changedBy: actorId,
          reason: 'Assignment accepted/acknowledged by clinician',
        },
      });

      return updatedAssignment;
    });

    await this.auditService.logEvent(
      'ASSIGNMENT_ACCEPTED',
      actorId,
      { assignmentId: id },
      `Assignment ${id} accepted by clinician.`,
    );

    this.gateway.broadcast('assignment_updated', updated);
    this.gateway.broadcast('Assignment Updated', updated);

    const requestType = assignment.theatreRequest ? 'theatre' : 'emergency';
    const linkedRequest =
      assignment.theatreRequest || assignment.emergencyRequest;
    if (linkedRequest) {
      const updatedRequest =
        requestType === 'theatre'
          ? await this.prisma.theatreRequest.findUnique({
              where: { id: linkedRequest.id },
            })
          : await this.prisma.emergencyRequest.findUnique({
              where: { id: linkedRequest.id },
            });
      this.gateway.broadcast(`${requestType}_request_updated`, updatedRequest);
    }

    if (assignment.createdBy) {
      await this.notificationService
        .queueAlert(
          'ntf004',
          assignment.createdBy,
          undefined,
          `Assignment ${assignment.assignmentNumber} has been accepted by technologist.`,
          { assignmentId: assignment.id },
        )
        .catch(() => {});
    }

    return updated;
  }

  // PATCH /:id/start: Clinician-driven endpoints allowing a staff member to start an accepted task.
  async start(actorId: string, id: string) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id },
      include: {
        theatreRequest: true,
        emergencyRequest: true,
      },
    });

    if (!assignment) {
      throw new NotFoundException(`Assignment with ID ${id} not found`);
    }

    if (assignment.status === 'In Progress') {
      return assignment;
    }

    if (assignment.status !== 'Accepted') {
      throw new BadRequestException(
        `Assignment must be Accepted before starting. Current status: ${assignment.status}`,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      // 1. Update assignment
      await this.workflowService.assignmentStateMachine.transition(
        assignment.status as AssignmentState,
        'In Progress',
        {},
      );

      const updatedAssignment = await tx.assignment.update({
        where: { id },
        data: {
          status: 'In Progress',
          inProgressAt: new Date(),
        },
      });

      // 2. Update linked request
      if (assignment.theatreRequest) {
        await tx.theatreRequest.update({
          where: { id: assignment.theatreRequest.id },
          data: { status: 'In Progress' },
        });
      } else if (assignment.emergencyRequest) {
        await tx.emergencyRequest.update({
          where: { id: assignment.emergencyRequest.id },
          data: { status: 'In Progress' },
        });
      }

      // 3. Log history
      await tx.assignmentHistory.create({
        data: {
          assignmentId: id,
          oldStatus: assignment.status,
          newStatus: 'In Progress',
          changedBy: actorId,
          reason: 'Assignment marked In Progress by clinician',
        },
      });

      return updatedAssignment;
    });

    await this.auditService.logEvent(
      'ASSIGNMENT_STARTED',
      actorId,
      { assignmentId: id },
      `Assignment ${id} started (In Progress) by clinician.`,
    );

    this.gateway.broadcast('assignment_updated', updated);
    this.gateway.broadcast('Assignment Updated', updated);

    const requestType = assignment.theatreRequest ? 'theatre' : 'emergency';
    const linkedRequest =
      assignment.theatreRequest || assignment.emergencyRequest;
    if (linkedRequest) {
      const updatedRequest =
        requestType === 'theatre'
          ? await this.prisma.theatreRequest.findUnique({
              where: { id: linkedRequest.id },
            })
          : await this.prisma.emergencyRequest.findUnique({
              where: { id: linkedRequest.id },
            });
      this.gateway.broadcast(`${requestType}_request_updated`, updatedRequest);
    }

    return updated;
  }

  // PATCH /:id/reject: Clinician-driven endpoints allowing a staff member to decline an issued dispatch task.
  async reject(actorId: string, id: string, reason?: string) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id },
      include: {
        theatreRequest: true,
        emergencyRequest: true,
      },
    });

    if (!assignment) {
      throw new NotFoundException(`Assignment with ID ${id} not found`);
    }

    if (assignment.status === 'Rejected') {
      return assignment;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.workflowService.assignmentStateMachine.transition(
        assignment.status as AssignmentState,
        'Rejected',
        {},
      );

      // 1. Update assignment status to Rejected
      const updatedAssignment = await tx.assignment.update({
        where: { id },
        data: { status: 'Rejected' },
      });

      // 2. Release clinician (Available)
      if (assignment.assignedStaffId) {
        await tx.staff.update({
          where: { id: assignment.assignedStaffId },
          data: { availability: 'Available' },
        });
      }

      // 3. Reset linked request to Pending and clear assignment mapping
      if (assignment.theatreRequest) {
        await tx.theatreRequest.update({
          where: { id: assignment.theatreRequest.id },
          data: { status: 'Pending', assignmentId: null },
        });
      } else if (assignment.emergencyRequest) {
        await tx.emergencyRequest.update({
          where: { id: assignment.emergencyRequest.id },
          data: {
            status: 'Pending',
            assignmentId: null,
            isAcknowledged: false,
            acknowledgedAt: null,
          },
        });
      }

      // 4. Log history
      await tx.assignmentHistory.create({
        data: {
          assignmentId: id,
          oldStatus: assignment.status,
          newStatus: 'Rejected',
          changedBy: actorId,
          reason: reason || 'Assignment rejected by clinician',
        },
      });

      return updatedAssignment;
    });

    await this.auditService.logEvent(
      'ASSIGNMENT_REJECTED',
      actorId,
      { assignmentId: id, reason },
      `Assignment ${id} rejected by clinician. Reason: ${reason || 'Not provided'}.`,
    );

    this.gateway.broadcast('assignment_updated', updated);
    this.gateway.broadcast('Assignment Updated', updated);

    const linkedRequest =
      assignment.theatreRequest || assignment.emergencyRequest;
    const requestType = assignment.theatreRequest ? 'theatre' : 'emergency';

    if (linkedRequest) {
      const updatedRequest =
        requestType === 'theatre'
          ? await this.prisma.theatreRequest.findUnique({
              where: { id: linkedRequest.id },
            })
          : await this.prisma.emergencyRequest.findUnique({
              where: { id: linkedRequest.id },
            });
      this.gateway.broadcast(`${requestType}_request_updated`, updatedRequest);

      try {
        await this.routerService.assignRequest(
          linkedRequest.id,
          requestType,
          actorId,
        );
      } catch (err: any) {
        // Fallback is handled inside assignRequest
      }
    }

    if (assignment.createdBy) {
      await this.notificationService
        .queueAlert(
          'ntf007',
          assignment.createdBy,
          undefined,
          `Assignment ${assignment.assignmentNumber} has been rejected by technologist. Reason: ${reason || 'Not provided'}.`,
          { assignmentId: assignment.id, reason },
        )
        .catch(() => {});
    }

    return updated;
  }

  // GET /:id/history: Fetch the sequential array of chronological state modifications.
  async getHistory(assignmentId: string) {
    const history = await this.prisma.assignmentHistory.findMany({
      where: { assignmentId },
      include: {
        changedByUser: {
          select: {
            id: true,
            username: true,
            email: true,
          },
        },
      },
      orderBy: {
        changedAt: 'asc',
      },
    });

    return history;
  }

  // Supervisor Force Assign Override
  async forceAssign(
    actorId: string,
    id: string,
    data: { staffId: string; reason: string },
  ) {
    if (!data.reason || data.reason.trim() === '') {
      throw new BadRequestException(
        'Forcing assignment requires an override reason payload',
      );
    }

    const assignment = await this.prisma.assignment.findUnique({
      where: { id },
      include: {
        theatreRequest: true,
        emergencyRequest: true,
      },
    });

    if (!assignment) {
      throw new NotFoundException(`Assignment with ID ${id} not found`);
    }

    const staff = await this.prisma.staff.findUnique({
      where: { id: data.staffId },
    });
    if (!staff) {
      throw new NotFoundException(
        `Staff profile with ID ${data.staffId} not found`,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      // 1. Release previous clinician if bound
      if (assignment.assignedStaffId) {
        await tx.staff.update({
          where: { id: assignment.assignedStaffId },
          data: { availability: 'Available' },
        });
      }

      // 2. Set new staff availability to Busy
      await tx.staff.update({
        where: { id: data.staffId },
        data: { availability: 'Busy' },
      });

      // 3. Update assignment
      await this.workflowService.assignmentStateMachine.transition(
        assignment.status as AssignmentState,
        'Sent',
        {},
      );

      const updatedAssignment = await tx.assignment.update({
        where: { id },
        data: {
          assignedStaffId: data.staffId,
          status: 'Sent',
        },
      });

      // 4. Update linked requests
      if (assignment.theatreRequest) {
        await tx.theatreRequest.update({
          where: { id: assignment.theatreRequest.id },
          data: { status: 'Sent' },
        });
      } else if (assignment.emergencyRequest) {
        await tx.emergencyRequest.update({
          where: { id: assignment.emergencyRequest.id },
          data: { status: 'Sent' },
        });
      }

      // 5. Log history
      await tx.assignmentHistory.create({
        data: {
          assignmentId: id,
          oldStatus: assignment.status,
          newStatus: 'Sent',
          changedBy: actorId,
          reason: data.reason,
        },
      });

      return updatedAssignment;
    });

    await this.auditService.logEvent(
      'FORCE_ASSIGN_OVERRIDE',
      actorId,
      { assignmentId: id, staffId: data.staffId, reason: data.reason },
      `Supervisor forced assignment ${id} to staff ${data.staffId}. Reason: ${data.reason}`,
    );

    this.gateway.broadcast('assignment_updated', updated);
    this.gateway.broadcast('Assignment Updated', updated);

    const requestType = assignment.theatreRequest ? 'theatre' : 'emergency';
    const linkedRequest =
      assignment.theatreRequest || assignment.emergencyRequest;
    if (linkedRequest) {
      const updatedRequest =
        requestType === 'theatre'
          ? await this.prisma.theatreRequest.findUnique({
              where: { id: linkedRequest.id },
            })
          : await this.prisma.emergencyRequest.findUnique({
              where: { id: linkedRequest.id },
            });
      this.gateway.broadcast(`${requestType}_request_updated`, updatedRequest);
    }

    return updated;
  }

  // Supervisor Change Priority Override
  async changePriority(
    actorId: string,
    id: string,
    data: { priority: string; reason: string },
  ) {
    if (!data.reason || data.reason.trim() === '') {
      throw new BadRequestException(
        'Changing assignment priority requires an override reason payload',
      );
    }

    const assignment = await this.prisma.assignment.findUnique({
      where: { id },
    });

    if (!assignment) {
      throw new NotFoundException(`Assignment with ID ${id} not found`);
    }

    const normalizedPriority = data.priority.toUpperCase();
    const validPriorities = [
      'CRITICAL',
      'HIGH',
      'NORMAL',
      'LOW',
      'URGENT',
      'ROUTINE',
    ];
    if (!validPriorities.includes(normalizedPriority)) {
      throw new BadRequestException(`Invalid priority value: ${data.priority}`);
    }

    let finalPriority = data.priority;
    if (normalizedPriority === 'CRITICAL') finalPriority = 'Critical';
    else if (normalizedPriority === 'HIGH') finalPriority = 'High';
    else if (normalizedPriority === 'NORMAL') finalPriority = 'Urgent';
    else if (normalizedPriority === 'LOW') finalPriority = 'Routine';

    const updated = await this.prisma.$transaction(async (tx) => {
      const updatedAssignment = await tx.assignment.update({
        where: { id },
        data: { priority: finalPriority },
      });

      await tx.assignmentHistory.create({
        data: {
          assignmentId: id,
          oldStatus: assignment.status,
          newStatus: assignment.status,
          changedBy: actorId,
          reason: `Priority changed from ${assignment.priority} to ${finalPriority}. Reason: ${data.reason}`,
        },
      });

      return updatedAssignment;
    });

    await this.auditService.logEvent(
      'CHANGE_PRIORITY_OVERRIDE',
      actorId,
      {
        assignmentId: id,
        oldPriority: assignment.priority,
        newPriority: finalPriority,
        reason: data.reason,
      },
      `Supervisor changed assignment ${id} priority from ${assignment.priority} to ${finalPriority}. Reason: ${data.reason}`,
    );

    this.gateway.broadcast('assignment_updated', updated);
    this.gateway.broadcast('Assignment Updated', updated);

    return updated;
  }
}
