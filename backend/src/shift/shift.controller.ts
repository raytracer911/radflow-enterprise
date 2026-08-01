import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Patch,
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
import { ShiftService } from './shift.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiProperty,
} from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsOptional,
  IsNumber,
  IsBoolean,
} from 'class-validator';

export class CreateShiftTemplateDto {
  @ApiProperty({
    example: 'Morning Shift Template',
    description: 'Shift template name representation',
  })
  @IsNotEmpty()
  @IsString()
  shiftName: string;

  @ApiProperty({ example: '07:00', description: 'Shift start time (HH:MM)' })
  @IsNotEmpty()
  @IsString()
  startTime: string;

  @ApiProperty({ example: '15:00', description: 'Shift end time (HH:MM)' })
  @IsNotEmpty()
  @IsString()
  endTime: string;

  @ApiProperty({ example: 8, description: 'Duration in hours' })
  @IsNotEmpty()
  @IsNumber()
  durationHours: number;

  @ApiProperty({
    example: false,
    description: 'Seasonal configuration toggle',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  isSeasonal?: boolean;

  @ApiProperty({
    example: false,
    description: 'Ramadan 6-hour compression toggle',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  isRamadan?: boolean;

  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'Department UUID boundary',
    required: false,
  })
  @IsOptional()
  @IsString()
  departmentId?: string;
}

export class UpdateShiftTemplateDto {
  @ApiProperty({
    example: 'Morning Shift Template',
    description: 'Shift template name representation',
    required: false,
  })
  @IsOptional()
  @IsString()
  shiftName?: string;

  @ApiProperty({
    example: '07:00',
    description: 'Shift start time (HH:MM)',
    required: false,
  })
  @IsOptional()
  @IsString()
  startTime?: string;

  @ApiProperty({
    example: '15:00',
    description: 'Shift end time (HH:MM)',
    required: false,
  })
  @IsOptional()
  @IsString()
  endTime?: string;

  @ApiProperty({
    example: 8,
    description: 'Duration in hours',
    required: false,
  })
  @IsOptional()
  @IsNumber()
  durationHours?: number;

  @ApiProperty({
    example: true,
    description: 'Template active state',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiProperty({
    example: false,
    description: 'Seasonal configuration toggle',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  isSeasonal?: boolean;

  @ApiProperty({
    example: false,
    description: 'Ramadan 6-hour compression toggle',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  isRamadan?: boolean;

  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'Department UUID boundary',
    required: false,
  })
  @IsOptional()
  @IsString()
  departmentId?: string;
}

export class AssignShiftDto {
  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'Clinician staff profile UUID',
  })
  @IsNotEmpty()
  @IsString()
  staffId: string;

  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'Shift template UUID',
  })
  @IsNotEmpty()
  @IsString()
  shiftTemplateId: string;

  @ApiProperty({
    example: '2026-06-11',
    description: 'Target date (YYYY-MM-DD)',
  })
  @IsOptional()
  @IsString()
  shiftDate?: string;

  @ApiProperty({
    example: '2026-06-11',
    description: 'Target date (fallback, YYYY-MM-DD)',
    required: false,
  })
  @IsOptional()
  @IsString()
  shift_date?: string;

  @ApiProperty({
    example: false,
    description: 'Seasonal configuration override',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  isSeasonal?: boolean;

  @ApiProperty({
    example: false,
    description: 'Ramadan 6-hour compression override',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  isRamadan?: boolean;

  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'Department override',
    required: false,
  })
  @IsOptional()
  @IsString()
  departmentId?: string;

  @ApiProperty({
    example: 'Draft',
    description: 'Initial status',
    required: false,
  })
  @IsOptional()
  @IsString()
  status?: string;
}

export class PublishScheduleDto {
  @ApiProperty({
    example: '2026-06-11',
    description: 'Publication range start date',
  })
  @IsNotEmpty()
  @IsString()
  startDate: string;

  @ApiProperty({
    example: '2026-06-17',
    description: 'Publication range end date',
  })
  @IsNotEmpty()
  @IsString()
  endDate: string;

  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'Department filter UUID',
    required: false,
  })
  @IsOptional()
  @IsString()
  departmentId?: string;
}

export class EditShiftTimesDto {
  @ApiProperty({
    example: '07:00',
    description: 'Overriding start time (HH:MM)',
  })
  @IsNotEmpty()
  @IsString()
  startTime: string;

  @ApiProperty({ example: '15:00', description: 'Overriding end time (HH:MM)' })
  @IsNotEmpty()
  @IsString()
  endTime: string;

  @ApiProperty({
    example: 8,
    description: 'Duration in hours',
    required: false,
  })
  @IsOptional()
  @IsNumber()
  durationHours?: number;
}

export class MoveStaffShiftDto {
  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'Target department UUID',
  })
  @IsNotEmpty()
  @IsString()
  departmentId: string;
}

