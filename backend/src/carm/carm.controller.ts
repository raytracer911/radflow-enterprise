import {
  Controller,
  Post,
  Patch,
  Param,
  Body,
  Req,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
  UnauthorizedException,
} from '@nestjs/common';
import { CArmService } from './carm.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiProperty,
} from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsOptional, IsBoolean } from 'class-validator';

export class CreateCArmRequestDto {
  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'The parent theatre surgical request UUID',
  })
  @IsNotEmpty()
  @IsString()
  theatreRequestId: string;

  @ApiProperty({
    example: '2026-06-15T09:00:00.000Z',
    description: 'Scheduled ISO datetime string for C-Arm deployment',
  })
  @IsNotEmpty()
  @IsString()
  scheduledDatetime: string;

  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'Assigned staff clinician UUID',
    required: false,
  })
  @IsOptional()
  @IsString()
  assignedStaffId?: string;

  @ApiProperty({
    example: 'OR-Room-3',
    description: 'Theatre Room identifier',
    required: false,
  })
  @IsOptional()
  @IsString()
  theatreRoomId?: string;

  @ApiProperty({
    example: true,
    description: 'Check if C-Arm qualification lock is required',
    required: false,
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  qualificationLock?: boolean;
}

export class AssignCArmStaffDto {
  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'The target qualified staff clinician UUID',
  })
  @IsNotEmpty()
  @IsString()
  staffId: string;
}

@ApiTags('Surgical C-Arm Dispatch Module')
@ApiBearerAuth()
@Controller('carm')
export class CArmController {
  constructor(private readonly cArmService: CArmService) {}

  @RequirePermissions('carm.create')
  @Post()
  @ApiOperation({
    summary:
      'Create a child C-Arm operator request subordinate to a parent surgical case record (Admin/Supervisor Only)',
  })
  @ApiResponse({
    status: 201,
    description: 'C-Arm coverage request created successfully',
  })
  @ApiResponse({
    status: 400,
    description: 'Surgical qualification verification failed',
  })
  async create(@Req() req: any, @Body() body: CreateCArmRequestDto) {
    const actorId = req.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    return this.cArmService.create(actorId, body);
  }

  @RequirePermissions('carm.edit')
  @Patch(':id/assign')
  @ApiOperation({
    summary:
      'Explicitly bind an available, qualified C-Arm certified technologist to the room schedule slot (Admin/Supervisor Only)',
  })
  @ApiResponse({ status: 200, description: 'Technologist successfully bound' })
  @ApiResponse({
    status: 400,
    description: 'Technologist lacks mandatory C-ARM qualification',
  })
  async assign(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: AssignCArmStaffDto,
  ) {
    const actorId = req.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    return this.cArmService.assign(actorId, id, body);
  }

  @RequirePermissions('carm.edit')
  @Post(':id/reminder')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Fire real-time background notification reminder to the assigned operator (Admin/Supervisor Only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Notification reminders triggered successfully',
  })
  async sendReminder(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const actorId = req.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    return this.cArmService.sendReminder(actorId, id);
  }

  @RequirePermissions('carm.edit')
  @Patch(':id/complete')
  @ApiOperation({
    summary:
      'Log successful surgical fluoroscopy execution and transition workflow record to Completed (Admin/Supervisor Only)',
  })
  @ApiResponse({
    status: 200,
    description: 'C-Arm request closed and operator released',
  })
  async complete(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const actorId = req.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    return this.cArmService.complete(actorId, id);
  }
}
