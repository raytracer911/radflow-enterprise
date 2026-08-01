import {
  Controller,
  Get,
  Post,
  Body,
  Req,
  UseGuards,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { GoLiveService } from './go-live.service';
import { HypercareMonitoringService } from './hypercare-monitoring.service';
import { ConfigService } from '../config/config.service';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';

@ApiTags('Go-Live & Release Management')
@ApiBearerAuth()
@Controller('go-live')
export class GoLiveController {
  constructor(
    private readonly goLiveService: GoLiveService,
    private readonly hypercareService: HypercareMonitoringService,
    private readonly configService: ConfigService,
  ) {}

  @Get('checklist')
  @ApiOperation({
    summary: 'Get current go-live readiness checklist parameters status',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns go-live readiness checklist',
  })
  async getChecklist() {
    return this.goLiveService.verifyGoLiveReadiness();
  }

  @Post('checklist/update')
  @RequirePermissions('config.edit')
  @ApiOperation({
    summary: 'Update go-live checklist parameters status (Admin Only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Checklist parameters updated successfully',
  })
  async updateChecklist(
    @Req() req: any,
    @Body() body: Record<string, boolean>,
  ) {
    const actorId = req?.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');

    for (const [key, val] of Object.entries(body)) {
      await this.configService.set(key, val ? 'true' : 'false');
    }

    return this.goLiveService.verifyGoLiveReadiness();
  }

  @Post('trigger')
  @RequirePermissions('config.edit')
  @ApiOperation({
    summary:
      'Execute the un-bypassable 5-stage production launch cutover workflow (Admin Only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Go-live sequence completed successfully',
  })
  async triggerGoLive(@Req() req: any) {
    const actorId = req?.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');

    return this.goLiveService.executeGoLiveWorkflow(actorId);
  }

  @Get('pilot-status')
  @ApiOperation({
    summary: 'Get current pilot deployment status and duration tracker',
  })
  @ApiResponse({ status: 200, description: 'Returns pilot status' })
  async getPilotStatus() {
    return this.goLiveService.getPilotDurationStatus();
  }

  @Get('hypercare-status')
  @ApiOperation({ summary: 'Fetch post-launch Hypercare telemetry indicators' })
  @ApiResponse({
    status: 200,
    description: 'Returns Hypercare dashboard metrics',
  })
  async getHypercareStatus() {
    return this.hypercareService.runHypercareScan();
  }
}
