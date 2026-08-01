import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from '../notification/notification.service';
import { AuditService } from '../audit/audit.service';
import { AppGateway } from '../websocket/app.gateway';
import {
  WorkflowService,
  EmergencyState,
  TheatreState,
} from '../workflow/workflow.service';

function getAbsoluteDateInTimezone(
  shiftDate: Date,
  timeObj: Date,
  timezone: string,
): Date {
  const year = shiftDate.getUTCFullYear();
  const month = shiftDate.getUTCMonth();
  const day = shiftDate.getUTCDate();

  const hours = timeObj.getUTCHours();
  const minutes = timeObj.getUTCMinutes();
  const seconds = timeObj.getUTCSeconds();

  const utcGuess = new Date(
    Date.UTC(year, month, day, hours, minutes, seconds),
  );

  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hour12: false,
    });

    const parts = formatter.formatToParts(utcGuess);
    const partMap: Record<string, number> = {};
    for (const part of parts) {
      if (part.type !== 'literal') {
        partMap[part.type] = parseInt(part.value, 10);
      }
    }

    const localGuess = Date.UTC(
      partMap.year,
      partMap.month - 1,
      partMap.day,
      partMap.hour === 24 ? 0 : partMap.hour,
      partMap.minute,
      partMap.second,
    );

    const diff = utcGuess.getTime() - localGuess;
    return new Date(utcGuess.getTime() + diff);
  } catch (err) {
    return utcGuess;
  }
}

@Injectable()
export class RouterService {
  private readonly logger = new Logger(RouterService.name);

  constructor(
    private prisma: PrismaService,
    @Inject(forwardRef(() => NotificationService))
    private notificationService: NotificationService,
    private auditService: AuditService,
    private gateway: AppGateway,
    private workflowService: WorkflowService,
  ) {}

  // Automated Candidate Pool Generator (TDD Volume 6 Step 1)
  async candidateSelection(
    request: {
      id?: string;
      requestType: 'theatre' | 'emergency';
      location?: string;
      theatreRoom?: string;
      modality?: string;
      cArmRequests?: Array<{ qualificationLock?: boolean }>;
    },
    now: Date = new Date(),
    prismaInstance: any = this.prisma,
  ): Promise<any[]> {
    // 1. Isolate the target facility location
    const targetLocation =
      request.requestType === 'theatre'
        ? request.theatreRoom || request.location
        : request.location;
    this.logger.log(
      `Isolating target facility location: ${targetLocation} for request type ${request.requestType}`,
    );

    // 2. Programmatically extract the specific imaging requirements
    const modality = request.modality?.toUpperCase();
    const isCArmSpecialized =
      modality === 'C-ARM' ||
      (request.requestType === 'theatre' &&
        request.cArmRequests?.some((c: any) => c.qualificationLock));

    const todayDate = new Date(now);
    todayDate.setUTCHours(0, 0, 0, 0);

    const yesterdayDate = new Date(todayDate);
    yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);

    // Fetch clinicians who have rejected or timed out (cancelled) from this specific request
    const excludedStaffIds: string[] = [];
    if (request.id) {
      const excludedAssignments = await prismaInstance.assignment.findMany({
        where: {
          status: { in: ['Rejected', 'Cancelled'] },
          OR: [
            { theatreRequest: { id: request.id } },
            { emergencyRequest: { id: request.id } },
            { scoreBreakdown: { contains: request.id } },
          ],
        },
        select: {
          assignedStaffId: true,
        },
      });
      for (const ea of excludedAssignments) {
        if (ea.assignedStaffId) {
          excludedStaffIds.push(ea.assignedStaffId);
        }
      }
    }

    // 3. Query matching Staff profiles that pass core database-level validation gates
    const candidates = await prismaInstance.staff.findMany({
      where: {
        isActive: true,
        status: { not: 'Inactive' },
        ...(excludedStaffIds.length > 0
          ? {
              id: {
                notIn: excludedStaffIds,
              },
            }
          : {}),
        // Availability State Filter
        availability: {
          notIn: ['Off Shift', 'On Leave', 'Off Duty', 'Inactive'],
        },
        // Active Shift Validation Gate (database-level pre-filter)
        staffShifts: {
          some: {
            status: { not: 'Draft' },
            shiftDate: {
              in: [todayDate, yesterdayDate],
            },
            shiftTemplate: {
              active: true,
            },
          },
        },
        // Leave Absence Exclusion Gate (database-level pre-filter)
        NOT: {
          leaveRequests: {
            some: {
              status: 'Approved',
              leaveType: {
                name: {
                  in: [
                    'Annual Leave',
                    'Sick Leave',
                    'Emergency Leave',
                    'Study Leave',
                  ],
                },
              },
              startDate: { lte: now },
              endDate: { gte: now },
            },
          },
        },
      },
      include: {
        activeShift: true,
        staffShifts: {
          include: {
            shiftTemplate: true,
          },
        },
        leaveRequests: {
          include: {
            leaveType: true,
          },
        },
        staffQualifications: {
          include: {
            qualification: true,
          },
        },
        assignments: {
          include: {
            theatreRequest: true,
            emergencyRequest: true,
          },
        },
      },
    });

