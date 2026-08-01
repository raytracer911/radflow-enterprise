import { Injectable, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { IsOptional, IsString, IsBoolean } from 'class-validator';
import { Transform } from 'class-transformer';

export class KpiQueryDto {
  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;

  @IsOptional()
  @IsString()
  departmentId?: string;

  @IsOptional()
  @IsString()
  preset?: string; // 'previous-day' | 'previous-month' | 'previous-year'

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  compare?: boolean;
}

@Injectable()
export class KpiEngineService {
  constructor(private readonly prisma: PrismaService) {}

  resolveDateRange(query: KpiQueryDto, now: Date = new Date()) {
    let startDate: Date;
    let endDate: Date;
    let compareStartDate: Date | null = null;
    let compareEndDate: Date | null = null;
    let aggregateType: 'Daily' | 'Monthly' | 'Yearly' | null = null;

    if (query.preset === 'previous-day') {
      aggregateType = 'Daily';
      startDate = new Date(now);
      startDate.setUTCDate(now.getUTCDate() - 1);
      startDate.setUTCHours(0, 0, 0, 0);

      endDate = new Date(now);
      endDate.setUTCDate(now.getUTCDate() - 1);
      endDate.setUTCHours(23, 59, 59, 999);

      if (query.compare !== false) {
        compareStartDate = new Date(startDate);
        compareStartDate.setUTCDate(startDate.getUTCDate() - 1);

        compareEndDate = new Date(endDate);
        compareEndDate.setUTCDate(endDate.getUTCDate() - 1);
      }
    } else if (query.preset === 'previous-month') {
      aggregateType = 'Monthly';
      startDate = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1, 0, 0, 0, 0),
      );
      endDate = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999),
      );

      if (query.compare !== false) {
        compareStartDate = new Date(
          Date.UTC(
            startDate.getUTCFullYear(),
            startDate.getUTCMonth() - 1,
            1,
            0,
            0,
            0,
            0,
          ),
        );
        compareEndDate = new Date(
          Date.UTC(
            startDate.getUTCFullYear(),
            startDate.getUTCMonth(),
            0,
            23,
            59,
            59,
            999,
          ),
        );
      }
    } else if (query.preset === 'previous-year') {
      aggregateType = 'Yearly';
      startDate = new Date(
        Date.UTC(now.getUTCFullYear() - 1, 0, 1, 0, 0, 0, 0),
      );
      endDate = new Date(
        Date.UTC(now.getUTCFullYear() - 1, 11, 31, 23, 59, 59, 999),
      );

      if (query.compare !== false) {
        compareStartDate = new Date(
          Date.UTC(startDate.getUTCFullYear() - 1, 0, 1, 0, 0, 0, 0),
        );
        compareEndDate = new Date(
          Date.UTC(startDate.getUTCFullYear() - 1, 11, 31, 23, 59, 59, 999),
        );
      }
    } else {
      startDate = query.startDate
        ? new Date(query.startDate)
        : new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      endDate = query.endDate ? new Date(query.endDate) : new Date(now);

      if (query.compare) {
        const durationMs = endDate.getTime() - startDate.getTime();
        compareStartDate = new Date(startDate.getTime() - durationMs);
        compareEndDate = new Date(startDate.getTime());
      }
    }

    return {
      startDate,
      endDate,
      compareStartDate,
      compareEndDate,
      aggregateType,
    };
  }

  async calculateKpis(user: any, query: KpiQueryDto) {
    const role = user.role || (user.roles && user.roles[0]) || 'Staff';
    let departmentId = query.departmentId;

    if (role !== 'Supervisor' && role !== 'Administrator') {
      const staff = await this.prisma.staff.findFirst({
        where: { userId: user.userId || user.sub },
      });
      if (!staff || !staff.departmentId) {
        throw new ForbiddenException(
          'Access denied: No department assigned to your staff profile',
        );
      }

      if (departmentId && departmentId !== staff.departmentId) {
        throw new ForbiddenException(
          'Access denied: Cannot query outside assigned department domain',
        );
      }
      departmentId = staff.departmentId;
    }

    const {
      startDate,
      endDate,
      compareStartDate,
      compareEndDate,
      aggregateType,
    } = this.resolveDateRange(query);

    let currentMetrics: any;
    if (aggregateType) {
      currentMetrics = await this.getMetricsFromAggregateOrScan(
        startDate,
        endDate,
        aggregateType,
        departmentId,
      );
    } else {
      currentMetrics = await this.getMetricsForRange(
        startDate,
        endDate,
        departmentId,
      );
    }

    let previousMetrics: any = null;
    if (compareStartDate && compareEndDate) {
      if (aggregateType) {
        previousMetrics = await this.getMetricsFromAggregateOrScan(
          compareStartDate,
          compareEndDate,
          aggregateType,
          departmentId,
        );
      } else {
        previousMetrics = await this.getMetricsForRange(
          compareStartDate,
          compareEndDate,
          departmentId,
        );
      }
    }

    return this.formatMetricsResponse(currentMetrics, previousMetrics);
  }

  private async getMetricsFromAggregateOrScan(
    startDate: Date,
    endDate: Date,
    type: string,
    departmentId?: string,
  ) {
    const existing = await this.prisma.analyticsAggregate.findFirst({
      where: {
        aggregateType: type,
        periodStart: {
          gte: new Date(startDate.getTime() - 1000),
          lte: new Date(startDate.getTime() + 1000),
        },
        periodEnd: {
          gte: new Date(endDate.getTime() - 1000),
          lte: new Date(endDate.getTime() + 1000),
        },
        departmentId: departmentId || null,
      },
    });

    if (existing) {
      return {
        workforce: {
          totalStaff: existing.totalStaff,
          activeStaff: existing.activeStaff,
          onLeaveStaff: existing.onLeaveStaff,
          shiftCompliance: existing.shiftCompliance,
          assignmentLoad: existing.assignmentLoad,
        },
        assignment: {
          assignmentsCreated: existing.assignmentsCreated,
          assignmentsAccepted: existing.assignmentsAccepted,
          assignmentsRejected: existing.assignmentsRejected,
          assignmentsCompleted: existing.assignmentsCompleted,
          assignmentSuccessRate: existing.assignmentSuccessRate,
        },
        emergency: {
          emergencyTotalCount: existing.emergencyTotalCount,
          emergencyAvgResponseTime: existing.emergencyAvgResponseTime,
          emergencyEscalationRate: existing.emergencyEscalationRate,
          emergencyAvgCompletionTime: existing.emergencyAvgCompletionTime,
        },
        theatre: {
          theatreCasesScheduled: existing.theatreCasesScheduled,
          theatreDelayedProcedures: existing.theatreDelayedProcedures,
          theatreCancelledProcedures: existing.theatreCancelledProcedures,
          theatreUtilizationPercentage: existing.theatreUtilizationPercentage,
          carmUtilizationPercentage: existing.carmUtilizationPercentage,
        },
        security: {
          notificationsDelivered: existing.notificationsDelivered,
          userLogins: existing.userLogins,
          failedLogins: existing.failedLogins,
          permissionViolations: existing.permissionViolations,
        },
      };
    }

    // Fallback to deep scan and compile in background
    const metrics = await this.getMetricsForRange(
      startDate,
      endDate,
      departmentId,
    );
    this.compileSnapshot(startDate, endDate, type, departmentId).catch(
      () => {},
    );
    return metrics;
  }

  async getMetricsForRange(
    startDate: Date,
    endDate: Date,
    departmentId?: string,
  ) {
    const whereStaff: any = {};
    const whereStaffShift: any = {
      shiftDate: { gte: startDate, lte: endDate },
    };
    const whereAssignment: any = {
      createdAt: { gte: startDate, lte: endDate },
    };
    const whereEmergency: any = {
      createdAt: { gte: startDate, lte: endDate },
    };
    const whereTheatre: any = {
      scheduledDatetime: { gte: startDate, lte: endDate },
    };
    const whereNotification: any = {
      sentAt: { gte: startDate, lte: endDate },
    };
    const whereAudit: any = {
      createdAt: { gte: startDate, lte: endDate },
    };

    if (departmentId) {
      whereStaff.departmentId = departmentId;
      whereStaffShift.departmentId = departmentId;
      whereAssignment.staff = { departmentId };
      whereEmergency.assignment = { staff: { departmentId } };
      whereTheatre.assignment = { staff: { departmentId } };
      whereNotification.user = { staff: { departmentId } };
      whereAudit.user = { staff: { departmentId } };
    }

    // 1. Workforce metrics
    const totalStaff = await this.prisma.staff.count({ where: whereStaff });
    const activeStaff = await this.prisma.staff.count({
      where: { ...whereStaff, status: 'Active' },
    });
    const onLeaveStaff = await this.prisma.staff.count({
      where: {
        ...whereStaff,
        leaveRequests: {
          some: {
            status: 'Approved',
            startDate: { lte: endDate },
            endDate: { gte: startDate },
          },
        },
      },
    });

    const totalShifts = await this.prisma.staffShift.count({
      where: whereStaffShift,
    });
    const publishedShifts = await this.prisma.staffShift.count({
      where: { ...whereStaffShift, status: 'Published' },
    });
    const shiftCompliance =
      totalShifts > 0 ? (publishedShifts / totalShifts) * 100 : 0;

    const assignmentsCreated = await this.prisma.assignment.count({
      where: whereAssignment,
    });
    const assignmentLoad =
      activeStaff > 0 ? assignmentsCreated / activeStaff : 0;

    // 2. Assignment metrics
    const assignmentsAccepted = await this.prisma.assignment.count({
      where: { ...whereAssignment, status: 'Accepted' },
    });
    const assignmentsRejected = await this.prisma.assignment.count({
      where: { ...whereAssignment, status: 'Rejected' },
    });
    const assignmentsCompleted = await this.prisma.assignment.count({
      where: { ...whereAssignment, status: 'Completed' },
    });
    const assignmentSuccessRate =
      assignmentsCreated > 0
        ? (assignmentsCompleted / assignmentsCreated) * 100
        : 0;

    // 3. Emergency metrics
    const emergencyTotalCount = await this.prisma.emergencyRequest.count({
      where: whereEmergency,
    });

    const responseTimeData = await this.prisma.emergencyRequest.findMany({
      where: {
        ...whereEmergency,
        acknowledgedAt: { not: null },
      },
      select: {
        createdAt: true,
        acknowledgedAt: true,
      },
    });
    let totalResponseTimeMs = 0;
    responseTimeData.forEach((req) => {
      if (req.acknowledgedAt) {
        totalResponseTimeMs +=
          req.acknowledgedAt.getTime() - req.createdAt.getTime();
      }
    });
    const emergencyAvgResponseTime =
      responseTimeData.length > 0
        ? totalResponseTimeMs / responseTimeData.length / 1000
        : 0;

    const escalatedEmergencies = await this.prisma.emergencyRequest.count({
      where: {
        ...whereEmergency,
        OR: [{ isEscalated: true }, { escalatedAt: { not: null } }],
      },
    });
    const emergencyEscalationRate =
      emergencyTotalCount > 0
        ? (escalatedEmergencies / emergencyTotalCount) * 100
        : 0;

    const completionTimeData = await this.prisma.emergencyRequest.findMany({
      where: {
        ...whereEmergency,
        assignment: {
          status: 'Completed',
          completedAt: { not: null },
        },
      },
      select: {
        createdAt: true,
        assignment: {
          select: {
            completedAt: true,
          },
        },
      },
    });
    let totalCompletionTimeMs = 0;
    completionTimeData.forEach((req) => {
      if (req.assignment?.completedAt) {
        totalCompletionTimeMs +=
          req.assignment.completedAt.getTime() - req.createdAt.getTime();
      }
    });
    const emergencyAvgCompletionTime =
      completionTimeData.length > 0
        ? totalCompletionTimeMs / completionTimeData.length / 1000
        : 0;

    // 4. Theatre & C-Arm metrics
    const theatreCasesScheduled = await this.prisma.theatreRequest.count({
      where: whereTheatre,
    });
    const theatreDelayedProcedures = await this.prisma.theatreRequest.count({
      where: {
        ...whereTheatre,
        status: { notIn: ['Completed', 'Cancelled'] },
        scheduledDatetime: { lt: endDate },
      },
    });
    const theatreCancelledProcedures = await this.prisma.theatreRequest.count({
      where: {
        ...whereTheatre,
        status: 'Cancelled',
      },
    });

    const activeOrCompletedTheatre = await this.prisma.theatreRequest.count({
      where: {
        ...whereTheatre,
        status: { in: ['In Progress', 'Processing', 'Completed'] },
      },
    });
    const theatreUtilizationPercentage =
      theatreCasesScheduled > 0
        ? (activeOrCompletedTheatre / theatreCasesScheduled) * 100
        : 0;

    const whereCarm: any = {
      scheduledDatetime: { gte: startDate, lte: endDate },
    };
    if (departmentId) {
      whereCarm.theatreRequest = { assignment: { staff: { departmentId } } };
    }
    const carmTotalCount = await this.prisma.cArmRequest.count({
      where: whereCarm,
    });
    const activeOrCompletedCarm = await this.prisma.cArmRequest.count({
      where: {
        ...whereCarm,
        OR: [
          { equipmentStatus: 'Deployed' },
          { status: { in: ['Completed', 'In Progress'] } },
        ],
      },
    });
    const carmUtilizationPercentage =
      carmTotalCount > 0 ? (activeOrCompletedCarm / carmTotalCount) * 100 : 0;

    // 5. Security metrics
    const notificationsDelivered = await this.prisma.notification.count({
      where: {
        ...whereNotification,
        status: {
          in: ['Sent', 'Delivered', 'Viewed', 'Acknowledged', 'Escalated'],
        },
      },
    });
    const userLogins = await this.prisma.auditLog.count({
      where: {
        ...whereAudit,
        eventType: 'LOGIN_SUCCESS',
      },
    });
    const failedLogins = await this.prisma.auditLog.count({
      where: {
        ...whereAudit,
        eventType: 'AUTH_FAILURE',
      },
    });
    const permissionViolations = await this.prisma.auditLog.count({
      where: {
        ...whereAudit,
        eventType: 'PERMISSION_VIOLATION',
      },
    });

    return {
      workforce: {
        totalStaff,
        activeStaff,
        onLeaveStaff,
        shiftCompliance,
        assignmentLoad,
      },
      assignment: {
        assignmentsCreated,
        assignmentsAccepted,
        assignmentsRejected,
        assignmentsCompleted,
        assignmentSuccessRate,
      },
      emergency: {
        emergencyTotalCount,
        emergencyAvgResponseTime,
        emergencyEscalationRate,
        emergencyAvgCompletionTime,
      },
      theatre: {
        theatreCasesScheduled,
        theatreDelayedProcedures,
        theatreCancelledProcedures,
        theatreUtilizationPercentage,
        carmUtilizationPercentage,
      },
      security: {
        notificationsDelivered,
        userLogins,
        failedLogins,
        permissionViolations,
      },
    };
  }

  async compileSnapshot(
    periodStart: Date,
    periodEnd: Date,
    type: string,
    departmentId?: string,
  ) {
    const metrics = await this.getMetricsForRange(
      periodStart,
      periodEnd,
      departmentId,
    );

    const whereClause: any = {
      aggregateType: type,
      periodStart,
      periodEnd,
      departmentId: departmentId || null,
    };

    const data = {
      aggregateType: type,
      periodStart,
      periodEnd,
      departmentId: departmentId || null,

      totalStaff: metrics.workforce.totalStaff,
      activeStaff: metrics.workforce.activeStaff,
      onLeaveStaff: metrics.workforce.onLeaveStaff,
      shiftCompliance: metrics.workforce.shiftCompliance,
      assignmentLoad: metrics.workforce.assignmentLoad,

      assignmentsCreated: metrics.assignment.assignmentsCreated,
      assignmentsAccepted: metrics.assignment.assignmentsAccepted,
      assignmentsRejected: metrics.assignment.assignmentsRejected,
      assignmentsCompleted: metrics.assignment.assignmentsCompleted,
      assignmentSuccessRate: metrics.assignment.assignmentSuccessRate,

      emergencyTotalCount: metrics.emergency.emergencyTotalCount,
      emergencyAvgResponseTime: metrics.emergency.emergencyAvgResponseTime,
      emergencyEscalationRate: metrics.emergency.emergencyEscalationRate,
      emergencyAvgCompletionTime: metrics.emergency.emergencyAvgCompletionTime,

      theatreCasesScheduled: metrics.theatre.theatreCasesScheduled,
      theatreDelayedProcedures: metrics.theatre.theatreDelayedProcedures,
      theatreCancelledProcedures: metrics.theatre.theatreCancelledProcedures,
      theatreUtilizationPercentage:
        metrics.theatre.theatreUtilizationPercentage,
      carmUtilizationPercentage: metrics.theatre.carmUtilizationPercentage,

      notificationsDelivered: metrics.security.notificationsDelivered,
      userLogins: metrics.security.userLogins,
      failedLogins: metrics.security.failedLogins,
      permissionViolations: metrics.security.permissionViolations,
    };

    const existing = await this.prisma.analyticsAggregate.findFirst({
      where: whereClause,
    });

    if (existing) {
      return this.prisma.analyticsAggregate.update({
        where: { id: existing.id },
        data,
      });
    } else {
      return this.prisma.analyticsAggregate.create({
        data,
      });
    }
  }

  private formatMetricsResponse(current: any, previous: any | null) {
    const buildValue = (curr: number, prev?: number) => {
      if (prev === undefined || prev === null) {
        return {
          current: curr,
          previous: null,
          delta: null,
          percentageDelta: null,
        };
      }
      const delta = curr - prev;
      const percentageDelta = prev > 0 ? (delta / prev) * 100 : 0;
      return {
        current: curr,
        previous: prev,
        delta,
        percentageDelta,
      };
    };

    const getPrevValue = (sector: string, metric: string) => {
      return previous ? previous[sector][metric] : undefined;
    };

    return {
      workforce: {
        totalStaff: buildValue(
          current.workforce.totalStaff,
          getPrevValue('workforce', 'totalStaff'),
        ),
        activeStaff: buildValue(
          current.workforce.activeStaff,
          getPrevValue('workforce', 'activeStaff'),
        ),
        onLeaveStaff: buildValue(
          current.workforce.onLeaveStaff,
          getPrevValue('workforce', 'onLeaveStaff'),
        ),
        shiftCompliance: buildValue(
          current.workforce.shiftCompliance,
          getPrevValue('workforce', 'shiftCompliance'),
        ),
        assignmentLoad: buildValue(
          current.workforce.assignmentLoad,
          getPrevValue('workforce', 'assignmentLoad'),
        ),
      },
      assignment: {
        assignmentsCreated: buildValue(
          current.assignment.assignmentsCreated,
          getPrevValue('assignment', 'assignmentsCreated'),
        ),
        assignmentsAccepted: buildValue(
          current.assignment.assignmentsAccepted,
          getPrevValue('assignment', 'assignmentsAccepted'),
        ),
        assignmentsRejected: buildValue(
          current.assignment.assignmentsRejected,
          getPrevValue('assignment', 'assignmentsRejected'),
        ),
        assignmentsCompleted: buildValue(
          current.assignment.assignmentsCompleted,
          getPrevValue('assignment', 'assignmentsCompleted'),
        ),
        assignmentSuccessRate: buildValue(
          current.assignment.assignmentSuccessRate,
          getPrevValue('assignment', 'assignmentSuccessRate'),
        ),
      },
      emergency: {
        emergencyTotalCount: buildValue(
          current.emergency.emergencyTotalCount,
          getPrevValue('emergency', 'emergencyTotalCount'),
        ),
        emergencyAvgResponseTime: buildValue(
          current.emergency.emergencyAvgResponseTime,
          getPrevValue('emergency', 'emergencyAvgResponseTime'),
        ),
        emergencyEscalationRate: buildValue(
          current.emergency.emergencyEscalationRate,
          getPrevValue('emergency', 'emergencyEscalationRate'),
        ),
        emergencyAvgCompletionTime: buildValue(
          current.emergency.emergencyAvgCompletionTime,
          getPrevValue('emergency', 'emergencyAvgCompletionTime'),
        ),
      },
      theatre: {
        theatreCasesScheduled: buildValue(
          current.theatre.theatreCasesScheduled,
          getPrevValue('theatre', 'theatreCasesScheduled'),
        ),
        theatreDelayedProcedures: buildValue(
          current.theatre.theatreDelayedProcedures,
          getPrevValue('theatre', 'theatreDelayedProcedures'),
        ),
        theatreCancelledProcedures: buildValue(
          current.theatre.theatreCancelledProcedures,
          getPrevValue('theatre', 'theatreCancelledProcedures'),
        ),
        theatreUtilizationPercentage: buildValue(
          current.theatre.theatreUtilizationPercentage,
          getPrevValue('theatre', 'theatreUtilizationPercentage'),
        ),
        carmUtilizationPercentage: buildValue(
          current.theatre.carmUtilizationPercentage,
          getPrevValue('theatre', 'carmUtilizationPercentage'),
        ),
      },
      security: {
        notificationsDelivered: buildValue(
          current.security.notificationsDelivered,
          getPrevValue('security', 'notificationsDelivered'),
        ),
        userLogins: buildValue(
          current.security.userLogins,
          getPrevValue('security', 'userLogins'),
        ),
        failedLogins: buildValue(
          current.security.failedLogins,
          getPrevValue('security', 'failedLogins'),
        ),
        permissionViolations: buildValue(
          current.security.permissionViolations,
          getPrevValue('security', 'permissionViolations'),
        ),
      },
    };
  }
}
