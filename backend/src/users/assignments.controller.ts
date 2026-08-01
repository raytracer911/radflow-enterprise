import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Req,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
  UnauthorizedException,
} from '@nestjs/common';
import { AssignmentsService } from './assignments.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiProperty,
} from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsOptional } from 'class-validator';

export class CreateAssignmentDto {
  @ApiProperty({
    example: 'MANUAL',
    description: 'The assignment type (MANUAL, AUTOMATIC)',
  })
  @IsNotEmpty()
  @IsString()
  assignmentType: string;

  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'The target clinician staff UUID',
    required: false,
  })
  @IsOptional()
  @IsString()
  assignedStaffId?: string;

  @ApiProperty({ example: 'Routine', description: 'Urgency / priority level' })
  @IsNotEmpty()
  @IsString()
  priority: string;

  @ApiProperty({
    example: 'Assigned',
    description: 'The initial assignment status',
  })
  @IsNotEmpty()
  @IsString()
  status: string;
}

export class AutoAssignDto {
  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'The UUID of the clinical request',
  })
  @IsNotEmpty()
  @IsString()
  requestId: string;

  @ApiProperty({
    example: 'emergency',
    description: 'The request type (theatre or emergency)',
  })
  @IsNotEmpty()
  @IsString()
  requestType: 'theatre' | 'emergency';
}

export class ManualOverrideDto {
  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'The UUID of the clinical request',
  })
  @IsNotEmpty()
  @IsString()
  requestId: string;

  @ApiProperty({
    example: 'theatre',
    description: 'The request type (theatre or emergency)',
  })
  @IsNotEmpty()
  @IsString()
  requestType: 'theatre' | 'emergency';

  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'The target clinician staff UUID',
  })
  @IsNotEmpty()
  @IsString()
  staffId: string;

  @ApiProperty({
    example: 'Assigned manually due to special qualification',
    description: 'Override explanation',
  })
  @IsNotEmpty()
  @IsString()
  reason: string;
}

export class ReassignDto {
  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description:
      'The new staff clinician UUID (optional, if omitted routes automatically)',
    required: false,
  })
  @IsOptional()
  @IsString()
  staffId?: string;

  @ApiProperty({
    example: 'Reassigned due to scheduling conflict',
    description: 'Reason for reassignment',
  })
  @IsNotEmpty()
  @IsString()
  reason: string;
}

export class ForceAssignDto {
  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'The target clinician staff UUID',
  })
  @IsNotEmpty()
  @IsString()
  staffId: string;

  @ApiProperty({
    example: 'Forced assignment by supervisor',
    description: 'Reason for force assignment',
  })
  @IsNotEmpty()
  @IsString()
  reason: string;
}

export class ChangePriorityDto {
  @ApiProperty({
    example: 'CRITICAL',
    description: 'The new priority (CRITICAL, HIGH, NORMAL, LOW)',
  })
  @IsNotEmpty()
  @IsString()
  priority: string;

  @ApiProperty({
    example: 'Patient condition deteriorated',
    description: 'Reason for priority change',
  })
  @IsNotEmpty()
  @IsString()
  reason: string;
}

export class CancelAssignmentDto {
  @ApiProperty({
    example: 'Emergency request was cancelled',
    description: 'Reason for cancellation',
  })
  @IsNotEmpty()
  @IsString()
  reason: string;
}

export class RejectDto {
  @ApiProperty({
    example: 'Not certified for this procedure',
    description: 'Reason for rejection',
    required: false,
  })
  @IsOptional()
  @IsString()
  reason?: string;
}

@ApiTags('Central Assignment Hub')
@ApiBearerAuth()
@Controller('assignments')
export class AssignmentsController {
  constructor(private readonly assignmentsService: AssignmentsService) {}

  @Post()
  @ApiOperation({
    summary:
      'Instantiate a new base assignment entry manually (Admin/Supervisor Only)',
  })
  @ApiResponse({
    status: 201,
    description: 'Assignment entry successfully instantiated',
  })
  async create(@Req() req: any, @Body() dto: CreateAssignmentDto) {
    const actorId = req.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    return this.assignmentsService.createAssignment(actorId, dto);
  }

