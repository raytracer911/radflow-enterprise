import { Controller, Get, Query, Param, ParseUUIDPipe } from '@nestjs/common';
import { AuditService } from './audit.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { PaginationSearchSortDto } from '../common/dto/pagination-search-sort.dto';

@ApiTags('Compliance Auditing Registry')
@ApiBearerAuth()
@Controller('audit')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @RequirePermissions('audit.view')
  @Get()
  @ApiOperation({
    summary:
      'Retrieve and paginate raw historical tracking configuration logs (Admin/Supervisor Only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns a paginated list of audit events',
  })
  async findAll(@Query() query: PaginationSearchSortDto) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    return this.auditService.findAll(page, limit, query.search, query.sort);
  }

  @RequirePermissions('audit.view')
  @Get(':id')
  @ApiOperation({
    summary:
      'Inspect raw details of an individual historical configuration audit record (Admin/Supervisor Only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns specific audit log detail',
  })
  @ApiResponse({ status: 404, description: 'Audit log entry not found' })
  async findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.auditService.findOne(id);
  }
}
