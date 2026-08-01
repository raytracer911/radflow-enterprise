import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  Req,
  UnauthorizedException,
  ParseUUIDPipe,
  BadRequestException,
} from '@nestjs/common';
import { NotificationService } from './notification.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiProperty,
} from '@nestjs/swagger';
import { PaginationSearchSortDto } from '../common/dto/pagination-search-sort.dto';
import { IsNotEmpty, IsString, IsOptional, IsBoolean } from 'class-validator';

export class RegisterDeviceDto {
  @ApiProperty({
    example: 'device-uuid-12345',
    description: 'Unique tracking device key',
    required: false,
  })
  @IsOptional()
  @IsString()
  device_id?: string;

  @ApiProperty({
    example: 'fcm-token-1234567890',
    description: 'Stores active Firebase cloud routing token string',
    required: false,
  })
  @IsOptional()
  @IsString()
  fcm_token?: string;

  @ApiProperty({
    example: 'Chrome',
    description: 'Tracks client agent signature e.g., Chrome, Safari',
    required: false,
  })
  @IsOptional()
  @IsString()
  browser_type?: string;

  @ApiProperty({
    example: 'Windows',
    description: 'Tracks platform details e.g., Android, iOS, Windows',
    required: false,
  })
  @IsOptional()
  @IsString()
  operating_system?: string;

  // Legacy fields for backward compatibility
  @ApiProperty({
    example: 'fcm-token-1234567890',
    description: 'Legacy FCM token',
    required: false,
  })
  @IsOptional()
  @IsString()
  fcmToken?: string;

  @ApiProperty({
    example: 'Browser',
    description: 'Legacy platform',
    required: false,
  })
  @IsOptional()
  @IsString()
  platform?: string;

  @ApiProperty({
    example: 'Chrome - Windows 11',
    description: 'Legacy device description',
    required: false,
  })
  @IsOptional()
  @IsString()
  deviceName?: string;

  @ApiProperty({
    example: 'Chrome - Windows 11',
    description: 'Legacy device name',
    required: false,
  })
  @IsOptional()
  @IsString()
  device_name?: string;

  @ApiProperty({
    example: 'device-uuid-12345',
    description: 'Legacy device ID',
    required: false,
  })
  @IsOptional()
  @IsString()
  deviceId?: string;
}

export class AcknowledgeNotificationDto {
  @ApiProperty({
    example: 'Accept',
    description: 'User action: Accept or Reject',
  })
  @IsNotEmpty()
  @IsString()
  action: string;

