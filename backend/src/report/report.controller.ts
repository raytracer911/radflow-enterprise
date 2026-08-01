import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Res,
  Query,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
  NotFoundException,
} from '@nestjs/common';
import { ReportService } from './report.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiProperty,
} from '@nestjs/swagger';
import { PaginationSearchSortDto } from '../common/dto/pagination-search-sort.dto';
import { IsOptional, IsString } from 'class-validator';
import * as path from 'path';
import * as fs from 'fs';

export class CompileReportDto {
  @ApiProperty({
    example: 'KPI Report Q2',
    description: 'Name of the report (optional)',
    required: false,
  })
  @IsOptional()
  @IsString()
  name?: string;
}

export class TriggerScheduledReportDto {
  @ApiProperty({
    example: 'Daily',
    description: 'Scheduled report interval type (Daily/Weekly/Monthly)',
  })
  @IsString()
  type: 'Daily' | 'Weekly' | 'Monthly';

  @ApiProperty({
    example: 'pdf',
    description: 'Export file format (pdf/xlsx/csv)',
  })
  @IsString()
  format: 'pdf' | 'xlsx' | 'csv';
}

@ApiTags('KPI Reports Compilation')
@ApiBearerAuth()
@Controller('reports')
export class ReportController {
  constructor(private readonly reportService: ReportService) {}

  @Get()
  @ApiOperation({
    summary: 'List compiled historical clinical reports (Paginated)',
  })
  @ApiResponse({ status: 200, description: 'Returns paginated reports' })
  async findAll(@Query() query: PaginationSearchSortDto) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    return this.reportService.findAllPaginated(
      page,
      limit,
      query.search,
      query.sort,
    );
  }

  @RequirePermissions('report.generate')
  @RequirePermissions('report.generate')
  @Post('generate')
  @ApiOperation({
    summary: 'Compile an on-demand clinical summary snapshot KPI report',
  })
  @ApiResponse({ status: 201, description: 'KPI report compiled successfully' })
  async generate(@Body() body: CompileReportDto) {
    return this.reportService.compileReport(body.name);
  }

  @Post('trigger-scheduled')
  @ApiOperation({
    summary:
      'Manually trigger scheduled report compilation (Daily/Weekly/Monthly)',
  })
  @ApiResponse({
    status: 201,
    description: 'Scheduled report triggered successfully',
  })
  async triggerScheduled(@Body() body: TriggerScheduledReportDto) {
    return this.reportService.generateScheduledReport(body.type, body.format);
  }

  @RequirePermissions('report.view')
  @RequirePermissions('report.view')
  @Get(':id')
  @ApiOperation({ summary: 'Fetch specific report details' })
  @ApiResponse({
    status: 200,
    description: 'Returns specific report detail metadata',
  })
  @ApiResponse({ status: 404, description: 'Report not found' })
  async findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.reportService.findOne(id);
  }

  @RequirePermissions('report.cancel')
  @RequirePermissions('report.cancel')
  @Delete(':id')
  @ApiOperation({ summary: 'Delete report record from registry' })
  @ApiResponse({
    status: 200,
    description: 'Report record deleted successfully',
  })
  @ApiResponse({ status: 404, description: 'Report not found' })
  async remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.reportService.remove(id);
  }

  @RequirePermissions('report.view')
  @RequirePermissions('report.view')
  @Get(':id/download')
  @ApiOperation({
    summary:
      'Stream compiled report payload to local machine as JSON asset file',
  })
  @ApiResponse({
    status: 200,
    description: 'Streams JSON file download successfully',
  })
  @ApiResponse({ status: 404, description: 'Report not found' })
  async download(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: any,
  ) {
    const report = await this.reportService.findOne(id);
    const sanitizedName = (report.reportName || report.name || 'kpi_report')
      .replace(/[^a-z0-9]/gi, '_')
      .toLowerCase();
    const fileName = `report_${sanitizedName}_${report.id}.json`;

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.send(report.dataPayload);
  }

  @Get(':id/download-file')
  @ApiOperation({
    summary:
      'Download compiled scheduled summary report binary file (PDF/Excel/CSV)',
  })
  @ApiResponse({
    status: 200,
    description: 'Streams binary file download successfully',
  })
  @ApiResponse({ status: 404, description: 'Report or file not found' })
  async downloadFile(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: any,
  ) {
    const report = await this.reportService.findOne(id);
    if (!report.filePath) {
      throw new NotFoundException(
        'Binary file path not registered for this report',
      );
    }
    const fullPath = path.resolve(process.cwd(), report.filePath);
    if (!fs.existsSync(fullPath)) {
      throw new NotFoundException(
        'Physical report file not found on server storage',
      );
    }
    const extension = path.extname(fullPath).toLowerCase();
    let contentType = 'application/octet-stream';
    if (extension === '.pdf') {
      contentType = 'application/pdf';
    } else if (extension === '.xlsx') {
      contentType =
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    } else if (extension === '.csv') {
      contentType = 'text/csv';
    }
    res.setHeader('Content-Type', contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${report.reportName || 'report'}"`,
    );
    return res.sendFile(fullPath);
  }

  // Legacy compatibility
  @RequirePermissions('report.create')
  @Post('compile')
  @ApiOperation({ summary: 'Compile an on-demand clinical report (Legacy)' })
  async compile(@Body() body: CompileReportDto) {
    return this.reportService.compileReport(body.name);
  }
}
