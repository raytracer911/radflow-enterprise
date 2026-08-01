import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { AppLogger } from '../../logger/app-logger.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private jwtService: JwtService,
    private reflector: Reflector,
    private prisma: PrismaService,
    private logger: AppLogger,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: any }>();
    if (request.user) {
      return true;
    }
    const token = this.extractTokenFromHeader(request);
    const ipAddress =
      request.ip ||
      request.headers['x-forwarded-for'] ||
      request.connection?.remoteAddress ||
      '';
    const deviceId = request.headers['x-device-id'] || '';

    if (!token) {
      throw new UnauthorizedException('Authentication token required');
    }
    try {
      const payload = await this.jwtService.verifyAsync(token, {
        secret: process.env.JWT_SECRET || 'fallback-secret-key-12345',
      });

      if (payload.sessionId) {
        const sessionActive = await this.prisma.refreshToken.findUnique({
          where: { id: payload.sessionId },
        });
        if (!sessionActive) {
          throw new UnauthorizedException('Session has been invalidated');
        }
      }

      request['user'] = payload;
    } catch (err) {
      this.logger.security(
        `SUSPICIOUS_ACTIVITY_ALERT: Token verification failed: ${err.message}`,
        'AuthGuard',
        {
          ipAddress,
          deviceId,
          tokenSlice: token.substring(0, 15) + '...',
          error: err.message,
        },
      );
      if (err instanceof UnauthorizedException) {
        throw err;
      }
      throw new UnauthorizedException(
        'Invalid or expired authentication token',
      );
    }
    return true;
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
