import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ForbiddenException,
  Inject,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppLogger } from '../../logger/app-logger.service';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AuditService } from '../../audit/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import Redis from 'ioredis';

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly logger: AppLogger,
    private readonly auditService: AuditService,
    private readonly prisma: PrismaService,
    @Inject('REDIS_CLIENT') private readonly redis: Redis,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;
    const ipAddress =
      request.ip ||
      request.headers?.['x-forwarded-for'] ||
      request.connection?.remoteAddress ||
      '';
    const deviceId = request.headers?.['x-device-id'] || '';

    if (!user || (!user.userId && !user.sub)) {
      throw new ForbiddenException('Access denied: Missing user context');
    }

    const userId = user.userId || user.sub;
    const directRole = user.role || user.roleName || (Array.isArray(user.roles) ? user.roles[0] : null);
    if (directRole && (directRole.toUpperCase() === 'ADMINISTRATOR' || directRole.toUpperCase() === 'SYSTEM_ADMINISTRATOR')) {
      return true;
    }

    let userPermissions: string[] = user.permissions || [];

    if ((!userPermissions || userPermissions.length === 0) && userId) {
      const redisKey = `permissions:${userId}`;
      try {
        // 1. Try to get permissions from Redis cache
        const cachedPermissions = this.redis
          ? await this.redis.get(redisKey)
          : null;

        if (cachedPermissions) {
          userPermissions = JSON.parse(cachedPermissions);
        } else if (this.prisma && this.prisma.user) {
          // 2. Cache miss, fetch from DB
          const dbUser = await this.prisma.user.findUnique({
            where: { id: userId },
            include: {
              role: {
                include: {
                  rolePermissions: {
                    include: { permission: true },
                  },
                },
              },
            },
          });

          if (dbUser && dbUser.role) {
            const dbRoleName = dbUser.role.name?.toUpperCase();
            if (dbRoleName === 'ADMINISTRATOR' || dbRoleName === 'SYSTEM_ADMINISTRATOR') {
              return true;
            }
            if (dbUser.role.rolePermissions) {
              userPermissions = dbUser.role.rolePermissions.map(
                (rp) => rp.permission.code,
              );
              // Cache for 15 minutes
              if (this.redis) {
                await this.redis.set(
                  redisKey,
                  JSON.stringify(userPermissions),
                  'EX',
                  900,
                );
              }
            }
          }
        }
      } catch (err) {
        this.logger.error(
          `Error loading permissions for user ${userId}: ${err.message}`,
          err.stack,
          'PermissionGuard',
        );
      }
    }

    // Attach to user object for downstream use if needed, but we rely on the DB/Redis source of truth here.
    user.permissions = userPermissions;

    if (!userPermissions || userPermissions.length === 0) {
      this.logger.security(
        `PERMISSION_VIOLATION: Access denied. Missing permission context claims.`,
        'PermissionGuard',
        {
          userId,
          requiredPermissions,
          userPermissions,
          ipAddress,
          deviceId,
        },
      );

      this.auditService
        .logEvent(
          'PERMISSION_VIOLATION',
          userId,
          { requiredPermissions, userPermissions: null },
          'Access denied: Missing permissions context',
          ipAddress,
          deviceId,
        )
        .catch((err) => {
          this.logger.error(
            `Failed to log PERMISSION_VIOLATION to DB: ${err.message}`,
            err.stack,
            'PermissionGuard',
          );
        });

      throw new ForbiddenException(
        'Access denied: Missing permissions context',
      );
    }

    const hasPermission = requiredPermissions.every((reqPerm) => {
      const normalizedReq = reqPerm.toLowerCase();
      return userPermissions.some((userPerm) => {
        const normalizedUser = userPerm.toLowerCase();
        if (normalizedUser === normalizedReq) return true;
        if (normalizedUser === normalizedReq.replace(':', '.')) return true;
        if (normalizedUser === normalizedReq.replace('.', ':')) return true;
        if (normalizedUser.endsWith('.*') && normalizedReq.startsWith(normalizedUser.slice(0, -2))) return true;
        return false;
      });
    });

    if (!hasPermission) {
      this.logger.security(
        `PERMISSION_VIOLATION: Access denied. User lacks required permissions.`,
        'PermissionGuard',
        {
          userId,
          requiredPermissions,
          userPermissions,
          ipAddress,
          deviceId,
        },
      );

      this.auditService
        .logEvent(
          'PERMISSION_VIOLATION',
          userId,
          { requiredPermissions, userPermissions },
          'Access denied: Insufficient permissions',
          ipAddress,
          deviceId,
        )
        .catch((err) => {
          this.logger.error(
            `Failed to log PERMISSION_VIOLATION to DB: ${err.message}`,
            err.stack,
            'PermissionGuard',
          );
        });

      throw new ForbiddenException('Access denied: Insufficient permissions');
    }

    return true;
  }
}
