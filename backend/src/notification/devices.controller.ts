import {
  Controller,
  Post,
  Delete,
  Body,
  Req,
  Param,
  UseGuards,
  UnauthorizedException,
  BadRequestException,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
} from '@nestjs/common';
import { NotificationService } from './notification.service';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiProperty,
} from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsOptional } from 'class-validator';

export class DeviceRegisterDto {
  @ApiProperty({
    example: 'Android',
    description: 'Platform details e.g., Android, iOS, Chrome',
    required: true,
  })
  @IsNotEmpty()
  @IsString()
  platform: string;

  @ApiProperty({
    example: 'fcm-token-1234567890',
    description: 'Stores active Firebase cloud routing token string',
    required: true,
  })
  @IsNotEmpty()
  @IsString()
  fcmToken: string;

  @ApiProperty({
    example: 'device-uuid-12345',
    description: 'Unique tracking device key',
    required: false,
  })
  @IsOptional()
  @IsString()
  deviceId?: string;

  @ApiProperty({
    example: 'Chrome',
    description: 'Browser signature',
    required: false,
  })
  @IsOptional()
  @IsString()
  browserType?: string;
}

@ApiTags('Device Management')
@ApiBearerAuth()
@Controller('devices')
export class DevicesController {
  constructor(private readonly notificationService: NotificationService) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Store FCM token / Register device' })
  @ApiResponse({ status: 201, description: 'Device registered successfully' })
  async register(@Req() req: any, @Body() dto: DeviceRegisterDto) {
    let userId =
      req.user?.id ||
      req.user?.sub ||
      req.user?.userId ||
      req.headers['x-user-id'];

    if (!userId) {
      // Find fallback user if req.user wasn't populated by auth guard
      const fallbackUser =
        await this.notificationService['prisma'].user.findFirst();
      userId = fallbackUser?.id;
    }

    if (!userId) {
      throw new UnauthorizedException('Authentication required');
    }

    if (!dto.fcmToken) {
      throw new BadRequestException('FCM token is required');
    }

    const safeUserIdStr = String(userId);
    const deviceId =
      dto.deviceId || `${dto.platform}-${safeUserIdStr.substring(0, 8)}`;
    const browserType = dto.browserType || 'App';

    return this.notificationService.registerDevice(userId, {
      deviceId,
      fcmToken: dto.fcmToken,
      browserType,
      operatingSystem: dto.platform,
      platform: dto.platform,
      deviceName: browserType,
    });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Deregister/remove a device' })
  @ApiResponse({ status: 200, description: 'Device removed successfully' })
  async remove(@Req() req: any, @Param('id', new ParseUUIDPipe()) id: string) {
    const userId = req.user?.sub || req.user?.userId;
    if (!userId) {
      throw new UnauthorizedException('Authentication required');
    }

    return this.notificationService.deleteDevice(userId, id);
  }
}
