import {
  Controller,
  Post,
  Body,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { DrSimulatorService } from './dr-simulator.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiProperty,
} from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsIn } from 'class-validator';
import { AuditService } from '../audit/audit.service';

export class SimulateFailoverDto {
  @ApiProperty({
    example: 'SERVER_FAILURE',
    description: 'The target disaster profile type to simulate failover for',
    enum: [
      'SERVER_FAILURE',
      'DATABASE_FAILURE',
      'STORAGE_FAILURE',
      'NETWORK_FAILURE',
    ],
  })
  @IsNotEmpty()
  @IsString()
  @IsIn([
    'SERVER_FAILURE',
    'DATABASE_FAILURE',
    'STORAGE_FAILURE',
    'NETWORK_FAILURE',
  ])
  failoverType:
    | 'SERVER_FAILURE'
    | 'DATABASE_FAILURE'
    | 'STORAGE_FAILURE'
    | 'NETWORK_FAILURE';
}

@ApiTags('Disaster Recovery Failover Simulation')
@ApiBearerAuth()
@Controller('admin/dr')
export class DrSimulatorController {
  constructor(
    private readonly drSimulatorService: DrSimulatorService,
    private readonly auditService: AuditService,
  ) {}

  @Post('simulate-failover')
  @ApiOperation({
    summary: 'Simulate DR failover for specific disaster profiles (Admin Only)',
  })
  @ApiResponse({
    status: 201,
    description: 'Disaster recovery failover simulation completed',
  })
  @ApiResponse({ status: 400, description: 'Invalid failover type provided' })
  async simulateFailover(@Req() req: any, @Body() body: SimulateFailoverDto) {
    const actorId = req?.user?.sub;
    if (!actorId) throw new UnauthorizedException('Authentication required');

    const result = await this.drSimulatorService.simulateFailover(
      body.failoverType,
    );

    const ipAddress =
      req?.ip ||
      req?.headers?.['x-forwarded-for'] ||
      req?.connection?.remoteAddress ||
      '';
    const deviceId = req?.headers?.['x-device-id'] || '';

    await this.auditService.logEvent(
      'DR_FAILOVER_SIMULATION_TRIGGERED',
      actorId,
      { failoverType: body.failoverType, result },
      `DR failover simulation for profile '${body.failoverType}' executed by administrator.`,
      ipAddress,
      deviceId,
    );

    return result;
  }
}
