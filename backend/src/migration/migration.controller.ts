import {
  Controller,
  Get,
  Post,
  Body,
  Req,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { MigrationService } from './migration.service';
import { PreUpgradeValidatorService } from './pre-upgrade-validator.service';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiProperty,
} from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class RunMigrationDto {
  @ApiProperty({
    example: 'v1.5',
    description: 'The version tag to migrate to',
  })
  @IsNotEmpty()
  @IsString()
  version: string;
}

@ApiTags('System Migration & Upgrade Controls')
@ApiBearerAuth()
@Controller('upgrade')
export class MigrationController {
  constructor(
    private readonly migrationService: MigrationService,
    private readonly preUpgradeValidator: PreUpgradeValidatorService,
  ) {}

  @RequirePermissions('config.edit')
  @Get('history')
  @ApiOperation({ summary: 'Retrieve migration logs history (Admin Only)' })
  async getHistory() {
    return this.migrationService.getMigrationHistory();
  }

  @RequirePermissions('config.edit')
  @Post('pre-check')
  @ApiOperation({
    summary: 'Run system environmental pre-upgrade health checks (Admin Only)',
  })
  async preCheck() {
    return this.preUpgradeValidator.runPreUpgradeChecks();
  }

  @RequirePermissions('config.edit')
  @Post('export')
  @ApiOperation({
    summary:
      'Trigger programmatic offline physical state JSON file exports (Admin Only)',
  })
  async triggerExport() {
    return this.preUpgradeValidator.runSystemStateExport();
  }

  @RequirePermissions('config.edit')
  @Post('run')
  @ApiOperation({
    summary:
      'Initialize and execute pre-upgrade gates, full offline backup exports, and sequential migration scripts (Admin Only)',
  })
  async runUpgrade(@Req() req: any, @Body() body: RunMigrationDto) {
    const actorId = req?.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');

    // 1. Run Pre-upgrade Environmental Gates
    const preCheckResult = await this.preUpgradeValidator.runPreUpgradeChecks();
    if (!preCheckResult.canUpgrade) {
      throw new BadRequestException(
        'Pre-upgrade health checks failed. Check DB latency, disk capacity, and verify that a secure backup has been verified within the last 60 minutes.',
      );
    }

    // 2. Complete Physical System Exports
    await this.preUpgradeValidator.runSystemStateExport();

    // 3. Execute Three-Script Migration
    const ipAddress =
      req?.ip ||
      req?.headers?.['x-forwarded-for'] ||
      req?.connection?.remoteAddress ||
      '';
    const deviceId = req?.headers?.['x-device-id'] || '';

    return this.migrationService.executeMigration(
      body.version,
      actorId,
      ipAddress,
      deviceId,
    );
  }

  @RequirePermissions('config.edit')
  @Post('simulate-rollback')
  @ApiOperation({
    summary: 'Simulate a multi-tier system rollback (Admin Only)',
  })
  async simulateRollback(@Req() req: any) {
    const actorId = req?.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');
    const ipAddress =
      req?.ip ||
      req?.headers?.['x-forwarded-for'] ||
      req?.connection?.remoteAddress ||
      '';
    const deviceId = req?.headers?.['x-device-id'] || '';

    return this.migrationService.simulateRollbackRun(
      actorId,
      ipAddress,
      deviceId,
    );
  }
}
