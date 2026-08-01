import {
  Injectable,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import * as ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { IsNotEmpty, IsString, IsOptional } from 'class-validator';

export class ExportQueryDto {
  @IsNotEmpty()
  @IsString()
  category: 'workforce' | 'assignment' | 'emergency' | 'theatre' | 'audit';

  @IsNotEmpty()
  @IsString()
  format: 'xlsx' | 'csv' | 'pdf';

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;

  @IsOptional()
  @IsString()
  departmentId?: string;
}

@Injectable()
export class ExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async generateExport(user: any, query: ExportQueryDto) {
    const { category, format, startDate, endDate, departmentId } = query;
    const role = user.role || (user.roles && user.roles[0]) || 'Staff';

    // 1. Hard RBAC Export Protection checks
    if (role === 'Staff') {
      throw new ForbiddenException(
        'Standard staff users are restricted from executing data downloads',
      );
    }

    if (role === 'Supervisor') {
      if (category === 'audit') {
        throw new ForbiddenException(
          'Supervisors are restricted from generating audit reports',
        );
      }

      // Confine Supervisor to their assigned department scope
      const staff = await this.prisma.staff.findFirst({
        where: { userId: user.sub || user.id },
      });
      if (!staff || !staff.departmentId) {
        throw new ForbiddenException(
          'Supervisor profile or department association not found',
        );
      }

      if (departmentId && departmentId !== staff.departmentId) {
        throw new ForbiddenException(
          'Supervisors are confined to their authorized department scope',
        );
      }
    }

    // Resolve date boundary conditions
    const dateFilter: any = {};
    if (startDate) {
      dateFilter.gte = new Date(startDate);
    }
    if (endDate) {
      dateFilter.lte = new Date(endDate);
    }
    const hasDateFilters = Object.keys(dateFilter).length > 0;

    // Fetch supervisor department if forced
    let activeDeptId = departmentId;
    if (role === 'Supervisor') {
      const staff = await this.prisma.staff.findFirst({
        where: { userId: user.sub || user.id },
      });
      activeDeptId = staff?.departmentId || undefined;
    }

    let recordsData: any[] = [];
    let headers: string[] = [];
    const reportName = `${category}_report`;

    // 2. Fetch data based on Report Category
    switch (category) {
      case 'workforce':
        const staffList = (await this.prisma.staff.findMany({
          where: activeDeptId ? { departmentId: activeDeptId } : {},
          include: {
            department: true,
            staffQualifications: { include: { qualification: true } },
            assignments: {
              include: { emergencyRequest: true, theatreRequest: true },
            },
          },
        })) as any[];

        recordsData = staffList.map((s) => {
          const shiftMinutes = 480; // Standard shift baseline
          let procedureMinutes = 0;
          s.assignments.forEach((a: any) => {
            if (a.theatreRequest?.durationMinutes)
              procedureMinutes += a.theatreRequest.durationMinutes;
            if (a.emergencyRequest?.durationMinutes)
              procedureMinutes += a.emergencyRequest.durationMinutes;
          });
          const utilRate =
            shiftMinutes > 0
              ? Math.round((procedureMinutes / shiftMinutes) * 1000) / 10
              : 0;

          return {
            id: s.id,
            name: `${s.firstName} ${s.lastName}`,
            email: s.email,
            employeeNumber: s.employeeNumber || 'N/A',
            status: s.status,
            availability: s.availability,
            department: s.department?.name || 'N/A',
            qualifications:
              s.staffQualifications
                .map((q: any) => q.qualification.name)
                .join(', ') || 'None',
            utilizationRate: `${utilRate}%`,
            totalCases: s.assignments.length,
          };
        });

        headers = [
          'ID',
          'Name',
          'Email',
          'Employee Number',
          'Status',
          'Availability',
          'Department',
          'Qualifications',
          'Utilization Rate',
          'Total Cases',
        ];
        break;

      case 'assignment':
        const assignmentList = (await this.prisma.assignment.findMany({
          where: {
            ...(hasDateFilters ? { createdAt: dateFilter } : {}),
            ...(activeDeptId
              ? {
                  staff: { departmentId: activeDeptId },
                }
              : {}),
          },
          include: {
            staff: true,
            createdByUser: true,
            assignmentHistories: true,
            emergencyRequest: true,
            theatreRequest: true,
          },
        })) as any[];

        recordsData = assignmentList.map((a) => {
          let acceptanceDuration = 'N/A';
          let completionDuration = 'N/A';

          // Duration calculations
          if (a.acceptanceTime) {
            acceptanceDuration = `${a.acceptanceTime}s`;
          }
          if (a.completedAt) {
            const diff =
              (a.completedAt.getTime() - a.createdAt.getTime()) / 1000;
            completionDuration = `${Math.round(diff)}s`;
          }

          const hasEscalations = a.assignmentHistories.some(
            (h: any) => h.newStatus === 'Escalated',
          );

          return {
            id: a.id,
            type: a.assignmentType || 'N/A',
            priority: a.priority || 'N/A',
            status: a.status,
            assignedStaff: a.staff
              ? `${a.staff.firstName} ${a.staff.lastName}`
              : 'Unassigned',
            createdBy: a.createdByUser?.username || 'System',
            acceptanceTime: acceptanceDuration,
            completionTime: completionDuration,
            escalated: hasEscalations ? 'Yes' : 'No',
            historyRecordsCount: a.assignmentHistories.length,
          };
        });

        headers = [
          'ID',
          'Type',
          'Priority',
          'Status',
          'Assigned Staff',
          'Created By',
          'Acceptance Duration',
          'Completion Duration',
          'Escalated',
          'History Count',
        ];
        break;

      case 'emergency':
        const emergencyList = (await this.prisma.emergencyRequest.findMany({
          where: {
            ...(hasDateFilters ? { createdAt: dateFilter } : {}),
            ...(activeDeptId
              ? { assignment: { staff: { departmentId: activeDeptId } } }
              : {}),
          },
          include: {
            assignment: { include: { staff: true } },
          },
        })) as any[];

        recordsData = emergencyList.map((e) => {
          let responseVelocity = 'N/A';
          if (e.acknowledgedAt) {
            const diff =
              (e.acknowledgedAt.getTime() - e.createdAt.getTime()) / 1000;
            responseVelocity = `${Math.round(diff)}s`;
          }

          return {
            id: e.id,
            patientId: e.patientIdentifier || 'N/A',
            modality: e.modality || 'N/A',
            triagePriority: e.priority || 'Normal',
            location: e.location || 'N/A',
            status: e.status,
            responseVelocity,
            assignedStaff: e.assignment?.staff
              ? `${e.assignment.staff.firstName} ${e.assignment.staff.lastName}`
              : 'None',
            createdAt: e.createdAt.toLocaleString(),
          };
        });

        headers = [
          'ID',
          'Patient ID',
          'Modality',
          'Triage Priority',
          'Location',
          'Status',
          'Response Velocity',
          'Assigned Staff',
          'Created At',
        ];
        break;

      case 'theatre':
        const theatreList = (await this.prisma.theatreRequest.findMany({
          where: {
            ...(hasDateFilters ? { createdAt: dateFilter } : {}),
            ...(activeDeptId
              ? { assignment: { staff: { departmentId: activeDeptId } } }
              : {}),
          },
          include: {
            cArmRequests: true,
            assignment: { include: { staff: true } },
          },
        })) as any[];

        recordsData = theatreList.map((t) => {
          return {
            id: t.id,
            patientId: t.patientId || 'N/A',
            procedureName: t.procedureName,
            room: t.theatreRoom || 'N/A',
            scheduledDatetime: t.scheduledDatetime?.toLocaleString() || 'N/A',
            durationMinutes: `${t.durationMinutes}m`,
            status: t.status,
            cArmRequired: t.cArmRequired ? 'Yes' : 'No',
            cArmCount: t.cArmRequests.length,
            assignedStaff: t.assignment?.staff
              ? `${t.assignment.staff.firstName} ${t.assignment.staff.lastName}`
              : 'None',
          };
        });

        headers = [
          'ID',
          'Patient ID',
          'Procedure Name',
          'Theatre Room',
          'Scheduled Time',
          'Duration',
          'Status',
          'C-Arm Required',
          'C-Arm Requests Count',
          'Assigned Staff',
        ];
        break;

      case 'audit':
        // Enforce hard block for non-admins
        if (role !== 'Administrator') {
          throw new ForbiddenException(
            'Audit logs are restricted to Administrator accounts only',
          );
        }

        const auditList = (await this.prisma.auditLog.findMany({
          where: hasDateFilters ? { createdAt: dateFilter } : {},
          include: { user: true },
          orderBy: { createdAt: 'desc' },
        })) as any[];

        recordsData = auditList.map((a) => {
          return {
            id: a.id,
            eventType: a.eventType,
            username: a.user?.username || 'System',
            reason: a.reason || 'N/A',
            ipAddress: a.ipAddress || 'N/A',
            deviceId: a.deviceId || 'N/A',
            timestamp: a.createdAt.toLocaleString(),
          };
        });

        headers = [
          'ID',
          'Event Type',
          'User',
          'Reason',
          'IP Address',
          'Device ID',
          'Timestamp',
        ];
        break;

      default:
        throw new BadRequestException(`Unknown export category: ${category}`);
    }

    let fileBuffer: Buffer;
    let mimeType: string;
    let fileExtension: string;

    // 3. Serialize into Target Formats
    if (format === 'csv') {
      const csvLines = [
        headers.join(','),
        ...recordsData.map((row) =>
          Object.values(row)
            .map((val) => `"${String(val ?? '').replace(/"/g, '""')}"`)
            .join(','),
        ),
      ];
      fileBuffer = Buffer.from(csvLines.join('\n'), 'utf8');
      mimeType = 'text/csv';
      fileExtension = 'csv';
    } else if (format === 'xlsx') {
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet(category.toUpperCase());

      // Set headers and row styles
      worksheet.getRow(1).values = headers;
      worksheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFF' } };
      worksheet.getRow(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: '0284C7' }, // Hospital Blue
      };

      recordsData.forEach((record) => {
        worksheet.addRow(Object.values(record));
      });

      // Autofit column widths
      worksheet.columns.forEach((col) => {
        let maxLen = 10;
        col.values?.forEach((val) => {
          if (val) {
            maxLen = Math.max(maxLen, String(val).length);
          }
        });
        col.width = maxLen + 2;
      });

      const excelBuffer = await workbook.xlsx.writeBuffer();
      fileBuffer = Buffer.from(excelBuffer);
      mimeType =
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      fileExtension = 'xlsx';
    } else if (format === 'pdf') {
      const doc = new PDFDocument({ margin: 30, size: 'A4' });

      // Draw administrative header layout
      doc
        .fillColor('#0F172A')
        .fontSize(16)
        .text('RADFLOW ENTERPRISE', { align: 'center', underline: true });
      doc
        .fontSize(11)
        .fillColor('#475569')
        .text(`CLINICAL OBSERVABILITY INTEGRITY REPORT`, { align: 'center' });
      doc.moveDown(1.5);

      // Metadata info
      doc
        .fontSize(9)
        .fillColor('#0284C7')
        .text(`REPORT CATEGORY: ${category.toUpperCase()}`);
      doc
        .fillColor('#475569')
        .text(`Generated By: ${user.username || 'System'}`);
      doc.text(`Timestamp: ${new Date().toISOString()}`);
      doc.text(
        `Department Scope: ${activeDeptId ? 'Department ID ' + activeDeptId : 'All Departments'}`,
      );
      doc.moveDown(1.5);

      // Render records
      recordsData.forEach((rec, idx) => {
        doc
          .fillColor('#1E293B')
          .fontSize(10)
          .text(`Record #${idx + 1}`, { underline: true });
        Object.entries(rec).forEach(([k, v]) => {
          doc.fontSize(8).fillColor('#475569').text(`  • ${k}: ${v}`);
        });
        doc.moveDown(0.5);
      });

      // Convert PDFKit stream to buffer asynchronously
      fileBuffer = await new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', (err) => reject(err));
        doc.end();
      });

      mimeType = 'application/pdf';
      fileExtension = 'pdf';
    } else {
      throw new BadRequestException(`Unknown export format: ${format}`);
    }

    const finalFilename = `${reportName}_${Date.now()}.${fileExtension}`;

    // 4. Immutably record export forensic audit logs
    const preciseTimestamp = new Date();
    await this.auditService.logEvent(
      'EXPORT_GENERATED',
      user.sub || user.id,
      {
        userId: user.sub || user.id,
        exportType: format.toUpperCase(),
        timestamp: preciseTimestamp.toISOString(),
        reportName: finalFilename,
      },
      `User generated clinical data export category [${category}] as [${format.toUpperCase()}].`,
    );

    return {
      buffer: fileBuffer,
      mimeType,
      filename: finalFilename,
    };
  }
}
