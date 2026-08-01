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
  ParseUUIDPipe,
} from '@nestjs/common';
import { QualificationService } from './qualification.service';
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
  IsBoolean,
  Length,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateQualificationDto {
  @ApiProperty({
    example: 'MRI',
    description: 'Qualification name (e.g. MRI, X-RAY)',
  })
  @IsNotEmpty()
  @IsString()
  @Length(1, 100)
  name: string;

  @ApiProperty({
    example: 'Certifies operator for MRI scanners',
    description: 'Description',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Length(1, 1000)
  description?: string;

  @ApiProperty({
    example: 'QUAL-MRI',
    description: 'Unique code representation',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Length(1, 50)
  code?: string;
}

export class UpdateQualificationDto {
  @ApiProperty({
    example: 'MRI',
    description: 'Qualification name',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  name?: string;

  @ApiProperty({
    example: 'Certifies operator for MRI scanners',
    description: 'Description',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Length(1, 1000)
  description?: string;

  @ApiProperty({
    example: 'QUAL-MRI',
    description: 'Unique code representation',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Length(1, 50)
  code?: string;

  @ApiProperty({
    example: true,
    description: 'Active capability status',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

@ApiTags('Qualification Management')
@ApiBearerAuth()
@Controller('qualifications')
export class QualificationsController {
  constructor(private readonly qualificationService: QualificationService) {}

  @RequirePermissions('staff.view')
  @Get()
  @ApiOperation({ summary: 'Fetch all qualifications' })
  @ApiResponse({ status: 200, description: 'Returns list of qualifications' })
  async findAll(@Query('activeOnly') activeOnly?: string) {
    const active = activeOnly === 'true';
    return this.qualificationService.findAll(active);
  }

  @RequirePermissions('staff.view')
  @Get(':id')
  @ApiOperation({ summary: 'Fetch single qualification specification details' })
  @ApiResponse({ status: 200, description: 'Returns qualification details' })
  @ApiResponse({ status: 404, description: 'Qualification not found' })
  async findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.qualificationService.findOne(id);
  }

  @RequirePermissions('config.edit')
  @Post()
  @ApiOperation({ summary: 'Create qualification (Restricted)' })
  @ApiResponse({
    status: 201,
    description: 'Qualification successfully created',
  })
  @ApiResponse({ status: 400, description: 'Invalid input parameters' })
  @ApiResponse({ status: 409, description: 'Qualification already exists' })
  async create(@Req() req: any, @Body() createDto: CreateQualificationDto) {
    const actorId = req.user?.sub || null;
    return this.qualificationService.create(actorId, createDto);
  }

  @RequirePermissions('config.edit')
  @Put(':id')
  @ApiOperation({
    summary: 'Update qualification specification fields (Restricted)',
  })
  @ApiResponse({
    status: 200,
    description: 'Qualification successfully updated',
  })
  @ApiResponse({ status: 404, description: 'Qualification not found' })
  async update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() updateDto: UpdateQualificationDto,
    @Req() req: any,
  ) {
    const actorId = req.user?.sub || null;
    return this.qualificationService.update(actorId, id, updateDto);
  }

  @RequirePermissions('config.edit')
  @Patch(':id/disable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Soft disable qualification capability (Restricted)',
  })
  @ApiResponse({
    status: 200,
    description: 'Qualification successfully disabled',
  })
  @ApiResponse({ status: 404, description: 'Qualification not found' })
  async disable(@Param('id', new ParseUUIDPipe()) id: string, @Req() req: any) {
    const actorId = req.user?.sub || null;
    return this.qualificationService.disable(actorId, id);
  }
}
