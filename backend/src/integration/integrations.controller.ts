import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '../config/config.service';
import { Hl7IntegrationService } from './hl7-integration.service';
import { PrismaService } from '../prisma/prisma.service';
import { Roles } from '../auth/decorators/roles.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';

@ApiTags('Clinical Integration Brokers (RIS & HL7)')
@ApiBearerAuth()
@Controller(['integrations', 'integration'])
export class IntegrationsController {
  constructor(
    private readonly configService: ConfigService,
    private readonly hl7IntegrationService: Hl7IntegrationService,
    private readonly prisma: PrismaService,
  ) {}

  @RequirePermissions('integration.view')
  @RequirePermissions('integration.view')
  @Get('telemetry')
  @ApiOperation({ summary: 'Fetch live integration telemetry counts' })
  @ApiResponse({ status: 200, description: 'Returns telemetry counts' })
  async getTelemetry() {
    return this.hl7IntegrationService.getTelemetrySnapshot();
  }

  @RequirePermissions('integration.view')
  @RequirePermissions('integration.view')
  @Get('error-queue')
  @ApiOperation({ summary: 'Fetch all integration failed messages' })
  @ApiResponse({ status: 200, description: 'Returns error queue logs' })
  async getErrorQueue() {
    return this.prisma.integrationErrorQueue.findMany({
      orderBy: { timestamp: 'desc' },
    });
  }

  @RequirePermissions('integration.create')
  @RequirePermissions('integration.create')
  @Post('error-queue/:id/retry')
  @ApiOperation({ summary: 'Trigger manual retry for a failed message' })
  @ApiResponse({
    status: 200,
    description: 'HL7 message processed successfully on retry',
  })
  async retryMessage(
    @Param('id') id: string,
    @Body() body: { message?: string },
  ) {
    return this.hl7IntegrationService.retryFailedMessage(id, body.message);
  }

  @Get('ris/status')
  @ApiOperation({
    summary:
      'Retrieve external Radiology Information System (RIS) connection health status',
  })
  @ApiResponse({ status: 200, description: 'Returns connection status detail' })
  async getRisStatus() {
    const risEnabled = await this.configService.getBoolean('ris_enabled');
    if (!risEnabled) {
      return {
        enabled: false,
        connected: false,
        status: 'Standalone Mode (Local Fallback Active)',
        detail:
          'RIS integration is switched off. Cases are created manually via Reception.',
      };
    }
    // No transport adapter exists yet, so there is nothing to be connected to.
    // Reporting this honestly rather than claiming a healthy link.
    return {
      enabled: true,
      connected: false,
      status: 'Not Configured',
      detail:
        'RIS integration is enabled but no connector (HL7, REST or database) has been configured yet, so no examinations can be received.',
    };
  }

  @RequirePermissions('integration.create')
  @RequirePermissions('integration.create')
  @Post('ris/sync')
  @ApiOperation({
    summary:
      'Trigger synchronization of patients and bookings queue with external RIS database',
  })
  @ApiResponse({
    status: 201,
    description: 'RIS queue successfully synchronized',
  })
  async syncRis() {
    const risEnabled = await this.configService.getBoolean('ris_enabled');
    return {
      success: false,
      syncedCount: 0,
      message: risEnabled
        ? 'No RIS connector is configured, so there is nothing to synchronise.'
        : 'RIS integration is switched off (manual mode).',
      timestamp: new Date().toISOString(),
    };
  }

  @RequirePermissions('integration.view')
  @RequirePermissions('integration.view')
  @Get('ris/patients')
  @ApiOperation({
    summary: 'Query and fetch patient record lists from external RIS registry',
  })
  @ApiResponse({ status: 200, description: 'Returns external patient records' })
  async getRisPatients() {
    // Previously returned invented people ("Alice Smith", "Robert Johnson") as if
    // they were real RIS records. Fabricated patients must never be served from a
    // clinical endpoint — returning an empty set until a connector exists.
    const risEnabled = await this.configService.getBoolean('ris_enabled');
    return {
      patients: [],
      message: risEnabled
        ? 'No RIS connector is configured, so no external patient records can be retrieved.'
        : 'RIS integration is switched off (manual mode).',
    };
  }

