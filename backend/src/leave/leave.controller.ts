import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Body,
  Param,
  Query,
  Req,
  HttpStatus,
  HttpCode,
  UnauthorizedException,
  BadRequestException,
  ParseUUIDPipe,
} from '@nestjs/common';
import { LeaveService } from './leave.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiProperty,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsOptional, IsString, IsInt, Min } from 'class-validator';

export class CreateLeaveRequestDto {
  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description:
      'The staff clinician UUID (optional, defaults to current user staff profile)',
    required: false,
  })
  @IsOptional()
  @IsString()
  staffId?: string;

  @ApiProperty({
    example: '2026-06-12',
    description: 'Start date of leave (YYYY-MM-DD)',
    required: false,
  })
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiProperty({
    example: '2026-06-12',
    description: 'Start date of leave (fallback, YYYY-MM-DD)',
    required: false,
  })
  @IsOptional()
  @IsString()
  start_date?: string;

  @ApiProperty({
    example: '2026-06-15',
    description: 'End date of leave (YYYY-MM-DD)',
    required: false,
  })
  @IsOptional()
  @IsString()
  endDate?: string;

  @ApiProperty({
    example: '2026-06-15',
    description: 'End date of leave (fallback, YYYY-MM-DD)',
    required: false,
  })
  @IsOptional()
  @IsString()
  end_date?: string;

  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'Leave type UUID',
    required: false,
  })
  @IsOptional()
  @IsString()
  leaveTypeId?: string;

  @ApiProperty({
    example: 'Annual Leave',
    description: 'Leave type name category (e.g. Annual Leave, Sick Leave, Emergency Leave, Study Leave)',
    required: false,
  })
  @IsOptional()
  @IsString()
  leaveType?: string;

  @ApiProperty({
    example: 'Summer vacation holiday',
    description: 'Reason for leave',
    required: false,
  })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class LeaveQueryDto {
  @ApiProperty({
    example: 1,
    description: 'Page number',
    required: false,
    default: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiProperty({
    example: 20,
    description: 'Items per page',
    required: false,
    default: 20,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 20;

  @ApiProperty({
    description: 'Filter by staff profile UUID',
    required: false,
  })
  @IsOptional()
  @IsString()
  staffId?: string;

  @ApiProperty({
    description: 'Filter by leave status (Submitted, Pending Review, Approved, Rejected, ALL)',
    required: false,
  })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiProperty({
    description: 'Search staff name or reason',
    required: false,
  })
  @IsOptional()
  @IsString()
  search?: string;
}

export class LeaveCalendarQueryDto {
  @ApiProperty({
    example: '2026-06-01',
    description: 'Filter range start date',
    required: false,
  })
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiProperty({
    example: '2026-06-30',
    description: 'Filter range end date',
    required: false,
  })
  @IsOptional()
  @IsString()
  endDate?: string;
}

export class TransitionLeaveDto {
  @ApiProperty({
    example: 'Shift coverage conflict with active emergency rota',
    description: 'Rejection reason or supervisor review notes',
    required: false,
  })
  @IsOptional()
  @IsString()
  rejectionReason?: string;

  @ApiProperty({
    example: 'Shift coverage conflict',
    description: 'Alternative field for rejection reason',
    required: false,
  })
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiProperty({
    example: 'Supervisor note',
    description: 'Supervisor comment',
    required: false,
  })
  @IsOptional()
  @IsString()
  notes?: string;
}

@ApiTags('Leave & Calendar Operations')
@ApiBearerAuth()
@Controller('leave')
export class LeaveController {
  constructor(private readonly leaveService: LeaveService) {}

  @Get()
  @ApiOperation({ summary: 'List leave tracking history logs (Paginated)' })
  @ApiResponse({ status: 200, description: 'Returns paginated leave requests' })
  async findAll(@Query() query: LeaveQueryDto) {
    return this.leaveService.findAll(query.page, query.limit, query);
  }

  @Get('calendar')
  @ApiOperation({
    summary: 'High-performance visual calendar approved logs (Un-paginated)',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns approved leave calendar logs',
  })
  async getCalendar(@Query() query: LeaveCalendarQueryDto) {
    return this.leaveService.getCalendar(query);
  }

  @RequirePermissions('leave.submit')
  @Post()
  @ApiOperation({ summary: 'Submit a new time-off or holiday request' })
  @ApiResponse({
    status: 201,
    description: 'Leave request successfully submitted',
  })
  @ApiResponse({ status: 400, description: 'Invalid date or parameters' })
  async create(@Req() req: any, @Body() createDto: CreateLeaveRequestDto) {
    const actorId = req.user?.sub;
    if (!actorId) {
      throw new UnauthorizedException('Authentication session required');
    }

    const startDate = createDto.startDate || createDto.start_date;
    const endDate = createDto.endDate || createDto.end_date;

    if (!startDate || !endDate) {
      throw new BadRequestException(
        'Both start date and end date are required (startDate/start_date, endDate/end_date)',
      );
    }

    return this.leaveService.create(actorId, {
      staffId: createDto.staffId || '',
      userId: actorId, // Will resolve staff ID automatically in service if staffId is missing
      startDate,
      endDate,
      reason: createDto.reason,
      leaveTypeId: createDto.leaveTypeId,
      leaveType: createDto.leaveType,
    });
  }

  @RequirePermissions('leave.approve')
  @Patch(':id/review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Move a leave request to Pending Review (Supervisor Only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Leave request successfully moved to Pending Review',
  })
  @ApiResponse({ status: 404, description: 'Leave request not found' })
  async review(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
    @Body() body?: TransitionLeaveDto,
  ) {
    const supervisorId = req.user?.sub;
    if (!supervisorId) {
      throw new UnauthorizedException('Authentication session required');
    }
    const note = body?.notes || body?.rejectionReason || body?.reason;
    return this.leaveService.updateStatus(id, 'Pending Review', supervisorId, note);
  }

  @RequirePermissions('leave.approve')
  @Patch(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Approve a pending leave request (Supervisor Only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Leave request successfully approved',
  })
  @ApiResponse({ status: 404, description: 'Leave request not found' })
  async approve(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
    @Body() body?: TransitionLeaveDto,
  ) {
    const supervisorId = req.user?.sub;
    if (!supervisorId) {
      throw new UnauthorizedException('Authentication session required');
    }
    const note = body?.notes || body?.rejectionReason || body?.reason;
    return this.leaveService.updateStatus(id, 'Approved', supervisorId, note);
  }

  @RequirePermissions('leave.reject')
  @Patch(':id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject a pending leave request (Supervisor Only)' })
  @ApiResponse({
    status: 200,
    description: 'Leave request successfully rejected',
  })
  @ApiResponse({ status: 404, description: 'Leave request not found' })
  async reject(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
    @Body() body?: TransitionLeaveDto,
  ) {
    const supervisorId = req.user?.sub;
    if (!supervisorId) {
      throw new UnauthorizedException('Authentication session required');
    }
    const note = body?.rejectionReason || body?.reason || body?.notes;
    return this.leaveService.updateStatus(id, 'Rejected', supervisorId, note);
  }

  @RequirePermissions('approve:leave')
  @Patch(':id/status')
  @Put(':id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update leave request status (Supervisor Only)' })
  async updateStatusLegacy(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
    @Body() body: { status: 'Pending Review' | 'Approved' | 'Rejected' | 'Pending'; reason?: string; rejectionReason?: string; notes?: string },
  ) {
    const supervisorId = req.user?.sub;
    if (!supervisorId) {
      throw new UnauthorizedException('Authentication session required');
    }
    let targetStatus: 'Pending Review' | 'Approved' | 'Rejected' = 'Pending Review';
    if (body.status === 'Approved') targetStatus = 'Approved';
    else if (body.status === 'Rejected') targetStatus = 'Rejected';
    else targetStatus = 'Pending Review';

    const note = body.rejectionReason || body.reason || body.notes;
    return this.leaveService.updateStatus(id, targetStatus, supervisorId, note);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a pending or submitted leave request' })
  @ApiResponse({ status: 200, description: 'Leave request cancelled successfully' })
  async cancel(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
  ) {
    const userId = req.user?.sub;
    if (!userId) {
      throw new UnauthorizedException('Authentication session required');
    }
    return this.leaveService.cancel(id, userId);
  }
}