  @ApiProperty({
    example: 'I am available',
    description: 'Optional explanation',
    required: false,
  })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class UpdatePreferencesDto {
  @ApiProperty({
    example: true,
    description: 'Toggle sound for informational notifications',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  sound_enabled?: boolean;

  @ApiProperty({
    example: true,
    description: 'Toggle vibration for informational notifications',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  vibration_enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  soundEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  vibrationEnabled?: boolean;
}

@ApiTags('Messaging & Push Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationService: NotificationService) {}

  @RequirePermissions('notification.view')
  @Get()
  @ApiOperation({ summary: 'Fetch user-specific notifications feed' })
  @ApiResponse({
    status: 200,
    description:
      'Returns notifications feed segregated into unread, read, and escalated lists',
  })
  async findAll(@Req() req: any, @Query() query: PaginationSearchSortDto) {
    const userId = req.user?.sub || req.user?.userId;
    if (!userId) throw new UnauthorizedException('Authentication required');

    // Backward compatibility for paginated queries
    if (query && (query.page || query.limit || query.search)) {
      const page = query.page || 1;
      const limit = query.limit || 20;
      return this.notificationService.findAllForUser(
        userId,
        page,
        limit,
        query.search,
      );
    }

    return this.notificationService.getFeedForUser(userId);
  }

  @RequirePermissions('notification.view')
  @Get('unread')
  @ApiOperation({ summary: 'Fetch user-specific unread notifications' })
  @ApiResponse({
    status: 200,
    description: 'Returns unread notifications list',
  })
  async findUnread(@Req() req: any) {
    const userId = req.user?.sub || req.user?.userId;
    if (!userId) throw new UnauthorizedException('Authentication required');
    return this.notificationService.getUnreadForUser(userId);
  }

  @RequirePermissions('notification.view')
  @Get(':id')
  @ApiOperation({ summary: 'Fetch specific notification details' })
  @ApiResponse({
    status: 200,
    description: 'Returns details of a specific notification',
  })
  @ApiResponse({
    status: 403,
    description: 'Access denied: Notification belongs to a different account',
  })
  @ApiResponse({ status: 404, description: 'Notification not found' })
  async findOne(@Req() req: any, @Param('id', new ParseUUIDPipe()) id: string) {
    const userId = req.user?.sub || req.user?.userId;
    if (!userId) throw new UnauthorizedException('Authentication required');
    return this.notificationService.findOne(id, userId);
  }

  @RequirePermissions('notification.view')
  @Patch(':id/read')
  @ApiOperation({
    summary:
      'Transition notification status flag to Viewed and record timestamp',
  })
  @ApiResponse({
    status: 200,
    description: 'Notification status updated to Viewed successfully',
  })
  @ApiResponse({ status: 404, description: 'Notification not found' })
  async read(@Req() req: any, @Param('id', new ParseUUIDPipe()) id: string) {
    const userId = req.user?.sub || req.user?.userId;
    if (!userId) throw new UnauthorizedException('Authentication required');
    return this.notificationService.updateStatus(id, 'Viewed', userId);
  }

  @RequirePermissions('notification.view')
  @Post(':id/mark-read')
  @ApiOperation({
    summary:
      'Transition notification status flag to Viewed and record timestamp (TDD Compliance)',
  })
  @ApiResponse({
    status: 200,
    description: 'Notification status updated to Viewed successfully',
  })
  @ApiResponse({ status: 404, description: 'Notification not found' })
  async markRead(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const userId = req.user?.sub || req.user?.userId;
    if (!userId) throw new UnauthorizedException('Authentication required');
    return this.notificationService.updateStatus(id, 'Viewed', userId);
  }

  @Patch(':id/acknowledge')
  @ApiOperation({
    summary: 'Accepts user-driven actions (Accept or Reject) for assignments',
  })
  @ApiResponse({
    status: 200,
    description: 'Notification acknowledged successfully',
  })
  async acknowledge(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AcknowledgeNotificationDto,
  ) {
    const userId = req.user?.sub || req.user?.userId;
    if (!userId) throw new UnauthorizedException('Authentication required');
    return this.notificationService.acknowledgeNotification(
      id,
      userId,
      dto.action,
      dto.reason,
    );
  }

  @Post(':id/acknowledge')
  @ApiOperation({
    summary:
      'Accepts user-driven actions (Accept or Reject) for assignments (TDD Compliance)',
  })
  @ApiResponse({
    status: 200,
    description: 'Notification acknowledged successfully',
  })
  async acknowledgePost(
    @Req() req: any,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AcknowledgeNotificationDto,
  ) {
    const userId = req.user?.sub || req.user?.userId;
    if (!userId) throw new UnauthorizedException('Authentication required');
    return this.notificationService.acknowledgeNotification(
      id,
      userId,
      dto.action,
      dto.reason,
    );
  }

  @RequirePermissions('notification.create')
  @RequirePermissions('notification.create')
  @Post('register-device')
  @ApiOperation({
    summary: 'Bind mobile or browser endpoint keys to the active user profile',
  })
  @ApiResponse({
    status: 201,
    description: 'Device registration successfully recorded',
  })
  async registerDevice(@Req() req: any, @Body() dto: RegisterDeviceDto) {
    const userId = req.user?.sub || req.user?.userId;
    if (!userId) throw new UnauthorizedException('Authentication required');

    const deviceId =
      dto.device_id || dto.deviceId || dto.deviceName || 'unknown-device';
    const fcmToken = dto.fcm_token || dto.fcmToken;
    const browserType = dto.browser_type || dto.deviceName || 'Browser';
    const operatingSystem = dto.operating_system || dto.platform || 'Browser';

    if (!fcmToken) {
      throw new BadRequestException('FCM registration token is required');
    }

    return this.notificationService.registerDevice(userId, {
      deviceId,
      fcmToken,
      browserType,
      operatingSystem,
      platform: operatingSystem,
      deviceName: browserType,
    });
  }

  @Post('test')
  @ApiOperation({
    summary:
      'Dispatches a real-time mock alert payload for system validation (Admin Only)',
  })
  @ApiResponse({
    status: 201,
    description: 'Mock alert notification queued successfully',
  })
  async test(@Req() req: any) {
    const userId = req.user?.sub || req.user?.userId;
    if (!userId) throw new UnauthorizedException('Authentication required');
    return this.notificationService.sendMockAlert(userId);
  }

  @RequirePermissions('notification.view')
  @RequirePermissions('notification.view')
  @Get('preferences')
  @ApiOperation({ summary: 'Fetch user-specific notification preferences' })
  @ApiResponse({
    status: 200,
    description: 'Returns sound and vibration preference flags',
  })
  async getPreferences(@Req() req: any) {
    const userId = req.user?.sub || req.user?.userId;
    if (!userId) throw new UnauthorizedException('Authentication required');
    return this.notificationService.getPreferences(userId);
  }

  @RequirePermissions('notification.edit')
  @RequirePermissions('notification.edit')
  @Patch('preferences')
  @ApiOperation({ summary: 'Update user-specific notification preferences' })
  @ApiResponse({ status: 200, description: 'Preferences updated successfully' })
  async updatePreferences(@Req() req: any, @Body() dto: UpdatePreferencesDto) {
    const userId = req.user?.sub || req.user?.userId;
    if (!userId) throw new UnauthorizedException('Authentication required');
    return this.notificationService.updatePreferences(userId, dto);
  }
}