export class ExtendShiftDto {
  @ApiProperty({
    example: 60,
    description: 'Shift extension duration in minutes',
  })
  @IsNotEmpty()
  @IsNumber()
  extendMinutes: number;
}

export class ReplaceStaffDto {
  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'Replacement staff clinician UUID',
  })
  @IsNotEmpty()
  @IsString()
  replacementStaffId: string;
}

export class ShiftQueryDto {
  @ApiProperty({
    example: '2026-06-11',
    description: 'Filter active shifts on a specific date',
    required: false,
  })
  @IsOptional()
  @IsString()
  date?: string;

  @ApiProperty({
    example: '2026-06-01',
    description: 'Start date filter range',
    required: false,
  })
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiProperty({
    example: '2026-06-30',
    description: 'End date filter range',
    required: false,
  })
  @IsOptional()
  @IsString()
  endDate?: string;

  @ApiProperty({
    example: 'Draft',
    description: 'Filter shifts by status',
    required: false,
  })
  @IsOptional()
  @IsString()
  status?: string;
}

@ApiTags('Shift Scheduling')
@ApiBearerAuth()
@Controller('shifts')
export class ShiftController {
  constructor(private readonly shiftService: ShiftService) {}

  @Get()
  @ApiOperation({
    summary: 'Fetch active tracking shifts list (supports date filtering)',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns a list of scheduled clinician shifts',
  })
  async findAllActiveShifts(@Query() query: ShiftQueryDto) {
    return this.shiftService.findAllStaffShifts(query);
  }

  @RequirePermissions('shift.view')
  @RequirePermissions('shift.view')
  @Get('templates')
  @ApiOperation({ summary: 'Fetch all shift configuration templates' })
  @ApiResponse({
    status: 200,
    description: 'Returns a list of shift templates',
  })
  async findAllTemplates() {
    return this.shiftService.findAllTemplates();
  }

  @Post('templates')
  @ApiOperation({
    summary: 'Create a persistent shift timeline template (Restricted)',
  })
  @ApiResponse({
    status: 201,
    description: 'Shift template successfully created',
  })
  async createTemplate(
    @Req() req: any,
    @Body() createDto: CreateShiftTemplateDto,
  ) {
    const actorId = req.user?.sub || null;
    return this.shiftService.createTemplate(actorId, createDto);
  }

  @Put('templates/:id')
  @ApiOperation({
    summary: 'Modify an existing shift configuration template row (Restricted)',
  })
  @ApiResponse({
    status: 200,
    description: 'Shift template successfully modified',
  })
  @ApiResponse({ status: 404, description: 'Shift template not found' })
  async updateTemplate(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() updateDto: UpdateShiftTemplateDto,
    @Req() req: any,
  ) {
    const actorId = req.user?.sub || null;
    return this.shiftService.updateTemplate(actorId, id, updateDto);
  }

  @Post('assign')
  @ApiOperation({
    summary:
      'Commit a daily schedule pairing a clinician to a shift template (Restricted)',
  })
  @ApiResponse({
    status: 201,
    description: 'Daily schedule committed successfully',
  })
  @ApiResponse({ status: 400, description: 'Invalid date or parameters' })
  @ApiResponse({
    status: 409,
    description:
      'Conflict: Staff member already has an assigned shift on this date',
  })
  async assignShift(@Req() req: any, @Body() assignDto: AssignShiftDto) {
    const actorId = req.user?.sub;
    if (!actorId) {
      throw new UnauthorizedException('Authentication session required');
    }
    const targetDate = assignDto.shiftDate || assignDto.shift_date;
    if (!targetDate) {
      throw new BadRequestException(
        'Target shift date is required (shiftDate or shift_date)',
      );
    }
    return this.shiftService.assignShift(actorId, {
      staffId: assignDto.staffId,
      shiftTemplateId: assignDto.shiftTemplateId,
      shiftDate: targetDate,
      isSeasonal: assignDto.isSeasonal,
      isRamadan: assignDto.isRamadan,
      departmentId: assignDto.departmentId,
      status: assignDto.status,
    });
  }

