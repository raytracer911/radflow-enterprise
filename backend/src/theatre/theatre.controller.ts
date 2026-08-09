import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Body,
  Param,
  Req,
  UnauthorizedException,
  ParseUUIDPipe,
} from '@nestjs/common';
import { TheatreService } from './theatre.service';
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
  IsInt,
  Min,
  IsBoolean,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateTheatreRequestDto {
  @ApiProperty({
    example: 'Appendectomy',
    description: 'Surgical procedure name',
  })
  @IsNotEmpty()
  @IsString()
  procedureName: string;

  @ApiProperty({ example: 'OR-Room-3', description: 'Theatre room / location' })
  @IsNotEmpty()
  @IsString()
  theatreRoom: string;

  @ApiProperty({
    example: '2026-06-12T10:00:00.000Z',
    description: 'Scheduled datetime ISO string',
  })
  @IsNotEmpty()
  @IsString()
  scheduledDatetime: string;

  @ApiProperty({
    example: 60,
    description: 'Duration in minutes',
    required: true,
  })
  @IsNotEmpty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  durationMinutes: number;

  @ApiProperty({
    example: false,
    description: 'Is C-Arm machine required for surgery',
    required: true,
  })
  @IsNotEmpty()
  @IsBoolean()
  cArmRequired: boolean;

  @ApiProperty({
    example: 'Needs specialist setup',
    description: 'Additional clinical notes',
    required: false,
  })
  @IsOptional()
  @IsString()
  notes?: string;

  // Compatibility fields (optional)
  @ApiProperty({
    example: 'PAT-88123',
    description: 'Patient ID compatibility parameter',
    required: false,
  })
  @IsOptional()
  @IsString()
  patientId?: string;

  @ApiProperty({
    example: 'XR',
    description: 'Requested imaging modality',
    required: false,
  })
  @IsOptional()
  @IsString()
  modality?: string;

  @ApiProperty({
    example: 'ACC-20260809-1002',
    description: 'Unique imaging study accession number (auto-generated if omitted)',
    required: false,
  })
  @IsOptional()
  @IsString()
  accessionNumber?: string;

  @ApiProperty({
    example: '2026-06-12T10:00:00.000Z',
    description: 'Scheduled time (compatibility)',
    required: false,
  })
  @IsOptional()
  @IsString()
  scheduledTime?: string;
}

export class UpdateTheatreRequestDto {
  @ApiProperty({
    example: 'Laparoscopic Cholecystectomy',
    description: 'Surgical procedure name',
    required: false,
  })
  @IsOptional()
  @IsString()
  procedureName?: string;

  @ApiProperty({
    example: 'OR-Room-4',
    description: 'Theatre room / location',
    required: false,
  })
  @IsOptional()
  @IsString()
  theatreRoom?: string;

  @ApiProperty({
    example: '2026-06-12T11:30:00.000Z',
    description: 'Scheduled datetime ISO string',
    required: false,
  })
  @IsOptional()
  @IsString()
  scheduledDatetime?: string;

