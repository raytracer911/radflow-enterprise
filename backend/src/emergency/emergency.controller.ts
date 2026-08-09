import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Body,
  Param,
  Query,
  Req,
  HttpStatus,
  HttpCode,
  UnauthorizedException,
  ParseUUIDPipe,
} from '@nestjs/common';
import { EmergencyService } from './emergency.service';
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
  IsEnum,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateEmergencyRequestDto {
  @ApiProperty({
    example: 'PAT-00923',
    description: 'The unique patient identifier',
  })
  @IsNotEmpty()
  @IsString()
  patientIdentifier: string;

  @ApiProperty({
    example: 'ED-Trauma-1',
    description: 'Request location / room',
  })
  @IsNotEmpty()
  @IsString()
  location: string;

  @ApiProperty({
    example: 'Trauma Evaluation',
    description: 'Diagnostic request type / description',
  })
  @IsNotEmpty()
  @IsString()
  requestType: string;

  @ApiProperty({
    example: 'Critical',
    enum: ['Critical', 'High', 'Normal'],
    description: 'Priority level',
  })
  @IsNotEmpty()
  @IsEnum(['Critical', 'High', 'Normal'])
  priority: 'Critical' | 'High' | 'Normal';

  @ApiProperty({ example: 'CT', description: 'Requested modality name' })
  @IsNotEmpty()
  @IsString()
  requestedModality: string;

  @ApiProperty({
    example: 'Severe head trauma',
    description: 'Optional clinical notes',
    required: false,
  })
  @IsOptional()
  @IsString()
  notes?: string;

  // Compatibility fields (made optional to support legacy clients and tests)
  @ApiProperty({ example: 'Critical', required: false })
  @IsOptional()
  @IsString()
  urgencyLevel?: string;

  @ApiProperty({ example: 'CT', required: false })
  @IsOptional()
  @IsString()
  modality?: string;

  @ApiProperty({ example: 1, required: false })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  triagePriority?: number;

  @ApiProperty({
    example: 'ACC-20260809-1001',
    description: 'Unique imaging study accession number (auto-generated if omitted)',
    required: false,
  })
  @IsOptional()
  @IsString()
  accessionNumber?: string;

  @ApiProperty({ example: 60, required: false })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  durationMinutes?: number;
}

export class EmergencyQueueQueryDto {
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
    example: false,
    description: 'Fetch all requests (including completed/closed)',
    required: false,
    default: false,
  })
  @IsOptional()
  all?: string;
}

@ApiTags('High-Priority Emergency Module')
@ApiBearerAuth()
@Controller('emergency')
export class EmergencyController {
  constructor(private readonly emergencyService: EmergencyService) {}

  @Get()
  @ApiOperation({
    summary:
      'Retrieve the active, un-closed emergency queue (Paginated, Priority Sorted)',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns active emergency requests queue',
  })
  async findAll(@Query() query: EmergencyQueueQueryDto) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const all = query.all === 'true';
    if (all) {
      return this.emergencyService.findAllRequests(page, limit);
    }
    return this.emergencyService.findAllUnclosed(page, limit);
  }

  @RequirePermissions('emergency.view')
  @RequirePermissions('emergency.view')
  @Get(':id')
  @ApiOperation({
    summary: 'Fetch absolute clinical parameters for a specific emergency case',
  })
  @ApiResponse({ status: 200, description: 'Returns emergency case details' })
  @ApiResponse({ status: 404, description: 'Emergency request not found' })
  async findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.emergencyService.findOne(id);
  }

  @RequirePermissions('emergency.create')
  @RequirePermissions('emergency.create')
  @Post()
  @ApiOperation({
    summary:
      'Accept a high-priority emergency imaging request and trigger immediate auto-routing',
  })
  @ApiResponse({
    status: 201,
    description: 'Emergency request created and auto-routed successfully',
  })
  async create(@Req() req: any, @Body() body: CreateEmergencyRequestDto) {
    const actorId = req.user?.sub || null;
    return this.emergencyService.create({
      ...body,
      requestingUserId: actorId,
    });
  }

  @RequirePermissions('emergency.create')
  @RequirePermissions('emergency.create')
  @Post('acknowledge/:id')
  @ApiOperation({ summary: 'Acknowledge an issued emergency assignment' })
  @ApiResponse({
    status: 200,
    description: 'Emergency request assignment acknowledged',
  })
  async acknowledge(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.emergencyService.acknowledge(id);
  }

  @RequirePermissions('emergency.edit')
  @RequirePermissions('emergency.edit')
  @Put('complete/:id')
  @ApiOperation({
    summary:
      'Commit procedural completion and release technologist availability',
  })
  @ApiResponse({
    status: 200,
    description: 'Emergency request marked as Completed',
  })
  async completeLegacy(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.emergencyService.complete(id);
  }

  @RequirePermissions('emergency.edit')
  @RequirePermissions('emergency.edit')
  @Patch(':id/escalate')
  @ApiOperation({
    summary:
      'Programmatically trigger immediate notification escalation loop for response SLA breach',
  })
  @ApiResponse({
    status: 200,
    description: 'Emergency case escalated successfully',
  })
  async escalate(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const actorId = req.user?.sub || null;
    return this.emergencyService.escalate(id, actorId);
  }

  @RequirePermissions('emergency.close')
  @RequirePermissions('emergency.close')
  @Patch(':id/close')
  @ApiOperation({
    summary: 'Archive and close the emergency request record cleanly',
  })
  @ApiResponse({
    status: 200,
    description: 'Emergency case closed and archived successfully',
  })
  async close(@Req() req: any, @Param('id', new ParseUUIDPipe()) id: string) {
    const actorId = req.user?.sub || null;
    return this.emergencyService.close(id, actorId);
  }

  @RequirePermissions('emergency.edit')
  @RequirePermissions('emergency.edit')
  @Patch(':id/cancel')
  @ApiOperation({ summary: 'Cancel the emergency request record cleanly' })
  @ApiResponse({
    status: 200,
    description: 'Emergency case cancelled successfully',
  })
  async cancel(@Req() req: any, @Param('id', new ParseUUIDPipe()) id: string) {
    const actorId = req.user?.sub || null;
    return this.emergencyService.cancel(id, actorId);
  }
}