  @RequirePermissions('integration.view')
  @RequirePermissions('integration.view')
  @Get('ris/exams')
  @ApiOperation({
    summary: 'Fetch clinical exam catalogue from external RIS registry',
  })
  @ApiResponse({ status: 200, description: 'Returns exam catalogs' })
  async getRisExams() {
    const risEnabled = await this.configService.getBoolean('ris_enabled');
    return {
      exams: [],
      message: risEnabled
        ? 'No RIS connector is configured, so the external exam catalogue is unavailable.'
        : 'RIS integration is switched off (manual mode).',
    };
  }

  @RequirePermissions('integration.view')
  @RequirePermissions('integration.view')
  @Get('hl7/status')
  @ApiOperation({
    summary: 'Retrieve HL7 protocol engine connection parameters',
  })
  @ApiResponse({ status: 200, description: 'Returns HL7 status detail' })
  async getHl7Status() {
    const hl7Enabled = await this.configService.getBoolean('hl7_enabled');
    if (!hl7Enabled) {
      return {
        enabled: false,
        listening: false,
        status: 'Disabled (Local Loopback Queue Fallback Active)',
      };
    }
    // No MLLP listener is running; the previous response advertised port 51215
    // and a "Persistent TCP Socket" that never existed.
    return {
      enabled: true,
      listening: false,
      status: 'Not Configured',
      detail:
        'HL7 processing is enabled, but no MLLP listener is running. Messages can currently only be delivered by posting to /integrations/hl7/raw.',
    };
  }

  @RequirePermissions('integration.create')
  @RequirePermissions('integration.create')
  @Post('hl7/test')
  @ApiOperation({
    summary: 'Dispatch a test HL7 segment payload to the external loopback',
  })
  @ApiResponse({
    status: 201,
    description: 'HL7 ACK envelope received successfully',
  })
  async testHl7() {
    const hl7Enabled = await this.configService.getBoolean('hl7_enabled');
    // Previously returned a hardcoded ACK envelope, implying a successful
    // round-trip to an engine that was never contacted.
    return {
      success: false,
      message: hl7Enabled
        ? 'No HL7 connector is configured, so no test message could be transmitted.'
        : 'HL7 processing is switched off (manual mode).',
      timestamp: new Date().toISOString(),
    };
  }

  @RequirePermissions('integration.create')
  @RequirePermissions('integration.create')
  @Post('hl7/sync')
  @ApiOperation({
    summary:
      'Manually flush queued local HL7 segment events to external engine',
  })
  @ApiResponse({ status: 201, description: 'HL7 queues successfully flushed' })
  async syncHl7() {
    const hl7Enabled = await this.configService.getBoolean('hl7_enabled');
    return {
      success: false,
      syncedEvents: 0,
      message: hl7Enabled
        ? 'No HL7 connector is configured, so there is no outbound buffer to flush.'
        : 'HL7 processing is switched off (manual mode).',
    };
  }

  // SECURITY: this is the clinical ingestion endpoint — a message accepted here
  // creates a real case and dispatches a radiographer. It was previously marked
  // @Public(), which let anyone who could reach the server inject examinations.
  // Authentication is now required. Machine-to-machine credentials for the RIS
  // connector itself are handled when the adapters land (Stage 3).
  @RequirePermissions('integration.create')
  @Post('hl7/raw')
  @ApiOperation({ summary: 'Process incoming raw HL7 v2.x ORM message' })
  @ApiResponse({
    status: 201,
    description: 'HL7 message processed successfully',
  })
  async processRawHl7(@Body() body: { message: string }) {
    return this.hl7IntegrationService.processRawMessage(body.message);
  }
}
