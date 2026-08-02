import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  HttpStatus,
  HttpCode,
  ParseUUIDPipe,
} from '@nestjs/common';
import { StaffService } from './staff.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { AuditService } from '../audit/audit.service';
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
  IsEmail,
  IsOptional,
  IsBoolean,
  Length,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateStaffDto {
  @ApiProperty({ example: 'Ahmed', description: 'First Name' })
  @IsNotEmpty()
  @IsString()
  @Length(1, 100)
  firstName: string;

  @ApiProperty({ example: 'Ali', description: 'Last Name' })
  @IsNotEmpty()
  @IsString()
  @Length(1, 100)
  lastName: string;

  @ApiProperty({ example: '0501234567', description: 'Mobile Number' })
  @IsNotEmpty()
  @IsString()
  @Length(1, 50)
  mobileNumber: string;

  @ApiProperty({
    example: 'ahmed.ali@radflow.com',
    description: 'Clinician Email',
  })
  @IsNotEmpty()
  @IsEmail()
  @Length(5, 255)
  email: string;

  @ApiProperty({
    example: 'EMP-12345',
    description: 'Unique Employee Number',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Length(1, 50)
  employeeNumber?: string;

  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'Department UUID',
    required: false,
  })
  @IsOptional()
  @IsString()
  departmentId?: string;

  @ApiProperty({
    example: 'Full-Time',
    description: 'Employment Status',
    required: false,
    default: 'Full-Time',
  })
  @IsOptional()
  @IsString()
  @Length(1, 50)
  employmentStatus?: string;

  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'Associated User UUID',
    required: false,
  })
  @IsOptional()
  @IsString()
  userId?: string;

  @ApiProperty({
    example: 'Senior Radiographer',
    description: 'Clinician Designation',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  designation?: string;

  @ApiProperty({
    example: 'Radiology',
    description: 'Department Name String',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  departmentName?: string;

  @ApiProperty({
    example: '2026-06-13',
    description: 'Clinician Hire Date',
    required: false,
  })
  @IsOptional()
  @IsString()
  hireDate?: string;
}

export class UpdateStaffDto {
  @ApiProperty({ example: 'Ahmed', description: 'First Name', required: false })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  firstName?: string;

  @ApiProperty({ example: 'Ali', description: 'Last Name', required: false })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  lastName?: string;

  @ApiProperty({
    example: '0501234567',
    description: 'Mobile Number',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Length(1, 50)
  mobileNumber?: string;

  @ApiProperty({
    example: 'ahmed.ali@radflow.com',
    description: 'Clinician Email',
    required: false,
  })
  @IsOptional()
  @IsEmail()
  @Length(5, 255)
  email?: string;

  @ApiProperty({
    example: 'Available',
    description: 'Operational Availability Status',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Length(1, 20)
  availability?: string;

  @ApiProperty({
    example: 'Active',
    description: 'Operational Status (Active, Retired, Suspended)',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Length(1, 20)
  status?: string;

  @ApiProperty({
    example: true,
    description: 'Profile activity parameters',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiProperty({
    example: 'EMP-12345',
    description: 'Unique Employee Number',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Length(1, 50)
  employeeNumber?: string;

  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'Department UUID',
    required: false,
  })
  @IsOptional()
  @IsString()
  departmentId?: string;

  @ApiProperty({
    example: 'Full-Time',
    description: 'Employment Status',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Length(1, 50)
  employmentStatus?: string;

  @ApiProperty({
    example: 'Senior Radiographer',
    description: 'Clinician Designation',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  designation?: string;

  @ApiProperty({
    example: 'Radiology',
    description: 'Department Name String',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  departmentName?: string;

  @ApiProperty({
    example: '2026-06-13',
    description: 'Clinician Hire Date',
    required: false,
  })
  @IsOptional()
  @IsString()
  hireDate?: string;
}

export class AssignQualificationDto {
  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'Qualification UUID',
  })
  @IsNotEmpty()
  @IsString()
  qualificationId: string;
}

export class StaffQueryDto {
  @ApiProperty({
    example: 'Ahmed',
    description: 'Search matching first name, last name, or employee number',
    required: false,
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiProperty({
    example: 'full_name',
    description: 'Sort criteria (full_name, employee_number, created_at)',
    required: false,
  })
  @IsOptional()
  @IsString()
  sort?: string;

  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'Filter by department UUID',
    required: false,
  })
  @IsOptional()
  @IsString()
  department?: string;

  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'Filter by qualification UUID',
    required: false,
  })
  @IsOptional()
  @IsString()
  qualification?: string;

  @ApiProperty({
    example: true,
    description: 'Filter by active profiles',
    required: false,
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  active?: boolean;
}

@ApiTags('Staff Management')
@ApiBearerAuth()
@Controller('staff')
export class StaffController {
  constructor(
    private readonly staffService: StaffService,
    private readonly auditService: AuditService,
  ) {}

  @RequirePermissions('staff.view')
  @Get()
  @ApiOperation({
    summary: 'Fetch staff list with search, sorting, and explicit filtering',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns a list of matching staff clinician profiles',
  })
  async findAll(@Query() query: StaffQueryDto) {
    return this.staffService.findAll(query);
  }

  @RequirePermissions('staff.view')
  @Get('departments')
  @ApiOperation({ summary: 'Fetch all departments' })
  @ApiResponse({
    status: 200,
    description: 'Returns a list of all departments',
  })
  async getDepartments() {
    return this.staffService.getDepartments();
  }

  @RequirePermissions('staff.view')
  @Get(':id')
  @ApiOperation({ summary: 'Fetch single clinician profile details' })
  @ApiResponse({ status: 200, description: 'Returns staff profile details' })
  @ApiResponse({ status: 404, description: 'Staff profile not found' })
  async findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.staffService.findOne(id);
  }

  @RequirePermissions('staff.create')
  @Post()
  @ApiOperation({ summary: 'Create staff profile (Restricted)' })
  @ApiResponse({
    status: 201,
    description: 'Staff profile successfully created',
  })
  @ApiResponse({ status: 400, description: 'Invalid input details' })
  async create(@Req() req: any, @Body() createStaffDto: CreateStaffDto) {
    const actorId = req.user?.sub || null;
    const result = await this.staffService.create(createStaffDto);

    await this.auditService.logEvent(
      'STAFF_CREATED',
      actorId,
      {
        staffId: result.id,
        employeeNumber: result.employeeNumber,
        email: result.email,
      },
      `Staff profile for "${result.firstName} ${result.lastName}" created.`,
    );

    return result;
  }

  @RequirePermissions('staff.edit')
  @Put(':id')
  @ApiOperation({ summary: 'Update clinician records (Restricted)' })
  @ApiResponse({
    status: 200,
    description: 'Staff profile successfully updated',
  })
  @ApiResponse({ status: 404, description: 'Staff profile not found' })
  async update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() updateStaffDto: UpdateStaffDto,
    @Req() req: any,
  ) {
    const actorId = req.user?.sub || null;
    const original = await this.staffService.findOne(id);
    const result = await this.staffService.update(id, updateStaffDto);

    const isAvailabilityChanged =
      updateStaffDto.availability !== undefined &&
      updateStaffDto.availability !== original.availability;
    const isStatusChanged =
      updateStaffDto.status !== undefined &&
      updateStaffDto.status !== original.status;
    const isIsActiveChanged =
      updateStaffDto.isActive !== undefined &&
      updateStaffDto.isActive !== original.isActive;

    if (isAvailabilityChanged || isStatusChanged || isIsActiveChanged) {
      await this.auditService.logEvent(
        'STAFF_AVAILABILITY_CHANGE',
        actorId,
        {
          staffId: id,
          previous: {
            availability: original.availability,
            status: original.status,
            isActive: original.isActive,
          },
          requested: {
            availability: updateStaffDto.availability ?? original.availability,
            status: updateStaffDto.status ?? original.status,
            isActive: updateStaffDto.isActive ?? original.isActive,
          },
        },
        `Staff profile availability/status for "${original.firstName} ${original.lastName}" updated.`,
      );
    } else {
      await this.auditService.logEvent(
        'STAFF_UPDATED',
        actorId,
        {
          staffId: id,
          previous: {
            firstName: original.firstName,
            lastName: original.lastName,
            mobileNumber: original.mobileNumber,
            email: original.email,
            departmentId: original.departmentId,
            employmentStatus: original.employmentStatus,
          },
          updated: {
            firstName: result.firstName,
            lastName: result.lastName,
            mobileNumber: result.mobileNumber,
            email: result.email,
            departmentId: result.departmentId,
            employmentStatus: result.employmentStatus,
          },
        },
        `Staff profile fields for "${original.firstName} ${original.lastName}" updated.`,
      );
    }

    return result;
  }

  @RequirePermissions('staff.edit')
  @Patch(':id/deactivate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Soft deactivate a staff clinician profile (Restricted)',
  })
  @ApiResponse({
    status: 200,
    description: 'Staff profile deactivated successfully',
  })
  @ApiResponse({ status: 404, description: 'Staff profile not found' })
  async deactivate(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
    @Query('status') status?: 'Retired' | 'Suspended',
  ) {
    const actorId = req.user?.sub || null;
    const original = await this.staffService.findOne(id);
    const result = await this.staffService.softDelete(id, status || 'Retired');

    await this.auditService.logEvent(
      'STAFF_DEACTIVATED',
      actorId,
      {
        staffId: id,
        reason: status || 'Retired',
      },
      `Staff profile "${original.firstName} ${original.lastName}" soft-deleted / deactivated with status "${status || 'Retired'}".`,
    );

    return result;
  }

  @RequirePermissions('staff.edit')
  @Delete(':id')
  @ApiOperation({
    summary: 'Delete staff profile (Restricted)',
  })
  @ApiResponse({ status: 200, description: 'Staff profile deleted' })
  async remove(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: any,
    @Query('status') status?: 'Retired' | 'Suspended',
    @Query('permanent') permanent?: string,
  ) {
    const actorId = req.user?.sub || null;
    const original = await this.staffService.findOne(id);

    if (permanent === 'true') {
      const result = await this.staffService.hardDelete(id);
      await this.auditService.logEvent(
        'STAFF_AVAILABILITY_CHANGE',
        actorId,
        { staffId: id, action: 'PERMANENT_DELETE' },
        `Staff profile "${original.firstName} ${original.lastName}" permanently deleted.`,
      );
      return result;
    }

    const result = await this.staffService.softDelete(id, status || 'Retired');

    await this.auditService.logEvent(
      'STAFF_AVAILABILITY_CHANGE',
      actorId,
      {
        staffId: id,
        previous: {
          availability: original.availability,
          status: original.status,
          isActive: original.isActive,
        },
        requested: {
          availability: 'Off Duty',
          status: status || 'Retired',
          isActive: false,
        },
      },
      `Staff profile "${original.firstName} ${original.lastName}" soft-deleted with status "${status || 'Retired'}".`,
    );

    return result;
  }

  @RequirePermissions('staff.view')
  @Get(':id/qualifications')
  @ApiOperation({
    summary: 'Retrieve operational qualifications registered to a staff member',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns a list of qualifications assigned to staff',
  })
  @ApiResponse({ status: 404, description: 'Staff member not found' })
  async getQualifications(@Param('id', new ParseUUIDPipe()) id: string) {
    const staff = await this.staffService.findOne(id);
    return staff.staffQualifications;
  }

  @RequirePermissions('staff.assign_qualification')
  @Post(':id/qualifications')
  @ApiOperation({
    summary: 'Assign a new relational qualification capability (Restricted)',
  })
  @ApiResponse({
    status: 201,
    description: 'Relational capability successfully assigned',
  })
  @ApiResponse({ status: 404, description: 'Staff or qualification not found' })
  async assignQualification(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() assignDto: AssignQualificationDto,
    @Req() req: any,
  ) {
    const actorId = req.user?.sub || null;
    const result = await this.staffService.assignQualification(
      id,
      assignDto.qualificationId,
    );

    await this.auditService.logEvent(
      'STAFF_QUALIFICATION_ADDED',
      actorId,
      {
        staffId: id,
        qualificationId: assignDto.qualificationId,
        qualificationName: result.qualification.name,
      },
      `Qualification "${result.qualification.name}" assigned to staff ID ${id}.`,
    );

    return result;
  }

  @RequirePermissions('staff.remove_qualification')
  @Delete(':id/qualifications/:qualificationId')
  @ApiOperation({
    summary: 'Remove a relational qualification certification (Restricted)',
  })
  @ApiResponse({
    status: 200,
    description: 'Relational capability successfully removed',
  })
  @ApiResponse({
    status: 404,
    description: 'Staff or qualification association not found',
  })
  async removeQualification(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('qualificationId', new ParseUUIDPipe()) qualificationId: string,
    @Req() req: any,
  ) {
    const actorId = req.user?.sub || null;
    await this.staffService.removeQualification(id, qualificationId);

    await this.auditService.logEvent(
      'STAFF_QUALIFICATION_REMOVED',
      actorId,
      {
        staffId: id,
        qualificationId,
      },
      `Qualification ID ${qualificationId} removed from staff ID ${id}.`,
    );

    return { success: true };
  }
}
