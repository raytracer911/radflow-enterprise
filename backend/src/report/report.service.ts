import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { KpiEngineService } from '../analytics/kpi-engine.service';
import { Cron } from '@nestjs/schedule';
import * as fs from 'fs';
import * as path from 'path';
import PDFDocument from 'pdfkit';
import * as ExcelJS from 'exceljs';

@Injectable()
export class ReportService implements OnModuleInit {
  private reportDir = './stored_reports';

  constructor(
    private readonly prisma: PrismaService,
    private readonly kpiEngine: KpiEngineService,
  ) {}

  onModuleInit() {
    try {
      const targetDir = path.resolve(process.cwd(), this.reportDir);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      this.reportDir = targetDir;
      console.log(
        `[Scheduled Report] Report directory initialized at ${this.reportDir}`,
      );
    } catch (err) {
      console.error(
        `[Scheduled Report] Failed to initialize report directory: ${err.message}`,
      );
    }
  }

  async compileReport(customName?: string) {
    const timestamp = new Date().toISOString();
    const reportName =
      customName || `KPI Performance Summary - ${new Date().toLocaleString()}`;

    // Resolve default generatedBy user ID (fallback to system admin)
    let generatedBy: string | null = null;
    const adminUser = await this.prisma.user.findFirst({
      where: {
        role: {
          name: 'Administrator',
        },
      },
    });
    generatedBy =
      adminUser?.id || (await this.prisma.user.findFirst())?.id || null;

    const filePath = `reports/kpi_report_${Date.now()}.json`;

    // 1. Fetch all shifts
    const shifts = await this.prisma.shift.findMany({
      include: {
        staffProfiles: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            availability: true,
          },
        },
      },
    });

    // 2. Fetch all assignments
    const assignments = await this.prisma.assignment.findMany({
      include: {
        staff: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    // 3. Fetch all emergency requests
    const emergencyRequests = await this.prisma.emergencyRequest.findMany({
      include: {
        assignment: {
          include: {
            staff: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        },
      },
    });

    // 4. Fetch all theatre requests
    const theatreRequests = await this.prisma.theatreRequest.findMany({
      include: {
        cArmRequests: true,
        assignment: {
          include: {
            staff: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        },
      },
    });

    // 5. Structure payload
    const dataPayload = JSON.stringify({
      compiledAt: timestamp,
      shifts,
      assignments,
      emergencyRequests,
      theatreRequests,
    });

    // 6. Save in Report table
    return this.prisma.report.create({
      data: {
        name: reportName,
        reportName: reportName,
        reportType: 'KPI',
        dataPayload,
        generatedBy,
        filePath,
      },
      select: {
        id: true,
        name: true,
        reportType: true,
        createdAt: true,
      },
    });
  }

  async generateScheduledReport(
    type: 'Daily' | 'Weekly' | 'Monthly',
    format: 'pdf' | 'xlsx' | 'csv',
  ) {
    let startDate: Date;
    let endDate: Date;
    const now = new Date();

    if (type === 'Daily') {
      startDate = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - 1,
        0,
        0,
        0,
        0,
      );
      endDate = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - 1,
        23,
        59,
        59,
        999,
      );
    } else if (type === 'Weekly') {
      startDate = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - 7,
        0,
        0,
        0,
        0,
      );
      endDate = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - 1,
        23,
        59,
        59,
        999,
      );
    } else {
      startDate = new Date(
        now.getFullYear(),
        now.getMonth() - 1,
        1,
        0,
        0,
        0,
        0,
      );
      endDate = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    }

    const adminUser = await this.prisma.user.findFirst({
      where: { role: { name: 'Administrator' } },
    });
    const generatedBy = adminUser?.id || null;

    const kpis: any = await this.kpiEngine.calculateKpis(
      {
        role: 'Administrator',
        sub: generatedBy || 'system',
        username: 'System Cron',
      },
      {
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        compare: false,
      },
    );

    const metrics: any = {};
    for (const sector of Object.keys(kpis)) {
      metrics[sector] = {};
      for (const key of Object.keys(kpis[sector])) {
        metrics[sector][key] =
          kpis[sector][key]?.current !== undefined
            ? kpis[sector][key].current
            : kpis[sector][key];
      }
    }

    const dateStr = startDate.toISOString().split('T')[0];
    const timestampStr = Date.now();
    const finalFilename = `report_${type.toLowerCase()}_summary_${dateStr}_${timestampStr}.${format}`;
    const filePath = path.join(this.reportDir, finalFilename);
    const relativeFilePath = `./stored_reports/${finalFilename}`;

    if (format === 'pdf') {
      const doc = new PDFDocument({ margin: 30, size: 'A4' });
      doc
        .fillColor('#0F172A')
        .fontSize(16)
        .text(`RADFLOW ENTERPRISE - ${type.toUpperCase()} SUMMARY REPORT`, {
          align: 'center',
          underline: true,
        });
      doc
        .fontSize(10)
        .fillColor('#475569')
        .text(
          `Period: ${startDate.toDateString()} to ${endDate.toDateString()}`,
          { align: 'center' },
        );
      doc.moveDown(1.5);

      // Section: Workforce Domain
      doc.fillColor('#0F172A').fontSize(12).text('1. WORKFORCE PERFORMANCE');
      doc.moveDown(0.5);
      doc.fontSize(9).fillColor('#334155');
      doc.text(`  • Total Staff: ${metrics.workforce.totalStaff}`);
      doc.text(`  • Active Staff: ${metrics.workforce.activeStaff}`);
      doc.text(`  • Staff On Leave: ${metrics.workforce.onLeaveStaff}`);
      doc.text(
        `  • Shift Compliance: ${(metrics.workforce.shiftCompliance || 0).toFixed(1)}%`,
      );
      doc.text(
        `  • Staff Utilization: ${(metrics.workforce.assignmentLoad || 0).toFixed(1)}%`,
      );
      doc.moveDown(1);

      // Section: Assignment Domain
      doc.fillColor('#0F172A').fontSize(12).text('2. ASSIGNMENT METRICS');
      doc.moveDown(0.5);
      doc.fontSize(9).fillColor('#334155');
      doc.text(
        `  • Assignments Created: ${metrics.assignment.assignmentsCreated}`,
      );
      doc.text(
        `  • Assignments Accepted: ${metrics.assignment.assignmentsAccepted}`,
      );
      doc.text(
        `  • Assignments Rejected: ${metrics.assignment.assignmentsRejected}`,
      );
      doc.text(
        `  • Assignments Completed: ${metrics.assignment.assignmentsCompleted}`,
      );
      doc.text(
        `  • Success Rate: ${(metrics.assignment.assignmentSuccessRate || 0).toFixed(1)}%`,
      );
      doc.moveDown(1);

      // Section: Emergency Domain
      doc
        .fillColor('#0F172A')
        .fontSize(12)
        .text('3. EMERGENCY & TRAUMA PERFORMANCE');
      doc.moveDown(0.5);
      doc.fontSize(9).fillColor('#334155');
      doc.text(
        `  • Total Emergencies: ${metrics.emergency.emergencyTotalCount}`,
      );
      doc.text(
        `  • Avg Response Time: ${(metrics.emergency.emergencyAvgResponseTime || 0).toFixed(1)} mins`,
      );
      doc.text(
        `  • Escalation Rate: ${(metrics.emergency.emergencyEscalationRate || 0).toFixed(1)}%`,
      );
      doc.text(
        `  • Avg Completion Time: ${(metrics.emergency.emergencyAvgCompletionTime || 0).toFixed(1)} mins`,
      );
      doc.moveDown(1);

      // Section: Theatre Domain
      doc.fillColor('#0F172A').fontSize(12).text('4. THEATRE & C-ARM DISPATCH');
      doc.moveDown(0.5);
      doc.fontSize(9).fillColor('#334155');
      doc.text(`  • Cases Scheduled: ${metrics.theatre.theatreCasesScheduled}`);
      doc.text(
        `  • Delayed Procedures: ${metrics.theatre.theatreDelayedProcedures}`,
      );
      doc.text(
        `  • Cancelled Procedures: ${metrics.theatre.theatreCancelledProcedures}`,
      );
      doc.text(
        `  • Theatre Utilization: ${(metrics.theatre.theatreUtilizationPercentage || 0).toFixed(1)}%`,
      );
      doc.text(
        `  • C-Arm Utilization: ${(metrics.theatre.carmUtilizationPercentage || 0).toFixed(1)}%`,
      );
      doc.moveDown(1);

      // Section: Security & System Health
      doc
        .fillColor('#0F172A')
        .fontSize(12)
        .text('5. SYSTEM INTEGRITY & SECURITY');
      doc.moveDown(0.5);
      doc.fontSize(9).fillColor('#334155');
      doc.text(
        `  • Notifications Delivered: ${metrics.security.notificationsDelivered}`,
      );
      doc.text(`  • Successful User Logins: ${metrics.security.userLogins}`);
      doc.text(`  • Failed Logins Locked: ${metrics.security.failedLogins}`);
      doc.text(
        `  • Permission Claim Violations: ${metrics.security.permissionViolations}`,
      );

      const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', (err) => reject(err));
        doc.end();
      });
      fs.writeFileSync(filePath, pdfBuffer);
    } else if (format === 'xlsx') {
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet(`${type} Summary`);
      worksheet.addRow([
        'RADFLOW ENTERPRISE - ' + type.toUpperCase() + ' SUMMARY REPORT',
      ]);
      worksheet.addRow([
        `Period: ${startDate.toDateString()} to ${endDate.toDateString()}`,
      ]);
      worksheet.addRow([]);

      worksheet.addRow(['Domain', 'Metric Name', 'Value']);
      worksheet.addRow([
        'Workforce',
        'Total Staff',
        metrics.workforce.totalStaff,
      ]);
      worksheet.addRow([
        'Workforce',
        'Active Staff',
        metrics.workforce.activeStaff,
      ]);
      worksheet.addRow([
        'Workforce',
        'Staff On Leave',
        metrics.workforce.onLeaveStaff,
      ]);
      worksheet.addRow([
        'Workforce',
        'Shift Compliance (%)',
        metrics.workforce.shiftCompliance,
      ]);
      worksheet.addRow([
        'Workforce',
        'Staff Utilization (%)',
        metrics.workforce.assignmentLoad,
      ]);

      worksheet.addRow([
        'Assignment',
        'Assignments Created',
        metrics.assignment.assignmentsCreated,
      ]);
      worksheet.addRow([
        'Assignment',
        'Assignments Accepted',
        metrics.assignment.assignmentsAccepted,
      ]);
      worksheet.addRow([
        'Assignment',
        'Assignments Rejected',
        metrics.assignment.assignmentsRejected,
      ]);
      worksheet.addRow([
        'Assignment',
        'Assignments Completed',
        metrics.assignment.assignmentsCompleted,
      ]);
      worksheet.addRow([
        'Assignment',
        'Success Rate (%)',
        metrics.assignment.assignmentSuccessRate,
      ]);

      worksheet.addRow([
        'Emergency',
        'Total Emergencies',
        metrics.emergency.emergencyTotalCount,
      ]);
      worksheet.addRow([
        'Emergency',
        'Avg Response Time (mins)',
        metrics.emergency.emergencyAvgResponseTime,
      ]);
      worksheet.addRow([
        'Emergency',
        'Escalation Rate (%)',
        metrics.emergency.emergencyEscalationRate,
      ]);
      worksheet.addRow([
        'Emergency',
        'Avg Completion Time (mins)',
        metrics.emergency.emergencyAvgCompletionTime,
      ]);

      worksheet.addRow([
        'Theatre',
        'Cases Scheduled',
        metrics.theatre.theatreCasesScheduled,
      ]);
      worksheet.addRow([
        'Theatre',
        'Delayed Procedures',
        metrics.theatre.theatreDelayedProcedures,
      ]);
      worksheet.addRow([
        'Theatre',
        'Cancelled Procedures',
        metrics.theatre.theatreCancelledProcedures,
      ]);
      worksheet.addRow([
        'Theatre',
        'Theatre Utilization (%)',
        metrics.theatre.theatreUtilizationPercentage,
      ]);
      worksheet.addRow([
        'Theatre',
        'C-Arm Utilization (%)',
        metrics.theatre.carmUtilizationPercentage,
      ]);

      worksheet.addRow([
        'Security',
        'Notifications Delivered',
        metrics.security.notificationsDelivered,
      ]);
      worksheet.addRow([
        'Security',
        'Successful Logins',
        metrics.security.userLogins,
      ]);
      worksheet.addRow([
        'Security',
        'Failed Logins',
        metrics.security.failedLogins,
      ]);
      worksheet.addRow([
        'Security',
        'Permission Violations',
        metrics.security.permissionViolations,
      ]);

      const excelBuffer = await workbook.xlsx.writeBuffer();
      fs.writeFileSync(filePath, Buffer.from(excelBuffer));
    } else {
      let csvContent = `RADFLOW ENTERPRISE - ${type.toUpperCase()} SUMMARY REPORT\n`;
      csvContent += `Period: ${startDate.toDateString()} to ${endDate.toDateString()}\n\n`;
      csvContent += `Domain,Metric Name,Value\n`;
      csvContent += `Workforce,Total Staff,${metrics.workforce.totalStaff}\n`;
      csvContent += `Workforce,Active Staff,${metrics.workforce.activeStaff}\n`;
      csvContent += `Workforce,Staff On Leave,${metrics.workforce.onLeaveStaff}\n`;
      csvContent += `Workforce,Shift Compliance (%),${metrics.workforce.shiftCompliance}\n`;
      csvContent += `Workforce,Staff Utilization (%),${metrics.workforce.assignmentLoad}\n`;
      csvContent += `Assignment,Assignments Created,${metrics.assignment.assignmentsCreated}\n`;
      csvContent += `Assignment,Assignments Accepted,${metrics.assignment.assignmentsAccepted}\n`;
      csvContent += `Assignment,Assignments Rejected,${metrics.assignment.assignmentsRejected}\n`;
      csvContent += `Assignment,Assignments Completed,${metrics.assignment.assignmentsCompleted}\n`;
      csvContent += `Assignment,Success Rate (%),${metrics.assignment.assignmentSuccessRate}\n`;
      csvContent += `Emergency,Total Emergencies,${metrics.emergency.emergencyTotalCount}\n`;
      csvContent += `Emergency,Avg Response Time (mins),${metrics.emergency.emergencyAvgResponseTime}\n`;
      csvContent += `Emergency,Escalation Rate (%),${metrics.emergency.emergencyEscalationRate}\n`;
      csvContent += `Emergency,Avg Completion Time (mins),${metrics.emergency.emergencyAvgCompletionTime}\n`;
      csvContent += `Theatre,Cases Scheduled,${metrics.theatre.theatreCasesScheduled}\n`;
      csvContent += `Theatre,Delayed Procedures,${metrics.theatre.theatreDelayedProcedures}\n`;
      csvContent += `Theatre,Cancelled Procedures,${metrics.theatre.theatreCancelledProcedures}\n`;
      csvContent += `Theatre,Theatre Utilization (%),${metrics.theatre.theatreUtilizationPercentage}\n`;
      csvContent += `Theatre,C-Arm Utilization (%),${metrics.theatre.carmUtilizationPercentage}\n`;
      csvContent += `Security,Notifications Delivered,${metrics.security.notificationsDelivered}\n`;
      csvContent += `Security,Successful Logins,${metrics.security.userLogins}\n`;
      csvContent += `Security,Failed Logins,${metrics.security.failedLogins}\n`;
      csvContent += `Security,Permission Violations,${metrics.security.permissionViolations}\n`;

      fs.writeFileSync(filePath, csvContent, 'utf8');
    }

    return this.prisma.report.create({
      data: {
        name: `${type} Summary (${format.toUpperCase()}) - ${dateStr}`,
        reportName: `${type} Summary - ${dateStr}.${format}`,
        reportType: `${type} Summary`,
        filePath: relativeFilePath,
        dataPayload: JSON.stringify(metrics),
        generatedBy,
      },
    });
  }

  @Cron('0 0 * * *') // Daily Summary at midnight
  async handleDailyReportCron() {
    console.log(
      '[ScheduledReportWorker] Triggering Daily Summary report generation...',
    );
    await this.generateScheduledReport('Daily', 'pdf').catch((e) =>
      console.error(e),
    );
    await this.generateScheduledReport('Daily', 'xlsx').catch((e) =>
      console.error(e),
    );
    await this.generateScheduledReport('Daily', 'csv').catch((e) =>
      console.error(e),
    );
  }

  @Cron('0 0 * * 0') // Weekly Summary at Sunday midnight
  async handleWeeklyReportCron() {
    console.log(
      '[ScheduledReportWorker] Triggering Weekly Summary report generation...',
    );
    await this.generateScheduledReport('Weekly', 'pdf').catch((e) =>
      console.error(e),
    );
    await this.generateScheduledReport('Weekly', 'xlsx').catch((e) =>
      console.error(e),
    );
    await this.generateScheduledReport('Weekly', 'csv').catch((e) =>
      console.error(e),
    );
  }

  @Cron('0 0 1 * *') // Monthly Summary on 1st of month at midnight
  async handleMonthlyReportCron() {
    console.log(
      '[ScheduledReportWorker] Triggering Monthly Summary report generation...',
    );
    await this.generateScheduledReport('Monthly', 'pdf').catch((e) =>
      console.error(e),
    );
    await this.generateScheduledReport('Monthly', 'xlsx').catch((e) =>
      console.error(e),
    );
    await this.generateScheduledReport('Monthly', 'csv').catch((e) =>
      console.error(e),
    );
  }

  async findAll() {
    return this.prisma.report.findMany({
      select: {
        id: true,
        name: true,
        reportType: true,
        createdAt: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async findAllPaginated(
    page: number,
    limit: number,
    search?: string,
    sort?: string,
  ) {
    const skip = (page - 1) * limit;
    const take = limit;

    const where: any = {};
    if (search && search.trim() !== '') {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { reportType: { contains: search, mode: 'insensitive' } },
      ];
    }

    let orderBy: any = { createdAt: 'desc' };
    if (sort) {
      const parts = sort.split(':');
      const sortField = parts[0];
      const sortDir = parts[1] === 'asc' ? 'asc' : 'desc';
      if (['createdAt', 'name', 'reportType'].includes(sortField)) {
        orderBy = { [sortField]: sortDir };
      }
    }

    const [reports, total] = await Promise.all([
      this.prisma.report.findMany({
        where,
        skip,
        take,
        orderBy,
        select: {
          id: true,
          name: true,
          reportName: true,
          reportType: true,
          createdAt: true,
          generatedBy: true,
          filePath: true,
        },
      }),
      this.prisma.report.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      reports,
      meta: {
        total,
        page,
        limit,
        totalPages,
      },
    };
  }

  async findOne(id: string) {
    const report = await this.prisma.report.findUnique({
      where: { id },
    });
    if (!report) {
      throw new NotFoundException(`Report with ID ${id} not found`);
    }
    return report;
  }

  async remove(id: string) {
    const report = await this.findOne(id);
    // Remove file from disk if path exists
    if (report.filePath) {
      try {
        const fullPath = path.resolve(process.cwd(), report.filePath);
        if (fs.existsSync(fullPath)) {
          fs.unlinkSync(fullPath);
        }
      } catch (e) {}
    }
    return this.prisma.report.delete({
      where: { id },
      select: {
        id: true,
        name: true,
      },
    });
  }
}
