import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { BackupService } from './backup.service';
import { AuditService } from '../audit/audit.service';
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

export class TriggerBackupDto {
  @ApiProperty({
    example: 'weekly',
    description:
      'The snapshot backup interval type (hourly, daily, weekly, monthly)',
    required: false,
    default: 'weekly',
  })
  @IsOptional()
  @IsString()
  type?: 'hourly' | 'daily' | 'weekly' | 'monthly';
}

export class RestoreBackupDto {
  @ApiProperty({
    example: 'full_weekly_2026-06-13T16-21-57.enc',
    description: 'The target filename of the backup snapshot to roll back to',
  })
  @IsNotEmpty()
  @IsString()
  filename: string;

  @ApiProperty({
    example: 'full',
    description:
      'The restore mode: full (clear and restore all tables) or partial (restore configs/meta only)',
    required: false,
    default: 'full',
  })
  @IsOptional()
  @IsString()
  mode?: 'full' | 'partial';
}

@ApiTags('Database Backup & Restore Telemetry')
@ApiBearerAuth()
@Roles('Administrator')
@Controller('backup')
export class BackupController {
  constructor(
    private readonly backupService: BackupService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  @ApiOperation({
    summary:
      'Retrieve backup catalogs listing of all available SQL and JSON snapshot archives (Admin Only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns a list of backup archives',
  })
  async listBackups() {
    return this.backupService.listAvailableBackups();
  }

  @Post('create')
  @ApiOperation({
    summary:
      'Trigger immediate incremental or full snapshot database backup generation (Admin Only)',
  })
  @ApiResponse({
    status: 201,
    description: 'Database backup file successfully generated',
  })
  async createBackup(@Req() req: any, @Body() body: TriggerBackupDto) {
    const actorId = req?.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    const type = body.type || 'weekly';
    const result = await this.backupService.triggerManualBackup(type);

    const ipAddress =
      req?.ip ||
      req?.headers?.['x-forwarded-for'] ||
      req?.connection?.remoteAddress ||
      '';
    const deviceId = req?.headers?.['x-device-id'] || '';

    await this.auditService.logEvent(
      'BACKUP_CREATED',
      actorId,
      { filename: result.filename, type },
      `Manual system backup (${type}) triggered by administrator.`,
      ipAddress,
      deviceId,
    );

    return result;
  }

  @Post('restore')
  @ApiOperation({
    summary:
      'Roll back database dynamic tables and configurations to a selected snapshot (Admin Only)',
  })
  @ApiResponse({
    status: 201,
    description: 'Database restore successfully completed',
  })
  @ApiResponse({
    status: 400,
    description: 'Database restore failed due to schema/file error',
  })
  @ApiResponse({ status: 404, description: 'Selected backup file not found' })
  async restoreBackup(@Req() req: any, @Body() body: RestoreBackupDto) {
    const actorId = req?.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    const mode = body.mode || 'full';
    const result = await this.backupService.restoreBackup(
      body.filename,
      actorId,
      mode,
    );

    const ipAddress =
      req?.ip ||
      req?.headers?.['x-forwarded-for'] ||
      req?.connection?.remoteAddress ||
      '';
    const deviceId = req?.headers?.['x-device-id'] || '';

    await this.auditService.logEvent(
      'DATABASE_RESTORED',
      actorId,
      {
        filename: body.filename,
        mode,
        platform: process.platform,
        arch: process.arch,
        nodeVersion: process.version,
      },
      `Database restore executed for snapshot "${body.filename}" in mode "${mode}". State rolled back.`,
      ipAddress,
      deviceId,
    );

    return result;
  }

  // Legacy compatibility
  @RequirePermissions('backup.create')
  @Post('trigger')
  @ApiOperation({ summary: 'Trigger manual database backup (Legacy)' })
  async triggerLegacy(
    @Query('type') type?: 'hourly' | 'daily' | 'weekly' | 'monthly',
  ) {
    return this.backupService.triggerManualBackup(type || 'weekly');
  }
}
