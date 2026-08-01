import { Controller, Get, Query, Req, Res } from '@nestjs/common';
import * as express from 'express';
import { ExportService, ExportQueryDto } from './export.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';

@ApiTags('KPI Telemetry & Analytics Document Export')
@ApiBearerAuth()
@Controller('analytics/export')
export class ExportController {
  constructor(private readonly exportService: ExportService) {}

  @RequirePermissions('analytics.export')
  @RequirePermissions('analytics.export')
  @Get()
  @ApiOperation({
    summary: 'Generate and stream clinical analytics data exports',
  })
  @ApiResponse({
    status: 200,
    description: 'Streams back Excel, CSV, or PDF files',
  })
  async exportReport(
    @Req() req: any,
    @Query() query: ExportQueryDto,
    @Res() res: express.Response,
  ) {
    const result = await this.exportService.generateExport(req.user, query);

    res.set({
      'Content-Type': result.mimeType,
      'Content-Disposition': `attachment; filename="${result.filename}"`,
      'Content-Length': result.buffer.length.toString(),
    });

    res.end(result.buffer);
  }
}