    // 4. Memory-level precise gates and capability evaluations
    return candidates.filter((staff: any) => {
      // Exclude previously rejected/timed out candidates
      if (excludedStaffIds.includes(staff.id)) {
        return false;
      }

      // Availability State Filter (A8, C.4, A2)
      if (!staff.isActive || staff.status === 'Inactive') {
        return false;
      }
      const availabilityNorm = staff.availability
        ? staff.availability.toUpperCase()
        : '';
      const isEscalation = excludedStaffIds.length > 0;
      const allowedAvailabilities = ['AVAILABLE'];
      if (isEscalation) {
        allowedAvailabilities.push('ON-CALL', 'ON_CALL');
      }
      if (!allowedAvailabilities.includes(availabilityNorm)) {
        return false;
      }

      // Maximum Active Assignments Cap (A3)
      const activeTasksCount = staff.assignments.filter(
        (a: any) =>
          a.status !== 'Completed' &&
          a.status !== 'Cancelled' &&
          a.status !== 'Closed' &&
          a.status !== 'Rejected',
      ).length;
      if (activeTasksCount >= (staff.maxActiveAssignments ?? 3)) {
        return false;
      }

      // Precise Active Shift Validation Gate (DST and timezone aware - B6)
      const hasLiveShift = staff.staffShifts.some((ss: any) => {
        if (ss.status === 'Draft') return false; // Enforce non-draft shifts only

        const template = ss.shiftTemplate;
        if (!template || !template.active) return false;

        // Enforce Department-Specific template / shift restriction
        if (
          template.departmentId &&
          staff.departmentId !== template.departmentId
        ) {
          return false;
        }
        if (ss.departmentId && staff.departmentId !== ss.departmentId) {
          return false;
        }

        const shiftDate = new Date(ss.shiftDate);

        // Use custom overriding times if set on the individual shift (Supervisor Intervention)
        const startTimeObj = ss.startTime || template.startTime;
        const endTimeObj = ss.endTime || template.endTime;

        const timezone =
          ss.timezone ||
          template?.timezone ||
          ss.shift?.timezone ||
          staff.timezone ||
          'Asia/Riyadh';
        const shiftStart = getAbsoluteDateInTimezone(
          shiftDate,
          startTimeObj,
          timezone,
        );
        let shiftEnd = getAbsoluteDateInTimezone(
          shiftDate,
          endTimeObj,
          timezone,
        );

        // Crossover check (e.g. 22:00 to 06:00)
        const tempStartVal =
          startTimeObj.getUTCHours() * 60 + startTimeObj.getUTCMinutes();
        const tempEndVal =
          endTimeObj.getUTCHours() * 60 + endTimeObj.getUTCMinutes();
        if (tempStartVal > tempEndVal) {
          shiftEnd.setUTCDate(shiftEnd.getUTCDate() + 1);
        }

        // Compressed 6-Hour Ramadan Shift Pattern (TDD Volume 8 Section 39)
        const isRamadanActive = ss.isRamadan || template.isRamadan;
        if (isRamadanActive) {
          shiftEnd = new Date(shiftStart.getTime() + 6 * 60 * 60 * 1000);
        }

        return now >= shiftStart && now <= shiftEnd;
      });

      if (!hasLiveShift) return false;

      // Precise Leave Absence Exclusion Gate
      const isLeaveActive = staff.leaveRequests.some((leave: any) => {
        if (leave.status !== 'Approved') return false;

        const leaveTypeName = leave.leaveType?.name || '';
        const targetLeaveTypes = [
          'Annual Leave',
          'Sick Leave',
          'Emergency Leave',
          'Study Leave',
        ];
        if (!targetLeaveTypes.includes(leaveTypeName)) return false;

        const start = new Date(leave.startDate);
        const end = new Date(leave.endDate);

        const startUtc = Date.UTC(
          start.getUTCFullYear(),
          start.getUTCMonth(),
          start.getUTCDate(),
          0,
          0,
          0,
          0,
        );
        const endUtc = Date.UTC(
          end.getUTCFullYear(),
          end.getUTCMonth(),
          end.getUTCDate(),
          23,
          59,
          59,
          999,
        );

        const nowUtc = now.getTime();
        return nowUtc >= startUtc && nowUtc <= endUtc;
      });

      if (isLeaveActive) return false;

      // Modality Qualification Hard-Match Engine
      const qualificationsList = staff.staffQualifications.map(
        (sq: any) =>
          sq.qualification.code?.trim().toUpperCase() ||
          sq.qualification.name.trim().toUpperCase(),
      );

      const mappedModalities = [
        'CT',
        'MRI',
        'ULTRASOUND',
        'MAMMOGRAPHY',
        'PORTABLE',
        'C-ARM',
      ];
      const reqModality = request.modality?.trim().toUpperCase();

      if (reqModality && mappedModalities.includes(reqModality)) {
        if (!qualificationsList.includes(reqModality)) {
          return false;
        }
      }

      if (isCArmSpecialized && !qualificationsList.includes('C-ARM')) {
        return false;
      }

      return true;
    });
  }

  // Automatically assign a request to the highest scoring eligible technologist
  async assignRequest(
    requestId: string,
    requestType: 'theatre' | 'emergency',
    callerUserId?: string,
  ) {
    // 1. Fetch the request details
    let request: any = null;
    if (requestType === 'theatre') {
      request = await this.prisma.theatreRequest.findUnique({
        where: { id: requestId },
        include: { cArmRequests: true },
      });
    } else {
      request = await this.prisma.emergencyRequest.findUnique({
        where: { id: requestId },
      });
    }

    if (!request) {
      throw new NotFoundException(`Request with ID ${requestId} not found`);
    }

    if (request.status !== 'Pending') {
      throw new BadRequestException(
        `Request is already processed: ${request.status}`,
      );
    }

    const requiresCArmQualification =
      requestType === 'theatre' &&
      request.cArmRequests?.some((c: any) => c.qualificationLock);
    const now = new Date();

    // Perform candidate selection, scoring, locking, and assignment updates inside a strict SQL database transaction block
    const result = await this.prisma.$transaction(async (tx) => {
      // Fetch eligible candidates using transactional client
      const candidates = await this.candidateSelection(
        {
          id: request.id,
          requestType,
          location: request.location || request.theatreRoom,
          theatreRoom: request.theatreRoom,
          modality: request.modality,
          cArmRequests: request.cArmRequests,
        },
        now,
        tx,
      );

      if (candidates.length === 0) {
        if (requestType === 'theatre') {
          await this.workflowService.theatreStateMachine.transition(
            request.status as TheatreState,
            'Unassigned_Escalated',
            {},
          );
          await tx.theatreRequest.update({
            where: { id: requestId },
            data: { status: 'Unassigned_Escalated' },
          });
        } else {
          await this.workflowService.emergencyStateMachine.transition(
            request.status as EmergencyState,
            'Unassigned_Escalated',
            {},
          );
          await tx.emergencyRequest.update({
            where: { id: requestId },
            data: { status: 'Unassigned_Escalated' },
          });
        }
        return { escalated: true };
      }

      // Fetch dynamic penalty configuration or default
      const thresholdConfig = await tx.systemConfig.findFirst({
        where: { configKey: 'RECENT_ASSIGNMENT_THRESHOLD_MINUTES' },
      });
      const penaltyConfig = await tx.systemConfig.findFirst({
        where: { configKey: 'RECENT_ASSIGNMENT_PENALTY' },
      });

      const thresholdMinutes = thresholdConfig
        ? parseInt(
            thresholdConfig.configValue || thresholdConfig.value || '60',
            10,
          )
        : 60;
      const penaltyValue = penaltyConfig
        ? parseFloat(penaltyConfig.configValue || penaltyConfig.value || '20.0')
        : 20.0;

      // Compute scores for each candidate technologist
      const scoredCandidates = candidates.map((c) => {
        // A. Qualification Score (+100)
        const qualificationsList = c.staffQualifications.map(
          (sq: any) =>
            sq.qualification.code?.trim().toUpperCase() ||
            sq.qualification.name.trim().toUpperCase(),
        );
        const reqModality = request.modality?.trim().toUpperCase();
        const qualificationScore = qualificationsList.includes(reqModality)
          ? 100
          : 0;

        // B. Availability Score (A12)
        let availabilityScore = 0;
        const normAvailability = c.availability
          ? c.availability.toUpperCase()
          : '';
        if (normAvailability === 'AVAILABLE') availabilityScore = 100;
        else if (
          normAvailability === 'ON-CALL' ||
          normAvailability === 'ON_CALL'
        )
          availabilityScore = 70;
        else if (normAvailability === 'BUSY') availabilityScore = 30;
        else if (
          normAvailability === 'ON PROCEDURE' ||
          normAvailability === 'ON_PROCEDURE'
        )
          availabilityScore = 10;
        else availabilityScore = 0;

        // C. Workload Score (Fairness/Balancing)
        const activeTasksCount = c.assignments.filter(
          (a: any) =>
            a.status !== 'Completed' &&
            a.status !== 'Cancelled' &&
            a.status !== 'Closed' &&
            a.status !== 'Rejected',
        ).length;

        let workloadScore = 0;
        if (activeTasksCount === 0) workloadScore = 40;
        else if (activeTasksCount === 1) workloadScore = 30;
        else if (activeTasksCount === 2) workloadScore = 20;
        else if (activeTasksCount === 3) workloadScore = 10;

        // D. Shift Remaining Score (Proportionally higher for more time remaining)
        let shiftRemainingScore = 0;
        let liveShift: any = null;

        for (const ss of c.staffShifts) {
          const template = ss.shiftTemplate;
          if (!template || !template.active) continue;

          const shiftDate = new Date(ss.shiftDate);
          const startTimeObj = ss.startTime || template.startTime;
          const endTimeObj = ss.endTime || template.endTime;

          const timezone =
            ss.timezone ||
            template?.timezone ||
            ss.shift?.timezone ||
            c.timezone ||
            'Asia/Riyadh';
          const shiftStart = getAbsoluteDateInTimezone(
            shiftDate,
            startTimeObj,
            timezone,
          );
          const shiftEnd = getAbsoluteDateInTimezone(
            shiftDate,
            endTimeObj,
            timezone,
          );

          const tempStartVal =
            startTimeObj.getUTCHours() * 60 + startTimeObj.getUTCMinutes();
          const tempEndVal =
            endTimeObj.getUTCHours() * 60 + endTimeObj.getUTCMinutes();
          if (tempStartVal > tempEndVal) {
            shiftEnd.setUTCDate(shiftEnd.getUTCDate() + 1);
          }

          if (now >= shiftStart && now <= shiftEnd) {
            liveShift = { shiftStart, shiftEnd };
            break;
          }
        }

        if (liveShift) {
          const remainingMs = liveShift.shiftEnd.getTime() - now.getTime();
          const remainingMinutes = Math.max(0, remainingMs / (1000 * 60));
          shiftRemainingScore = remainingMinutes / 60;
        }

        // E. Recent Assignment Penalty
        let lastCompletedTime: Date | null = c.lastProcedureCompletedAt;
        for (const a of c.assignments) {
          if (
            a.completedAt &&
            (!lastCompletedTime || a.completedAt > lastCompletedTime)
          ) {
            lastCompletedTime = a.completedAt;
          }
        }

        let recentPenalty = 0;
        if (lastCompletedTime) {
          const diffMs = now.getTime() - lastCompletedTime.getTime();
          const diffMinutes = diffMs / (1000 * 60);
          if (diffMinutes >= 0 && diffMinutes <= thresholdMinutes) {
            recentPenalty = penaltyValue;
          }
        }

        const emergencyPriorityBoost = requestType === 'emergency' ? 100 : 0;
        const totalScore =
          qualificationScore +
          availabilityScore +
          workloadScore +
          shiftRemainingScore +
          emergencyPriorityBoost -
          recentPenalty;

        return {
          candidate: c,
          scores: {
            qualification: qualificationScore,
            availability: availabilityScore,
            workload: workloadScore,
            shiftRemaining: shiftRemainingScore,
            recentPenalty,
            emergencyPriorityBoost,
            total: totalScore,
          },
        };
      });

      // Sort scored candidates by total score descending
      // Tie-breaker: technologist with the longest elapsed time since last completed procedure
      scoredCandidates.sort((a, b) => {
        if (Math.abs(a.scores.total - b.scores.total) > 0.001) {
          return b.scores.total - a.scores.total;
        }
        const timeA = a.candidate.lastProcedureCompletedAt?.getTime() || 0;
        const timeB = b.candidate.lastProcedureCompletedAt?.getTime() || 0;
        return timeA - timeB;
      });

      const winner = scoredCandidates[0];

      // SQL duplicate assignment race shield using row-level locking
      await tx.$executeRaw`SELECT id FROM staff WHERE id = ${winner.candidate.id}::uuid FOR UPDATE`;

      // Verify availability hasn't changed to an excluded state before assigning
      const freshStaff = await tx.staff.findUnique({
        where: { id: winner.candidate.id },
      });

      if (
        !freshStaff ||
        ['Off Shift', 'On Leave', 'Off Duty', 'Inactive'].includes(
          freshStaff.availability,
        )
      ) {
        throw new BadRequestException(
          'Selected candidate availability changed due to concurrent assignment',
        );
      }

      // Resolve createdBy user ID
      let userId = callerUserId;
      if (!userId) {
        const adminRole = await tx.role.findUnique({
          where: { name: 'Administrator' },
        });
        if (adminRole) {
          const adminUser = await tx.user.findFirst({
            where: { roleId: adminRole.id },
          });
          userId = adminUser?.id;
        }
      }
      if (!userId) {
        const anyUser = await tx.user.findFirst();
        userId = anyUser?.id;
      }
      if (!userId) {
        throw new BadRequestException(
          'No system users found to associate with this assignment',
        );
      }

      const breakdown = {
        requestId,
        requestType,
        candidates: scoredCandidates.map((sc) => ({
          id: sc.candidate.id,
          name: `${sc.candidate.firstName} ${sc.candidate.lastName}`,
          scores: sc.scores,
        })),
        winnerId: winner.candidate.id,
        timestamp: now.toISOString(),
      };

      const assignmentTime = Math.round(
        (now.getTime() - request.createdAt.getTime()) / 1000,
      );

      const newAssignment = await tx.assignment.create({
        data: {
          assignmentType: 'AUTOMATIC',
          assignedStaffId: winner.candidate.id,
          priority:
            requestType === 'emergency'
              ? request.triagePriority === 1
                ? 'Critical'
                : request.triagePriority === 2
                  ? 'High'
                  : 'Urgent'
              : 'Routine',
          status: 'Sent',
          createdBy: userId,
          score: winner.scores.total,
          scoreBreakdown: JSON.stringify(breakdown),
          assignmentTime,
        },
      });

      await tx.assignmentEngineLog.create({
        data: {
          requestId,
          modality: request.modality || requestType.toUpperCase(),
          candidates: scoredCandidates.map((sc) => ({
            id: sc.candidate.id,
            employeeNumber: sc.candidate.employeeNumber,
            firstName: sc.candidate.firstName,
            lastName: sc.candidate.lastName,
          })),
          scores: scoredCandidates.map((sc) => ({
            candidateId: sc.candidate.id,
            qualification: sc.scores.qualification,
            availability: sc.scores.availability,
            workload: sc.scores.workload,
            shiftRemaining: sc.scores.shiftRemaining,
            recentPenalty: sc.scores.recentPenalty,
            emergencyPriorityBoost: sc.scores.emergencyPriorityBoost,
            total: sc.scores.total,
          })),
          winnerId: winner.candidate.id,
          executedAt: now,
        },
      });

      if (requestType === 'theatre') {
        await this.workflowService.theatreStateMachine.transition(
          request.status as TheatreState,
          'Sent',
          {},
        );
        await tx.theatreRequest.update({
          where: { id: requestId },
          data: {
            assignmentId: newAssignment.id,
            status: 'Sent',
          },
        });
      } else {
        await this.workflowService.emergencyStateMachine.transition(
          request.status as EmergencyState,
          'Sent',
          {},
        );
        await tx.emergencyRequest.update({
          where: { id: requestId },
          data: {
            assignmentId: newAssignment.id,
            status: 'Sent',
          },
        });
      }

      // Update technologist availability to Busy
      await tx.staff.update({
        where: { id: winner.candidate.id },
        data: {
          availability: 'Busy',
        },
      });

      return {
        assignment: newAssignment,
        breakdown,
        winnerCandidate: winner.candidate,
      };
    });

    if (result.escalated) {
      await this.auditService.logEvent(
        'ROUTING_FAILED_ESCALATED',
        callerUserId || null,
        { requestId, requestType },
        `Auto-routing failed for request ${requestId}. Status escalated to Unassigned_Escalated.`,
      );

      try {
        const supervisors = await this.prisma.user.findMany({
          where: { role: { name: 'Supervisor' } },
        });
        for (const sup of supervisors) {
          await this.notificationService.queueAlert(
            'ntf021',
            sup.id,
            'No available technologists!',
            `Request ${requestId} of type ${requestType} could not be auto-assigned. Status updated to Unassigned_Escalated.`,
            { requestId, requestType },
          );
        }
      } catch (err: any) {
        this.logger.error(
          `Failed to notify supervisors: ${err.message || err}`,
        );
      }

      let updatedRequest: any = null;
      if (requestType === 'theatre') {
        updatedRequest = await this.prisma.theatreRequest.findUnique({
          where: { id: requestId },
          include: { cArmRequests: true },
        });
        this.gateway.broadcast('theatre_request_updated', updatedRequest);
      } else {
        updatedRequest = await this.prisma.emergencyRequest.findUnique({
          where: { id: requestId },
        });
        this.gateway.broadcast('emergency_request_updated', updatedRequest);
        this.gateway.broadcast('Emergency Updated', updatedRequest);
      }

      return result;
    }

    if (result.winnerCandidate?.userId) {
      try {
        if (requestType === 'emergency') {
          await this.notificationService.queueAlert(
            'ntf008',
            result.winnerCandidate.userId,
            undefined,
            `Immediate radiology assistance required. You have been auto-assigned to emergency request ${requestId}. Please acknowledge immediately.`,
            {
              requestId: requestId,
              technologistId: result.winnerCandidate.id,
              assignmentId: result.assignment?.id,
            },
          );
        } else {
          await this.notificationService.queueAlert(
            'ntf002',
            result.winnerCandidate.userId,
            undefined,
            `You have been assigned a new task. Theatre procedure scheduled: request ${requestId}.`,
            {
              requestId: requestId,
              technologistId: result.winnerCandidate.id,
              assignmentId: result.assignment?.id,
            },
          );
        }
      } catch (err: any) {
        this.logger.error(
          `Failed to queue notification: ${err.message || err}`,
        );
      }
    }

    // Fetch updated request
    let updatedRequest: any = null;
    if (requestType === 'theatre') {
      updatedRequest = await this.prisma.theatreRequest.findUnique({
        where: { id: requestId },
        include: { cArmRequests: true },
      });
    } else {
      updatedRequest = await this.prisma.emergencyRequest.findUnique({
        where: { id: requestId },
      });
    }

    this.gateway.broadcast('assignment_updated', result.assignment);
    this.gateway.broadcast('Assignment Created', result.assignment);
    this.gateway.broadcast('Assignment Updated', result.assignment);
    if (requestType === 'theatre') {
      this.gateway.broadcast('theatre_request_updated', updatedRequest);
    } else {
      this.gateway.broadcast('emergency_request_updated', updatedRequest);
      this.gateway.broadcast('Emergency Updated', updatedRequest);
    }

    return result;
  }

  // Supervisor Manual Override
  async manualOverride(
    requestId: string,
    requestType: 'theatre' | 'emergency',
    staffId: string,
    supervisorUserId: string,
    reason: string,
  ) {
    if (!reason || reason.trim() === '') {
      throw new BadRequestException(
        'Bypassing routing requires an override reason payload',
      );
    }

    let request: any = null;
    if (requestType === 'theatre') {
      request = await this.prisma.theatreRequest.findUnique({
        where: { id: requestId },
        include: { cArmRequests: true },
      });
    } else {
      request = await this.prisma.emergencyRequest.findUnique({
        where: { id: requestId },
      });
    }

    if (!request) {
      throw new NotFoundException(`Request with ID ${requestId} not found`);
    }

    const staff = await this.prisma.staff.findUnique({
      where: { id: staffId },
      include: {
        staffQualifications: {
          include: { qualification: true },
        },
      },
    });
    if (!staff) {
      throw new NotFoundException(`Staff profile with ID ${staffId} not found`);
    }

    const requiresCArmQualification =
      requestType === 'theatre' &&
      request.cArmRequests?.some((c: any) => c.qualificationLock);
    if (requiresCArmQualification) {
      const hasCArmCertification = staff.staffQualifications.some(
        (sq) =>
          sq.qualification.name.toUpperCase() === 'C-ARM' ||
          sq.qualification.code?.toUpperCase() === 'C-ARM',
      );
      if (!hasCArmCertification) {
        throw new BadRequestException(
          `Surgical Case requires a C-Arm machine. Technologist ${staff.firstName} ${staff.lastName} does not possess the mandatory 'C-Arm Certification' (C-ARM) qualification.`,
        );
      }
    }

    const reqModality = (request.requestedModality || request.modality)
      ?.trim()
      .toUpperCase();
    const qualificationsList = staff.staffQualifications.map(
      (sq: any) =>
        sq.qualification.code?.trim().toUpperCase() ||
        sq.qualification.name.trim().toUpperCase(),
    );
    const mappedModalities = [
      'CT',
      'MRI',
      'ULTRASOUND',
      'MAMMOGRAPHY',
      'PORTABLE',
      'C-ARM',
    ];
    if (reqModality && mappedModalities.includes(reqModality)) {
      if (!qualificationsList.includes(reqModality)) {
        throw new BadRequestException(
          `Technologist ${staff.firstName} ${staff.lastName} does not possess the mandatory '${reqModality}' qualification.`,
        );
      }
    }

    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const breakdown = {
        requestId,
        requestType,
        override: true,
        reason,
        supervisorId: supervisorUserId,
        timestamp: now.toISOString(),
      };

      // Create manual override assignment
      const newAssignment = await tx.assignment.create({
        data: {
          assignmentType: 'MANUAL',
          assignedStaffId: staffId,
          priority:
            requestType === 'emergency'
              ? request.triagePriority === 1
                ? 'Critical'
                : request.triagePriority === 2
                  ? 'High'
                  : 'Urgent'
              : 'Routine',
          status: 'Sent',
          createdBy: supervisorUserId,
          score: 100.0,
          scoreBreakdown: JSON.stringify(breakdown),
        },
      });

      // Update Request status
      if (requestType === 'theatre') {
        await this.workflowService.theatreStateMachine.transition(
          request.status as TheatreState,
          'Sent',
          {},
        );
        await tx.theatreRequest.update({
          where: { id: requestId },
          data: {
            assignmentId: newAssignment.id,
            status: 'Sent',
          },
        });
      } else {
        await this.workflowService.emergencyStateMachine.transition(
          request.status as EmergencyState,
          'Sent',
          {},
        );
        await tx.emergencyRequest.update({
          where: { id: requestId },
          data: {
            assignmentId: newAssignment.id,
            status: 'Sent',
          },
        });
      }

      // Rule 4: Capture reason payload in assignment_history and audit_logs
      await tx.assignmentHistory.create({
        data: {
          assignmentId: newAssignment.id,
          oldStatus: 'None',
          newStatus: 'Sent',
          changedBy: supervisorUserId,
          reason,
        },
      });

      await this.auditService.logEvent(
        'MANUAL_OVERRIDE',
        supervisorUserId,
        { requestId, staffId, reason },
        `Supervisor override on request ${requestId} to staff ${staffId}. Reason: ${reason}`,
      );

      // Update technologist availability to Busy
      await tx.staff.update({
        where: { id: staffId },
        data: {
          availability: 'Busy',
        },
      });

      return {
        assignment: newAssignment,
        breakdown,
      };
    });

    if (staff.userId) {
      try {
        if (requestType === 'emergency') {
          await this.notificationService.queueAlert(
            'ntf008',
            staff.userId,
            undefined,
            `Immediate radiology assistance required. You have been manually assigned to emergency request ${requestId} by a supervisor. Please acknowledge immediately.`,
            {
              requestId: requestId,
              technologistId: staff.id,
              assignmentId: result.assignment?.id,
            },
          );
        } else {
          await this.notificationService.queueAlert(
            'ntf002',
            staff.userId,
            undefined,
            `You have been assigned a new task. Manually assigned to theatre request ${requestId} by a supervisor.`,
            {
              requestId: requestId,
              technologistId: staff.id,
              assignmentId: result.assignment?.id,
            },
          );
        }
      } catch (err: any) {
        this.logger.error(
          `Failed to queue notification: ${err.message || err}`,
        );
      }
    }

    // Fetch updated request
    let updatedRequest: any = null;
    if (requestType === 'theatre') {
      updatedRequest = await this.prisma.theatreRequest.findUnique({
        where: { id: requestId },
        include: { cArmRequests: true },
      });
    } else {
      updatedRequest = await this.prisma.emergencyRequest.findUnique({
        where: { id: requestId },
      });
    }

    this.gateway.broadcast('assignment_updated', result.assignment);
    this.gateway.broadcast('Assignment Created', result.assignment);
    this.gateway.broadcast('Assignment Updated', result.assignment);
    if (requestType === 'theatre') {
      this.gateway.broadcast('theatre_request_updated', updatedRequest);
    } else {
      this.gateway.broadcast('emergency_request_updated', updatedRequest);
      this.gateway.broadcast('Emergency Updated', updatedRequest);
    }

    return result;
  }

  // SLA Reassignment logic (TDD Volume 7 Section 34 & 35)
  async reassign(assignmentId: string, actorId: string, reason?: string) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: {
        theatreRequest: true,
        emergencyRequest: true,
      },
    });

    if (!assignment) {
      throw new NotFoundException(
        `Assignment with ID ${assignmentId} not found`,
      );
    }

    if (
      assignment.status === 'Completed' ||
      assignment.status === 'Cancelled'
    ) {
      throw new BadRequestException(
        'Cannot reassign completed or cancelled assignments',
      );
    }

    const linkedRequest =
      assignment.theatreRequest || assignment.emergencyRequest;
    if (!linkedRequest) {
      throw new BadRequestException(
        'Cannot reassign an assignment without a linked request',
      );
    }

    const requestType = assignment.theatreRequest ? 'theatre' : 'emergency';
    const requestId = linkedRequest.id;

    await this.prisma.$transaction(async (tx) => {
      // 1. Release previous clinician if bound
      if (assignment.assignedStaffId) {
        await tx.staff.update({
          where: { id: assignment.assignedStaffId },
          data: { availability: 'Available' },
        });
      }

      // 2. Cancel current assignment record
      await tx.assignment.update({
        where: { id: assignmentId },
        data: {
          status: 'Cancelled',
          reassignmentCount: { increment: 1 },
        },
      });

      // 3. Reset request status to Pending and clear assignment mapping
      if (requestType === 'theatre') {
        await tx.theatreRequest.update({
          where: { id: requestId },
          data: { status: 'Pending', assignmentId: null },
        });
      } else {
        await tx.emergencyRequest.update({
          where: { id: requestId },
          data: { status: 'Pending', assignmentId: null },
        });
      }

      // 4. Log history entry
      await tx.assignmentHistory.create({
        data: {
          assignmentId,
          oldStatus: assignment.status,
          newStatus: 'Cancelled',
          changedBy: actorId,
          reason: reason || 'SLA Reassignment triggered',
        },
      });
    });

    // Log the override audit trail
    await this.auditService.logEvent(
      'Reassignment Triggered',
      actorId,
      { assignmentId, requestId, requestType, reason },
      `SLA breach reassignment triggered on assignment ${assignmentId}. Reason: ${reason || 'SLA timeout'}.`,
    );

    // Broadcast the cancellation events
    const updatedAssign = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
    });
    this.gateway.broadcast('assignment_updated', updatedAssign);
    this.gateway.broadcast('Assignment Updated', updatedAssign);

    // 5. Trigger new auto-assignment to search for the next candidate
    const routingResult = await this.assignRequest(
      requestId,
      requestType,
      actorId,
    );

    return routingResult;
  }

  // Fetch all assignments with request/staff joins
  async getAssignments() {
    const list = await this.prisma.assignment.findMany({
      include: {
        staff: true,
        theatreRequest: true,
        emergencyRequest: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return list.map((item) => ({
      ...item,
      theatreRequests: item.theatreRequest ? [item.theatreRequest] : [],
      emergencyRequests: item.emergencyRequest ? [item.emergencyRequest] : [],
    }));
  }

  // Fetch pending requests
  async getPendingRequests() {
    const theatre = await this.prisma.theatreRequest.findMany({
      where: { status: 'Pending' },
    });
    const emergency = await this.prisma.emergencyRequest.findMany({
      where: { status: 'Pending' },
    });
    return {
      theatre,
      emergency,
    };
  }

  // Background Timeout Loops
  @Interval(15000)
  async checkAssignmentTimeouts() {
    const now = new Date();
    try {
      const sentAssignments = await this.prisma.assignment.findMany({
        where: { status: 'Sent' },
        include: {
          staff: true,
          theatreRequest: true,
          emergencyRequest: true,
        },
      });

      for (const assignment of sentAssignments) {
        if (!assignment.staff || !assignment.staff.userId) {
          continue;
        }

        const elapsedMs = now.getTime() - assignment.createdAt.getTime();
        const elapsedMins = elapsedMs / (1000 * 60);

        const isEmergency = !!assignment.emergencyRequest;
        const requestId =
          assignment.emergencyRequest?.id || assignment.theatreRequest?.id;
        const requestType = assignment.emergencyRequest
          ? 'emergency'
          : 'theatre';

        if (!requestId) continue;

        // Query sent reminders for this assignment
        const sentNotifications = await this.prisma.notification.findMany({
          where: {
            userId: assignment.staff.userId,
            notificationType: {
              in: [
                'ASSIGNMENT_REMINDER_1',
                'ASSIGNMENT_REMINDER_2',
                'ASSIGNMENT_REMINDER_3',
              ],
            },
            payload: { contains: assignment.id },
          },
          select: { notificationType: true },
        });
        const sentTypes = sentNotifications.map((n) => n.notificationType);

        if (isEmergency && elapsedMins >= 15) {
          if (!sentTypes.includes('ASSIGNMENT_REMINDER_3')) {
            await this.notificationService.queueAlert(
              'ASSIGNMENT_REMINDER_3',
              assignment.staff.userId,
              'FINAL WARNING: Emergency assignment reminder',
              `Critical trauma request ${requestId} remains unacknowledged for 15 minutes. Reassignment is triggering.`,
              { assignmentId: assignment.id, requestId },
            );
          }

          // Alert supervisors via a dedicated notification stream
          try {
            const supervisors = await this.prisma.user.findMany({
              where: { role: { name: 'Supervisor' } },
            });
            for (const sup of supervisors) {
              await this.notificationService.queueAlert(
                'ROUTING_ESCALATION',
                sup.id,
                'CRITICAL ESCALATION: Emergency assignment timed out',
                `Emergency request ${requestId} was unacknowledged by technologist ${assignment.staff.firstName} ${assignment.staff.lastName} for 15 minutes. Clinician released, hard reassignment triggered.`,
                { assignmentId: assignment.id, requestId },
              );
            }
          } catch (err: any) {
            this.logger.error(
              `Failed to alert supervisors during escalation: ${err.message || err}`,
            );
          }

          // Cancel current assignment and release clinician
          await this.prisma.$transaction(async (tx) => {
            await tx.assignment.update({
              where: { id: assignment.id },
              data: {
                status: 'Cancelled',
                escalationCount: { increment: 1 },
              },
            });

            await tx.staff.update({
              where: { id: assignment.assignedStaffId! },
              data: { availability: 'Available' },
            });

            await tx.emergencyRequest.update({
              where: { id: requestId },
              data: { status: 'Pending', assignmentId: null },
            });

            await tx.assignmentHistory.create({
              data: {
                assignmentId: assignment.id,
                oldStatus: 'Sent',
                newStatus: 'Cancelled',
                changedBy: assignment.createdBy,
                reason: '15-minute emergency escalation timeout',
              },
            });
          });

          await this.auditService.logEvent(
            'EMERGENCY_ESCALATED',
            assignment.createdBy,
            { assignmentId: assignment.id, requestId },
            `Emergency assignment ${assignment.id} for request ${requestId} timed out after 15m. Clinician released, reassignment triggered.`,
          );

          // Broadcast updates
          const updatedAssign = await this.prisma.assignment.findUnique({
            where: { id: assignment.id },
          });
          this.gateway.broadcast('assignment_updated', updatedAssign);
          this.gateway.broadcast('Assignment Updated', updatedAssign);

          const updatedRequest = await this.prisma.emergencyRequest.findUnique({
            where: { id: requestId },
          });
          this.gateway.broadcast('emergency_request_updated', updatedRequest);
          this.gateway.broadcast('Emergency Updated', updatedRequest);

          // Trigger auto-routing for next candidate
          try {
            await this.assignRequest(
              requestId,
              'emergency',
              assignment.createdBy,
            );
          } catch (err: any) {
            // Fallback is handled inside assignRequest
          }
        } else if (elapsedMins >= 15) {
          if (!sentTypes.includes('ASSIGNMENT_REMINDER_3')) {
            await this.notificationService.queueAlert(
              'ASSIGNMENT_REMINDER_3',
              assignment.staff.userId,
              'Final Warning: Pending assignment reminder',
              `Final warning: Request ${requestId} remains unacknowledged for 15 minutes.`,
              { assignmentId: assignment.id, requestId },
            );
          }
        } else if (elapsedMins >= 10) {
          if (!sentTypes.includes('ASSIGNMENT_REMINDER_2')) {
            await this.notificationService.queueAlert(
              'ASSIGNMENT_REMINDER_2',
              assignment.staff.userId,
              'Urgent: Pending assignment reminder',
              `Urgent reminder: Request ${requestId} is still pending. Please acknowledge immediately.`,
              { assignmentId: assignment.id, requestId },
            );
          }
        } else if (elapsedMins >= 5) {
          if (!sentTypes.includes('ASSIGNMENT_REMINDER_1')) {
            await this.notificationService.queueAlert(
              'ASSIGNMENT_REMINDER_1',
              assignment.staff.userId,
              'Warning: Pending assignment reminder',
              `You have a pending request ${requestId} waiting for your response. Please acknowledge.`,
              { assignmentId: assignment.id, requestId },
            );
          }
        }
      }
    } catch (err: any) {
      this.logger.error(
        `Error in checkAssignmentTimeouts: ${err.message || err}`,
        err.stack,
      );
    }
  }
}
