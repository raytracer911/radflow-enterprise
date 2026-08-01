import {
  Injectable,
  NestMiddleware,
  UnauthorizedException,
} from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AuthMiddleware implements NestMiddleware {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async use(req: Request & { user?: any }, res: Response, next: NextFunction) {
    const path = req.path;

    // Direct check for public endpoints to bypass verification
    if (this.isPublicPath(path)) {
      // If a token is provided anyway, try to parse it but don't reject if missing/invalid
      const authHeader = req.headers.authorization;
      if (authHeader) {
        const [type, token] = authHeader.split(' ');
        if (type === 'Bearer' && token) {
          try {
            const payload = await this.jwtService.verifyAsync(token, {
              secret: process.env.JWT_SECRET || 'fallback-secret-key-12345',
            });
            req.user = payload;
          } catch (e) {
            // Ignore token verification errors for public endpoints
          }
        }
      }
      return next();
    }

    const authHeader = req.headers.authorization;
    if (!authHeader) {
      throw new UnauthorizedException('Authentication token required');
    }

    const [type, token] = authHeader.split(' ');
    if (type !== 'Bearer' || !token) {
      throw new UnauthorizedException(
        'Invalid or expired authentication token',
      );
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

      req.user = payload;
      next();
    } catch (err: any) {
      if (err instanceof UnauthorizedException) {
        throw err;
      }
      throw new UnauthorizedException(
        'Invalid or expired authentication token',
      );
    }
  }

  private isPublicPath(path: string): boolean {
    const normalizedPath = path.replace(/\/$/, ''); // strip trailing slash
    const publicPaths = [
      '/api/v1/auth/login',
      '/api/v1/auth/register',
      '/api/v1/auth/forgot-password',
      '/api/v1/auth/reset-password',
      '/api/v1/health',
      '/api/v1/integrations/hl7/raw',
      '/api/v1',
      '',
    ];

    if (publicPaths.includes(normalizedPath)) {
      return true;
    }

    if (normalizedPath.startsWith('/api/v1/docs')) {
      return true;
    }

    return false;
  }
}
