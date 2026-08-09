import {
  Injectable,
  BadRequestException,
  Inject,
  forwardRef,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ConfigService } from '../config/config.service';
import { RouterService } from '../router/router.service';
import { AppGateway } from '../websocket/app.gateway';

@Injectable()
export class Hl7IntegrationService implements OnModuleInit {
  private receivedCount = 0;
  private processedCount = 0;
  private failedCount = 0;
  private retryAttemptsCount = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    @Inject(forwardRef(() => RouterService))
    private readonly routerService: RouterService,
    private readonly gateway: AppGateway,
  ) {}

  async onModuleInit() {
    await this.refreshTelemetryCounts();
  }

  async refreshTelemetryCounts() {
    try {
      this.failedCount = await this.prisma.integrationErrorQueue.count({
        where: { status: { in: ['Pending_Review', 'Retried'] } },
      });

      const result = await this.prisma.integrationErrorQueue.aggregate({
        _sum: {
          retryAttempts: true,
        },
      });
      this.retryAttemptsCount = result._sum.retryAttempts || 0;

      const processedEmergencies = await this.prisma.emergencyRequest.count({
        where: { notes: { contains: 'HL7 Inbound Order ID:' } },
      });
      const processedTheatres = await this.prisma.theatreRequest.count({
        where: { notes: { contains: 'HL7 Inbound Order ID:' } },
      });
      this.processedCount = processedEmergencies + processedTheatres;

      const totalFailed = await this.prisma.integrationErrorQueue.count();
      this.receivedCount = this.processedCount + totalFailed;

      this.broadcastTelemetry();
    } catch (err) {
      console.warn('Failed to refresh telemetry counts:', err.message || err);
    }
  }

  /**
   * connectionStatus was previously hardcoded to 'Connected', which is why the
   * admin panel could show a green "ACTIVE" link next to a FAILED badge. There
   * is no inbound transport yet, so the only honest states are Disabled (toggle
   * off) or Not Configured (toggle on, but no connector wired up).
   */
  getTelemetry(risEnabled?: boolean) {
    return {
      messagesReceived: this.receivedCount,
      messagesProcessed: this.processedCount,
      failedMessages: this.failedCount,
      retryAttempts: this.retryAttemptsCount,
      connectionStatus: risEnabled === false ? 'Disabled' : 'Not Configured',
      connected: false,
    };
  }

  /** Telemetry with the live toggle state resolved from config. */
  async getTelemetrySnapshot() {
    let risEnabled = true;
    try {
      risEnabled = await this.configService.getBoolean('ris_enabled');
    } catch {
      // Fall back to the neutral 'Not Configured' reading.
    }
    return this.getTelemetry(risEnabled);
  }

  broadcastTelemetry() {
    this.gateway.broadcast('integration_telemetry', this.getTelemetry());
  }

  async retryFailedMessage(
    id: string,
    correctedMessage?: string,
  ): Promise<any> {
    const errorRecord = await this.prisma.integrationErrorQueue.findUnique({
      where: { id },
    });
    if (!errorRecord) {
      throw new BadRequestException(
        `Integration error log with ID ${id} not found.`,
      );
    }

    await this.prisma.integrationErrorQueue.update({
      where: { id },
      data: {
        retryAttempts: {
          increment: 1,
        },
      },
    });

    const messageToProcess = correctedMessage || errorRecord.rawMessage;
    const result = await this.processRawMessage(messageToProcess, true, id);
    return result;
  }

  async processRawMessage(
    rawMessage: string,
    isRetry = false,
    existingErrorRecordId?: string,
  ): Promise<any> {
    if (!isRetry) {
      this.receivedCount++;
      this.broadcastTelemetry();
    }

    try {
      // 1. Check toggles
      const hl7Enabled = await this.configService.getBoolean('hl7_enabled');
      const risEnabled = await this.configService.getBoolean('ris_enabled');

      if (!hl7Enabled || !risEnabled) {
        throw new BadRequestException(
          'Integration is disabled. Running in Standalone Mode.',
        );
      }

      // 2. Validate raw message format structures and required field presence constraints
      if (!rawMessage || rawMessage.trim() === '') {
        throw new BadRequestException('Empty HL7 message payload');
      }

      const lines = rawMessage
        .split(/[\r\n]+/)
        .map((line) => line.trim())
        .filter(Boolean);
      const segments: Record<string, string[]> = {};

      for (const line of lines) {
        const parts = line.split('|');
        const segmentId = parts[0].toUpperCase();
        segments[segmentId] = parts;
      }

      // Check minimum required segments
      if (!segments['MSH']) {
        throw new BadRequestException(
          'Invalid HL7 message: Missing MSH segment',
        );
      }
      if (!segments['PID']) {
        throw new BadRequestException(
          'Invalid HL7 message: Missing PID segment',
        );
      }
      if (!segments['OBR'] && !segments['ORC']) {
        throw new BadRequestException(
          'Invalid HL7 message: Missing OBR or ORC segment',
        );
      }

      // Extract required data properties
      // Patient Identifier: PID-3
      const pid = segments['PID'];
      const patientIdentifier = pid ? pid[3]?.split('^')[0]?.trim() : '';
      if (!patientIdentifier) {
        throw new BadRequestException(
          'Invalid HL7 message: Missing Patient Identifier in PID-3',
        );
      }

      // Location Signature: PV1-3 or fallback to OBR-19
      const pv1 = segments['PV1'];
      const obr = segments['OBR'];
      const orc = segments['ORC'];
      const locationSignature = pv1
        ? pv1[3]?.split('^')[0]?.trim() || pv1[3]?.trim()
        : obr
          ? obr[19]?.split('^')[0]?.trim() || obr[19]?.trim()
          : '';

      // External Order ID: OBR-2 or ORC-2 or MSH-10
      const externalOrderId =
        obr && obr[2]
          ? obr[2].trim()
          : orc && orc[2]
            ? orc[2].trim()
            : segments['MSH'][10]
              ? segments['MSH'][10].trim()
              : '';

      if (!externalOrderId) {
        throw new BadRequestException(
          'Invalid HL7 message: Missing External Order ID in OBR-2 or ORC-2',
        );
      }

      // Idempotency: Check incoming Order IDs against existing records in the database
      const orderIdTag = `HL7 Inbound Order ID: ${externalOrderId}`;
      const duplicateEmergency = await this.prisma.emergencyRequest.findFirst({
        where: { notes: { contains: orderIdTag } },
      });
      const duplicateTheatre = await this.prisma.theatreRequest.findFirst({
        where: { notes: { contains: orderIdTag } },
      });
      if (duplicateEmergency || duplicateTheatre) {
        throw new BadRequestException(
          `Duplicate message detected: Order ID ${externalOrderId} has already been processed.`,
        );
      }

      // Procedure Name: OBR-4
      let procedureName = '';
      if (obr && obr[4]) {
        const obr4Components = obr[4].split('^');
        procedureName =
          obr4Components[1]?.trim() || obr4Components[0]?.trim() || '';
      }
      if (!procedureName) {
        procedureName = 'Diagnostic Exam';
      }

      // Priority Level: ORC-7 or OBR-27
      let rawPriority = '';
      if (orc && orc[7]) {
        rawPriority = orc[7].split('^')[5]?.trim() || orc[7]?.trim();
      }
      if (!rawPriority && obr && obr[27]) {
        rawPriority = obr[27].split('^')[5]?.trim() || obr[27]?.trim();
      }
      rawPriority = rawPriority.toUpperCase();

      let priorityLevel: 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW' = 'NORMAL';
      if (
        rawPriority.includes('STAT') ||
        rawPriority.includes('CRITICAL') ||
        rawPriority.includes('EMERGENCY')
      ) {
        priorityLevel = 'CRITICAL';
      } else if (
        rawPriority.includes('HIGH') ||
        rawPriority.includes('URGENT') ||
        rawPriority.includes('A')
      ) {
        priorityLevel = 'HIGH';
      } else if (
        rawPriority.includes('LOW') ||
        rawPriority.includes('LEVEL 3')
      ) {
        priorityLevel = 'LOW';
      }

      // Requested Execution Time: OBR-6 or ORC-9
      let rawTime = '';
      if (obr && obr[6]) {
        rawTime = obr[6].trim();
      } else if (orc && orc[9]) {
        rawTime = orc[9].trim();
      }

      let requestedExecutionTime = new Date();
      if (rawTime && rawTime.length >= 8) {
        const year = parseInt(rawTime.substring(0, 4), 10);
        const month = parseInt(rawTime.substring(4, 6), 10) - 1;
        const day = parseInt(rawTime.substring(6, 8), 10);
        const hour =
          rawTime.length >= 10 ? parseInt(rawTime.substring(8, 10), 10) : 0;
        const minute =
          rawTime.length >= 12 ? parseInt(rawTime.substring(10, 12), 10) : 0;
        const second =
          rawTime.length >= 14 ? parseInt(rawTime.substring(12, 14), 10) : 0;
        requestedExecutionTime = new Date(
          Date.UTC(year, month, day, hour, minute, second),
        );
      }

      // Map to clinical request models
      const isEmergency =
        priorityLevel === 'CRITICAL' ||
        priorityLevel === 'HIGH' ||
        locationSignature.toUpperCase().includes('ER') ||
        locationSignature.toUpperCase().includes('EMERGENCY');

      // Resolve system user ID for requesting user
      let requestingUserId = '';
      const adminRole = await this.prisma.role.findFirst({
        where: { name: 'Administrator' },
      });
      if (adminRole) {
        const adminUser = await this.prisma.user.findFirst({
          where: { roleId: adminRole.id },
        });
        requestingUserId = adminUser?.id || '';
      }
      if (!requestingUserId) {
        const anyUser = await this.prisma.user.findFirst();
        requestingUserId = anyUser?.id || '';
      }
      if (!requestingUserId) {
        throw new BadRequestException(
          'No system users available to request assignment',
        );
      }

      // Resolve modality from procedure name
      let reqModality = 'X-Ray';
      const upperProc = procedureName.toUpperCase();
      if (upperProc.includes('CT')) reqModality = 'CT';
      else if (upperProc.includes('MRI')) reqModality = 'MRI';
      else if (upperProc.includes('ULTRASOUND') || upperProc.includes('US'))
        reqModality = 'Ultrasound';
      else if (upperProc.includes('MAMMOGRAPHY')) reqModality = 'Mammography';
      else if (upperProc.includes('C-ARM') || upperProc.includes('SURGERY'))
        reqModality = 'C-Arm';
      else if (upperProc.includes('PORTABLE')) reqModality = 'Portable';

      // Ensure modality exists in the database
      let dbModality = await this.prisma.modality.findFirst({
        where: { name: { equals: reqModality, mode: 'insensitive' } },
      });
      if (!dbModality) {
        dbModality = await this.prisma.modality.create({
          data: { name: reqModality },
        });
      }

      let createdId = '';
      let createdType: 'emergency' | 'theatre';

      const accessionNumber =
        (obr && obr[18] ? obr[18].trim() : '') ||
        (externalOrderId.startsWith('ACC-')
          ? externalOrderId
          : `ACC-${externalOrderId}`) ||
        `ACC-${Date.now()}`;

      if (isEmergency) {
        createdType = 'emergency';
        const triage =
          priorityLevel === 'CRITICAL' ? 1 : priorityLevel === 'HIGH' ? 2 : 3;
        const emergencyPriority =
          priorityLevel === 'CRITICAL'
            ? 'Critical'
            : priorityLevel === 'HIGH'
              ? 'High'
              : 'Normal';

        const erReq = await this.prisma.emergencyRequest.create({
          data: {
            patientIdentifier: patientIdentifier || `PAT-${Date.now()}`,
            patientId: patientIdentifier || `PAT-${Date.now()}`,
            accessionNumber,
            requestingUserId,
            urgencyLevel: priorityLevel,
            status: 'Pending',
            requestType: procedureName,
            priority: emergencyPriority,
            requestedModality: reqModality,
            modality: reqModality,
            modalityId: dbModality.id,
            location: locationSignature || 'ER',
            triagePriority: triage,
            notes: `HL7 Inbound Order ID: ${externalOrderId}`,
          },
        });
        createdId = erReq.id;
      } else {
        createdType = 'theatre';
        const theatreReq = await this.prisma.theatreRequest.create({
          data: {
            procedureName,
            theatreRoom: locationSignature || 'Theatre Room',
            scheduledDatetime: requestedExecutionTime,
            requestingUserId,
            status: 'Pending',
            patientId: patientIdentifier || `PAT-${Date.now()}`,
            accessionNumber,
            location: locationSignature || 'Theatre Room',
            modality: reqModality,
            modalityId: dbModality.id,
            cArmRequired: reqModality === 'C-Arm',
            notes: `HL7 Inbound Order ID: ${externalOrderId}`,
          },
        });
        createdId = theatreReq.id;
      }

      // Trigger automated technician allocation scoring & assignRequest
      const assignmentResult = await this.routerService.assignRequest(
        createdId,
        createdType,
      );

      // Broadcast update via WebSocket gateway
      this.gateway.broadcast('assignment_updated', {
        requestId: createdId,
        requestType: createdType,
        status: 'Assigned',
        assignmentResult,
      });

      // Update retry source record if applicable
      if (isRetry && existingErrorRecordId) {
        await this.prisma.integrationErrorQueue.update({
          where: { id: existingErrorRecordId },
          data: {
            status: 'Resolved',
            rawMessage,
          },
        });
      }

      await this.refreshTelemetryCounts();

      return {
        success: true,
        message: `HL7 ORM Order parsed and queued successfully for ${createdType} request.`,
        data: {
          externalOrderId,
          patientIdentifier,
          procedureName,
          priorityLevel,
          locationSignature,
          requestedExecutionTime,
          createdId,
          createdType,
          assignmentResult,
        },
      };
    } catch (err: any) {
      const isConfigDisabled = err.message?.includes('Integration is disabled');
      if (!isConfigDisabled) {
        if (isRetry && existingErrorRecordId) {
          await this.prisma.integrationErrorQueue.update({
            where: { id: existingErrorRecordId },
            data: {
              rawMessage,
              errorReason: err.message || err.toString(),
              status: 'Retried',
            },
          });
        } else {
          await this.prisma.integrationErrorQueue.create({
            data: {
              rawMessage,
              errorReason: err.message || err.toString(),
              status: 'Pending_Review',
              retryAttempts: 0,
            },
          });
        }
        await this.refreshTelemetryCounts();
      }
      throw err;
    }
  }
}
