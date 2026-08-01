import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Req,
  ForbiddenException,
} from '@nestjs/common';
import { RouterService } from './router.service';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';

@Controller('router')
export class RouterController {
  constructor(private readonly routerService: RouterService) {}

  @Get('assignments')
  async getAssignments() {
    return this.routerService.getAssignments();
  }

  @Get('pending')
  async getPendingRequests() {
    return this.routerService.getPendingRequests();
  }

  @RequirePermissions('config.edit')
  @Post('assign/:id')
  async assign(
    @Param('id') id: string,
    @Body() body: { type: 'theatre' | 'emergency' },
    @Req() req: any,
  ) {
    const user = req.user;
    return this.routerService.assignRequest(id, body.type, user?.sub);
  }

  @RequirePermissions('config.edit')
  @Post('override/:id')
  async override(
    @Param('id') id: string,
    @Body()
    body: { type: 'theatre' | 'emergency'; staffId: string; reason: string },
    @Req() req: any,
  ) {
    const user = req.user;
    if (!user || !user.sub) {
      throw new ForbiddenException('Supervisor details not found in token');
    }
    return this.routerService.manualOverride(
      id,
      body.type,
      body.staffId,
      user.sub,
      body.reason,
    );
  }
}
