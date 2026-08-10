import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { EquipmentService } from './equipment.service';
import { CreateEquipmentDto, UpdateEquipmentDto } from './equipment.dto';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';

@ApiTags('Machines & Scanners Fleet Management')
@ApiBearerAuth()
@Controller('equipment')
export class EquipmentController {
  constructor(private readonly equipmentService: EquipmentService) {}

  // Readable by any authenticated user: the machine list and its live availability
  // are shown on shared dashboards (e.g. the ER modality board), so every role
  // needs read access. Registering/editing/removing machines stays config.edit.
  @Get()
  @ApiOperation({
    summary: 'Retrieve the inventory of hospital scanners and imaging machines with live availability',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns array of machines and scanners with live operational status',
  })
  async getAll() {
    return this.equipmentService.getAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get details for a specific scanner/machine by ID' })
  async getById(@Param('id') id: string) {
    return this.equipmentService.getById(id);
  }

  @RequirePermissions('config.edit')
  @Post()
  @ApiOperation({
    summary: 'Add a new scanner or machine to hospital fleet (Admin/Supervisor Only)',
  })
  @ApiResponse({ status: 201, description: 'Machine registered successfully' })
  async create(@Req() req: any, @Body() body: CreateEquipmentDto) {
    const actorId = req?.user?.sub || 'admin';
    return this.equipmentService.create(actorId, body);
  }

  @RequirePermissions('config.edit')
  @Patch(':id')
  @ApiOperation({
    summary: 'Update scanner status, location, or telemetry parameters (Admin/Supervisor Only)',
  })
  @ApiResponse({ status: 200, description: 'Machine updated successfully' })
  async update(
    @Req() req: any,
    @Param('id') id: string,
    @Body() body: UpdateEquipmentDto,
  ) {
    const actorId = req?.user?.sub || 'admin';
    return this.equipmentService.update(actorId, id, body);
  }

  @RequirePermissions('config.edit')
  @Delete(':id')
  @ApiOperation({
    summary: 'Decommission and remove scanner/machine from active fleet (Admin/Supervisor Only)',
  })
  @ApiResponse({ status: 200, description: 'Machine decommissioned successfully' })
  async remove(@Req() req: any, @Param('id') id: string) {
    const actorId = req?.user?.sub || 'admin';
    return this.equipmentService.remove(actorId, id);
  }

  @RequirePermissions('config.edit')
  @Post('clear-all')
  @ApiOperation({
    summary: 'Clear all machines and scanners from fleet inventory (Admin/Supervisor Only)',
  })
  @ApiResponse({ status: 200, description: 'All machines cleared successfully' })
  async clearAll(@Req() req: any) {
    const actorId = req?.user?.sub || 'admin';
    return this.equipmentService.clearAll(actorId);
  }
}