  @Post('auto')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Trigger backend multi-weighted allocation engine for a request (Admin/Supervisor Only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Auto-assignment successfully resolved and matched',
  })
  async autoAssign(@Req() req: any, @Body() dto: AutoAssignDto) {
    const actorId = req.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    return this.assignmentsService.autoAssign(actorId, dto);
  }

  @Post('manual')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Explicit supervisor manual directive overriding automatic routing pipelines (Admin/Supervisor Only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Manual override resolved and assigned',
  })
  async manualAssign(@Req() req: any, @Body() dto: ManualOverrideDto) {
    const actorId = req.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    return this.assignmentsService.manualAssign(actorId, dto);
  }

  @Patch(':id/reassign')
  @ApiOperation({
    summary:
      'Clear previous bindings and route task to a fresh clinician (Admin/Supervisor Only)',
  })
  @ApiResponse({ status: 200, description: 'Reassignment completed' })
  async reassign(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReassignDto,
  ) {
    const actorId = req.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    return this.assignmentsService.reassign(actorId, id, dto);
  }

  @Patch(':id/cancel')
  @ApiOperation({
    summary:
      'Flag the assignment lifecycle state to Cancelled (Admin/Supervisor Only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Assignment successfully cancelled',
  })
  async cancel(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelAssignmentDto,
  ) {
    const actorId = req.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    return this.assignmentsService.cancel(actorId, id, dto.reason);
  }

  @Patch(':id/force-assign')
  @ApiOperation({
    summary:
      'Forcibly bind an assignment to a target staff member (Admin/Supervisor Only)',
  })
  @ApiResponse({ status: 200, description: 'Force assignment completed' })
  async forceAssign(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ForceAssignDto,
  ) {
    const actorId = req.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    return this.assignmentsService.forceAssign(actorId, id, dto);
  }

  @Patch(':id/priority')
  @ApiOperation({
    summary:
      'Dynamically alter an active assignment priority (Admin/Supervisor Only)',
  })
  @ApiResponse({ status: 200, description: 'Priority altered successfully' })
  async changePriority(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ChangePriorityDto,
  ) {
    const actorId = req.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    return this.assignmentsService.changePriority(actorId, id, dto);
  }

  @Patch(':id/complete')
  @ApiOperation({
    summary:
      'Commit execution timestamp and release clinician availability state back to Available (Admin/Supervisor Only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Assignment successfully completed',
  })
  async complete(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const actorId = req.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    return this.assignmentsService.complete(actorId, id);
  }

  @RequirePermissions('assignment.accept')
  @RequirePermissions('assignment.accept')
  @Patch(':id/accept')
  @ApiOperation({
    summary: 'Clinician acknowledges/accepts an issued dispatch task',
  })
  @ApiResponse({
    status: 200,
    description: 'Assignment accepted and marked Accepted',
  })
  async accept(@Req() req: any, @Param('id', new ParseUUIDPipe()) id: string) {
    const actorId = req.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    return this.assignmentsService.accept(actorId, id);
  }

  @RequirePermissions('assignment.edit')
  @RequirePermissions('assignment.edit')
  @Patch(':id/start')
  @ApiOperation({
    summary: 'Clinician starts execution of an accepted dispatch task',
  })
  @ApiResponse({
    status: 200,
    description: 'Assignment successfully marked In Progress',
  })
  async start(@Req() req: any, @Param('id', new ParseUUIDPipe()) id: string) {
    const actorId = req.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    return this.assignmentsService.start(actorId, id);
  }

  @RequirePermissions('assignment.reject')
  @RequirePermissions('assignment.reject')
  @Patch(':id/reject')
  @ApiOperation({
    summary: 'Clinician declines/rejects an issued dispatch task',
  })
  @ApiResponse({ status: 200, description: 'Assignment rejected' })
  async reject(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RejectDto,
  ) {
    const actorId = req.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    return this.assignmentsService.reject(actorId, id, dto.reason);
  }

  @RequirePermissions('assignment.view')
  @RequirePermissions('assignment.view')
  @Get(':id/history')
  @ApiOperation({
    summary: 'Fetch chronological sequential state history for an assignment',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns sequential assignment state history',
  })
  async getHistory(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.assignmentsService.getHistory(id);
  }
}
