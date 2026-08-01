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
import { UsersService } from './users.service';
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
  IsEmail,
  IsOptional,
  MinLength,
  IsInt,
  Min,
  Matches,
  Length,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateUserDto {
  @ApiProperty({ example: 'johndoe', description: 'The unique username' })
  @IsNotEmpty()
  @IsString()
  @Length(4, 50)
  @Matches(/^[a-zA-Z0-9\-_]+$/, { message: 'Username must be alphanumeric.' })
  username: string;

  @ApiProperty({
    example: 'john.doe@radflow.com',
    description: 'The unique email',
  })
  @IsNotEmpty()
  @IsEmail()
  @Length(5, 255)
  email: string;

  @ApiProperty({
    example: 'SecretPassword123!',
    description: 'The plain password (will be hashed)',
  })
  @IsNotEmpty()
  @IsString()
  @Matches(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]).{12,}$/,
    {
      message:
        'Password must be at least 12 characters long and contain at least one uppercase letter, one lowercase letter, one number, and one special character.',
    },
  )
  password: string;

  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'The role UUID',
  })
  @IsNotEmpty()
  @IsString()
  roleId: string;
}

export class UpdateUserDto {
  @ApiProperty({
    example: 'johndoe',
    description: 'The unique username',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Length(4, 50)
  @Matches(/^[a-zA-Z0-9\-_]+$/, { message: 'Username must be alphanumeric.' })
  username?: string;

  @ApiProperty({
    example: 'john.doe@radflow.com',
    description: 'The unique email',
    required: false,
  })
  @IsOptional()
  @IsEmail()
  @Length(5, 255)
  email?: string;

  @ApiProperty({
    example: 'NewSecretPassword123!',
    description: 'The plain password',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Matches(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]).{12,}$/,
    {
      message:
        'Password must be at least 12 characters long and contain at least one uppercase letter, one lowercase letter, one number, and one special character.',
    },
  )
  password?: string;

  @ApiProperty({
    example: 'a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d',
    description: 'The role UUID',
    required: false,
  })
  @IsOptional()
  @IsString()
  roleId?: string;
}

export class PaginationQueryDto {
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
}

@ApiTags('User Management')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @RequirePermissions('user.edit')
  @Get()
  @ApiOperation({
    summary: 'List all user profiles (Admin/Supervisor Restricted)',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns a paginated list of users',
  })
  async findAll(@Query() query: PaginationQueryDto) {
    return this.usersService.findAll(query.page, query.limit);
  }

  @RequirePermissions('user.edit')
  @Get(':id')
  @ApiOperation({
    summary: 'Fetch a single user profile (Admin/Supervisor Restricted)',
  })
  @ApiResponse({ status: 200, description: 'Returns user profile detail' })
  @ApiResponse({ status: 404, description: 'User not found' })
  async findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.usersService.findOne(id);
  }

  @RequirePermissions('user.create')
  @Post()
  @ApiOperation({ summary: 'Create a new user profile (Admin Restricted)' })
  @ApiResponse({ status: 201, description: 'User successfully created' })
  @ApiResponse({ status: 400, description: 'Invalid role or input details' })
  @ApiResponse({ status: 409, description: 'Username or email already exists' })
  async create(@Req() req: any, @Body() createUserDto: CreateUserDto) {
    const actorId = req?.user?.sub || null;
    const ipAddress =
      req?.ip ||
      req?.headers?.['x-forwarded-for'] ||
      req?.connection?.remoteAddress ||
      '';
    const deviceId = req?.headers?.['x-device-id'] || '';
    return this.usersService.create(
      actorId,
      {
        username: createUserDto.username,
        email: createUserDto.email,
        passwordHash: createUserDto.password,
        roleId: createUserDto.roleId,
      },
      ipAddress,
      deviceId,
    );
  }

  @RequirePermissions('user.edit')
  @Put(':id')
  @ApiOperation({
    summary: 'Update an existing user profile (Admin Restricted)',
  })
  @ApiResponse({
    status: 200,
    description: 'User profile updated successfully',
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  async update(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() updateUserDto: UpdateUserDto,
  ) {
    const actorId = req?.user?.sub || null;
    const ipAddress =
      req?.ip ||
      req?.headers?.['x-forwarded-for'] ||
      req?.connection?.remoteAddress ||
      '';
    const deviceId = req?.headers?.['x-device-id'] || '';
    return this.usersService.update(
      actorId,
      id,
      {
        username: updateUserDto.username,
        email: updateUserDto.email,
        passwordHash: updateUserDto.password,
        roleId: updateUserDto.roleId,
      },
      ipAddress,
      deviceId,
    );
  }

  @RequirePermissions('user.deactivate')
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Deactivate a user profile lifecycle state (Admin Restricted)',
  })
  @ApiResponse({
    status: 200,
    description: 'User profile deactivated successfully',
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  async deactivate(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const actorId = req?.user?.sub || null;
    const ipAddress =
      req?.ip ||
      req?.headers?.['x-forwarded-for'] ||
      req?.connection?.remoteAddress ||
      '';
    const deviceId = req?.headers?.['x-device-id'] || '';
    return this.usersService.deactivate(actorId, id, ipAddress, deviceId);
  }

  @RequirePermissions('user.activate')
  @Post(':id/activate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reactivate a deactivated user profile (Admin Restricted)',
  })
  @ApiResponse({
    status: 200,
    description: 'User profile reactivated successfully',
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  async reactivate(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const actorId = req?.user?.sub || null;
    const ipAddress =
      req?.ip ||
      req?.headers?.['x-forwarded-for'] ||
      req?.connection?.remoteAddress ||
      '';
    const deviceId = req?.headers?.['x-device-id'] || '';
    return this.usersService.reactivate(actorId, id, ipAddress, deviceId);
  }

  @RequirePermissions('user.deactivate')
  @Patch(':id/deactivate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Deactivate a user profile lifecycle state (Admin Restricted) [Legacy PATCH Alias]',
  })
  async deactivatePatch(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.deactivate(req, id);
  }

  @RequirePermissions('user.activate')
  @Patch(':id/reactivate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Reactivate a deactivated user profile (Admin Restricted) [Legacy PATCH Alias]',
  })
  async reactivatePatch(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.reactivate(req, id);
  }
}
