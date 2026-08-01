import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '../../config/config.service';

@Injectable()
export class MaintenanceModeGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    if (!request) {
      return true;
    }

    const { method, url } = request;

    // Retrieve active maintenance mode config
    const isMaintenance =
      await this.configService.getBoolean('maintenance_mode');
    if (!isMaintenance) {
      return true;
    }

    // GET, HEAD, and OPTIONS requests are read-only and always permitted
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return true;
    }

    // Auth, Config, and Upgrade/Migration routes bypass the lock so admins can manage the state
    const bypassPatterns = [
      /\/api\/v[0-9]+\/auth/,
      /\/api\/v[0-9]+\/config/,
      /\/api\/v[0-9]+\/upgrade/,
      /\/api\/v[0-9]+\/migration/,
    ];

    if (bypassPatterns.some((pattern) => pattern.test(url))) {
      return true;
    }

    throw new ServiceUnavailableException('503 System Under Maintenance');
  }
}
