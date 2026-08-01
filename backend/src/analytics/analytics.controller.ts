import { Controller, Get, Query, Req } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { KpiEngineService, KpiQueryDto } from './kpi-engine.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';

@ApiTags('KPI Telemetry & Analytics Dashboard')
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly kpiEngineService: KpiEngineService,
  ) {}

  @RequirePermissions('analytics.view')
  @RequirePermissions('analytics.view')
  @Get('kpis')
  @ApiOperation({
    summary:
      'Retrieve structured multi-sector KPI dashboard metrics with comparison timelines',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns comparative mathematical KPI metrics',
  })
  async getKpis(@Req() req: any, @Query() query: KpiQueryDto) {
    return this.kpiEngineService.calculateKpis(req.user, query);
  }

  @RequirePermissions('analytics.view')
  @RequirePermissions('analytics.view')
  @Get('dashboard')
  @ApiOperation({
    summary:
      'Retrieve structured KPI analytics counters and live system overview dashboard metrics',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns system telemetry counters',
  })
  async getDashboardKpis() {
    return this.analyticsService.getDashboardKpis();
  }

  @RequirePermissions('analytics.view')
  @RequirePermissions('analytics.view')
  @Get('workforce')
  @ApiOperation({
    summary:
      'Fetch technologist shift utilization rates and workload fairness distributions',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns workforce utilization rates list',
  })
  async getStaffUtilization() {
    return this.analyticsService.getStaffUtilization();
  }

  @RequirePermissions('analytics.view')
  @RequirePermissions('analytics.view')
  @Get('emergency')
  @ApiOperation({
    summary: 'Query mean ED trauma response times and clinical turnaround KPIs',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns emergency response durations summary',
  })
  async getTurnaroundPerformance() {
    return this.analyticsService.getTurnaroundPerformance();
  }

  @RequirePermissions('analytics.view')
  @RequirePermissions('analytics.view')
  @Get('theatre')
  @ApiOperation({
    summary:
      'Fetch Operating Theatre room case schedules status counts summary',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns theatre schedules summary metrics',
  })
  async getTheatreSchedulesSummary() {
    return this.analyticsService.getTheatreSchedulesSummary();
  }

  @RequirePermissions('analytics.view')
  @RequirePermissions('analytics.view')
  @Get('carm')
  @ApiOperation({
    summary:
      'Retrieve C-Arm machine metrics, deployment counts, and qualification locks statistics',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns C-Arm device telemetry metrics',
  })
  async getCArmMetrics() {
    return this.analyticsService.getCArmMetrics();
  }

  @RequirePermissions('analytics.view')
  @RequirePermissions('analytics.view')
  @Get('performance')
  @ApiOperation({
    summary: 'Query real-time clinical workspace performance parameters',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns real-time clinical workspace performance parameters',
  })
  async getWorkspacePerformance() {
    return this.analyticsService.getWorkspacePerformance();
  }

  @RequirePermissions('analytics.view')
  @Get('utilization')
  @ApiOperation({
    summary: 'Fetch technologist shift utilization rates (Legacy)',
  })
  async getLegacyUtilization() {
    return this.analyticsService.getStaffUtilization();
  }

  @RequirePermissions('analytics.view')
  @Get('turnaround')
  @ApiOperation({ summary: 'Query mean ED trauma response times (Legacy)' })
  async getLegacyTurnaround() {
    return this.analyticsService.getTurnaroundPerformance();
  }

  @RequirePermissions('analytics.view')
  @Get('modalities')
  @ApiOperation({ summary: 'Retrieve modality volume distributions (Legacy)' })
  async getLegacyModalities() {
    return this.analyticsService.getModalityVolumeDistribution();
  }

  @RequirePermissions('analytics.view')
  @RequirePermissions('analytics.view')
  @Get('system-report')
  @ApiOperation({
    summary: 'Query comprehensive system health status diagnostics metrics',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns system diagnostic telemetry metrics',
  })
  async getSystemReport() {
    return this.analyticsService.getSystemReport();
  }

  @RequirePermissions('analytics.view')
  @RequirePermissions('analytics.view')
  @RequirePermissions('analytics.view')
  @Get('bi/workforce')
  @ApiOperation({ summary: 'Flat database BI view for workforce ingestion' })
  async getBiWorkforce() {
    return this.analyticsService.getBiWorkforce();
  }

  @RequirePermissions('analytics.view')
  @RequirePermissions('analytics.view')
  @RequirePermissions('analytics.view')
  @Get('bi/assignments')
  @ApiOperation({ summary: 'Flat database BI view for assignments ingestion' })
  async getBiAssignments() {
    return this.analyticsService.getBiAssignments();
  }

  @RequirePermissions('analytics.view')
  @RequirePermissions('analytics.view')
  @RequirePermissions('analytics.view')
  @Get('bi/emergency')
  @ApiOperation({ summary: 'Flat database BI view for emergency ingestion' })
  async getBiEmergency() {
    return this.analyticsService.getBiEmergency();
  }

  @RequirePermissions('analytics.view')
  @RequirePermissions('analytics.view')
  @RequirePermissions('analytics.view')
  @Get('bi/theatre')
  @ApiOperation({ summary: 'Flat database BI view for theatre ingestion' })
  async getBiTheatre() {
    return this.analyticsService.getBiTheatre();
  }
}