  @ApiProperty({
    example: 60,
    description: 'Duration in minutes',
    required: false,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  durationMinutes?: number;

  @ApiProperty({
    example: false,
    description: 'Is C-Arm machine required for surgery',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  cArmRequired?: boolean;

  @ApiProperty({
    example: 'Needs specialist setup',
    description: 'Additional clinical notes',
    required: false,
  })
  @IsOptional()
  @IsString()
  notes?: string;

  // Compatibility fields (optional)
  @ApiProperty({
    example: '2026-06-12T11:30:00.000Z',
    description: 'Scheduled time (compatibility)',
    required: false,
  })
  @IsOptional()
  @IsString()
  scheduledTime?: string;

  @ApiProperty({
    example: 'OR-Room-4',
    description: 'Location (compatibility)',
    required: false,
  })
  @IsOptional()
  @IsString()
  location?: string;

  @ApiProperty({
    example: 'Assigned',
    description: 'Request status state',
    required: false,
  })
  @IsOptional()
  @IsString()
  status?: string;
}

@ApiTags('Theatre Cases & Surgical Scheduling')
@ApiBearerAuth()
@Controller('theatre')
export class TheatreController {
  constructor(private readonly theatreService: TheatreService) {}

  @RequirePermissions('theatre.view')
  @RequirePermissions('theatre.view')
  @Get()
  @ApiOperation({ summary: 'List all theatre requests' })
  @ApiResponse({ status: 200, description: 'Returns all theatre requests' })
  async findAll() {
    return this.theatreService.findAll();
  }

  @RequirePermissions('theatre.view')
  @RequirePermissions('theatre.view')
  @Get('alerts')
  @ApiOperation({
    summary: 'Retrieve background 30-minute C-Arm countdown alert triggers log',
  })
  @ApiResponse({ status: 200, description: 'Returns alert history array' })
  async getAlertLogs() {
    return this.theatreService.getAlertLogs();
  }

  @RequirePermissions('theatre.view')
  @RequirePermissions('theatre.view')
  @Get('schedule')
  @ApiOperation({
    summary: 'Chronological timeline feed of upcoming surgical operations',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns sorted list of upcoming surgical cases',
  })
  async getSchedule() {
    return this.theatreService.findSchedule();
  }

  @RequirePermissions('theatre.create')
  @RequirePermissions('theatre.create')
  @Post()
  @ApiOperation({
    summary:
      'Create a standard operative case request and schedule timeline entry',
  })
  @ApiResponse({
    status: 201,
    description: 'Surgical case request successfully booked',
  })
  async create(@Req() req: any, @Body() body: CreateTheatreRequestDto) {
    const actorId = req.user?.sub || null;
    return this.theatreService.create({
      ...body,
      requestingUserId: actorId,
    });
  }

  @Post('create')
  @ApiOperation({
    summary:
      'Create a standard operative case request and schedule timeline entry (Alternative Route)',
  })
  @ApiResponse({
    status: 201,
    description: 'Surgical case request successfully booked',
  })
  async createAlternative(
    @Req() req: any,
    @Body() body: CreateTheatreRequestDto,
  ) {
    return this.create(req, body);
  }

  @Put(':id')
  @ApiOperation({
    summary:
      'Update Room, Scheduled Timelines, or Procedural details (Admin/Supervisor Only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Theatre request updated successfully',
  })
  @ApiResponse({ status: 404, description: 'Theatre request not found' })
  async update(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateTheatreRequestDto,
  ) {
    const actorId = req.user?.sub || null;
    return this.theatreService.update(id, body, actorId);
  }

  @Patch(':id/cancel')
  @ApiOperation({
    summary:
      'Cancel the surgical case request and release assigned clinician (Admin/Supervisor Only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Theatre request cancelled successfully',
  })
  @ApiResponse({ status: 404, description: 'Theatre request not found' })
  async cancel(@Req() req: any, @Param('id', new ParseUUIDPipe()) id: string) {
    const actorId = req.user?.sub || null;
    return this.theatreService.cancelCase(id, actorId);
  }

  @RequirePermissions('theatre.create')
  @RequirePermissions('theatre.create')
  @Post(':id/c-arm')
  @ApiOperation({ summary: 'Create a child C-Arm request coverage' })
  @ApiResponse({ status: 201, description: 'C-Arm request created' })
  async createCArmRequest(
    @Param('id', new ParseUUIDPipe()) theatreRequestId: string,
    @Body()
    body: {
      theatreRoomId?: string;
      scheduledIncisionTime?: string;
      qualificationLock?: boolean;
    },
  ) {
    return this.theatreService.createCArmRequest(theatreRequestId, body);
  }

  @RequirePermissions('theatre.edit')
  @RequirePermissions('theatre.edit')
  @Put('c-arm/:cArmRequestId/status')
  @ApiOperation({ summary: 'Update child C-Arm equipment deployment state' })
  @ApiResponse({ status: 200, description: 'C-Arm status updated' })
  async updateCArmStatus(
    @Param('cArmRequestId', new ParseUUIDPipe()) cArmRequestId: string,
    @Body() body: { status: string },
  ) {
    return this.theatreService.updateCArmStatus(cArmRequestId, body.status);
  }
}