  @RequirePermissions('shift.view')
  @RequirePermissions('shift.view')
  @Get('staff/:staffId')
  @ApiOperation({
    summary:
      'Retrieve chronological personal rotation schedules for a single clinician',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns staff rotation schedule records',
  })
  @ApiResponse({ status: 404, description: 'Staff member not found' })
  async findRotationSchedules(
    @Param('staffId', new ParseUUIDPipe()) staffId: string,
  ) {
    return this.shiftService.findRotationSchedules(staffId);
  }

  @Post('publish')
  @ApiOperation({
    summary: 'Publish drafted schedules for a specific date range (Restricted)',
  })
  @ApiResponse({ status: 200, description: 'Schedules published successfully' })
  async publishSchedule(@Req() req: any, @Body() body: PublishScheduleDto) {
    const actorId = req.user?.sub;
    if (!actorId) {
      throw new UnauthorizedException('Authentication session required');
    }
    return this.shiftService.publishSchedule(actorId, body);
  }

  @Put(':id/times')
  @ApiOperation({
    summary: 'Edit the start/end times of an active roster block (Restricted)',
  })
  @ApiResponse({ status: 200, description: 'Shift times updated successfully' })
  async editShiftTimes(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: EditShiftTimesDto,
    @Req() req: any,
  ) {
    const actorId = req.user?.sub || null;
    return this.shiftService.editShiftTimes(actorId, id, body);
  }

  @Patch(':id/move')
  @ApiOperation({
    summary:
      'Reallocate staff clinician to another department line mid-shift (Restricted)',
  })
  @ApiResponse({ status: 200, description: 'Staff shift moved successfully' })
  async moveStaffShift(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: MoveStaffShiftDto,
    @Req() req: any,
  ) {
    const actorId = req.user?.sub || null;
    return this.shiftService.moveStaffShift(actorId, id, body.departmentId);
  }

  @Patch(':id/extend')
  @ApiOperation({
    summary: 'Extend shift duration for active clinician (Restricted)',
  })
  @ApiResponse({ status: 200, description: 'Shift extended successfully' })
  async extendShift(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: ExtendShiftDto,
    @Req() req: any,
  ) {
    const actorId = req.user?.sub || null;
    return this.shiftService.extendShift(actorId, id, body);
  }

  @Patch(':id/replace')
  @ApiOperation({
    summary:
      'Substitute an active/unavailable clinician and cascade update assignments (Restricted)',
  })
  @ApiResponse({
    status: 200,
    description: 'Staff shift replaced successfully',
  })
  async replaceStaff(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: ReplaceStaffDto,
    @Req() req: any,
  ) {
    const actorId = req.user?.sub;
    if (!actorId) {
      throw new UnauthorizedException('Authentication session required');
    }
    return this.shiftService.replaceStaff(actorId, id, body.replacementStaffId);
  }

  // ==================== LEGACY SHIFTS ROUTING (FOR COMPATIBILITY) ====================

  @RequirePermissions('shift.view')
  @RequirePermissions('shift.view')
  @RequirePermissions('shift.view')
  @Get('legacy')
  @ApiOperation({ summary: 'List all legacy shifts' })
  async findAllLegacy() {
    return this.shiftService.findAll();
  }

  @RequirePermissions('shift.view')
  @RequirePermissions('shift.view')
  @RequirePermissions('shift.view')
  @Get('legacy/:id')
  @ApiOperation({ summary: 'Fetch single legacy shift template' })
  async findOneLegacy(@Param('id') id: string) {
    return this.shiftService.findOne(id);
  }

  @RequirePermissions('shift.create')
  @RequirePermissions('shift.create')
  @RequirePermissions('shift.create')
  @Post('legacy')
  @ApiOperation({ summary: 'Create legacy shift template' })
  async createLegacy(@Body() body: any) {
    return this.shiftService.create(body);
  }

  @RequirePermissions('shift.edit')
  @RequirePermissions('shift.edit')
  @RequirePermissions('shift.edit')
  @Put('legacy/:id')
  @ApiOperation({ summary: 'Update legacy shift template' })
  async updateLegacy(@Param('id') id: string, @Body() body: any) {
    return this.shiftService.update(id, body);
  }

  @RequirePermissions('shift.cancel')
  @RequirePermissions('shift.cancel')
  @RequirePermissions('shift.cancel')
  @Delete('legacy/:id')
  @ApiOperation({ summary: 'Delete legacy shift template' })
  async removeLegacy(@Param('id') id: string) {
    return this.shiftService.remove(id);
  }
}
