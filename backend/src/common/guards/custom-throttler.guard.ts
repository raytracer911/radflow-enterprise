import { Injectable, ExecutionContext } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../../auth/decorators/public.decorator';

@Injectable()
export class CustomThrottlerGuard extends ThrottlerGuard {
  constructor(
    options: any,
    storageService: any,
    protected readonly reflector: Reflector,
  ) {
    super(options, storageService, reflector);
    (this as any).reflector = reflector;
  }

  protected getReflector(): Reflector {
    return this.reflector || (this as any).reflector;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const reflector = this.getReflector();
    const isPublic = reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context.switchToHttp().getRequest();
    const isAuthRoute =
      request &&
      request.url &&
      typeof request.url === 'string' &&
      request.url.includes('/auth');

    // Choose the target throttler name based on public/authenticated route status
    let targetThrottlerName = isPublic ? 'public' : 'authenticated';
    if (isAuthRoute) {
      targetThrottlerName = isPublic ? 'auth_public' : 'auth_authenticated';
    }

    // Retrieve throttlers from options (supporting both array and object structures)
    const optionsArray = Array.isArray(this.options)
      ? this.options
      : (this.options as any).throttlers || [];

    let targetThrottler = optionsArray.find(
      (t: any) => t.name === targetThrottlerName,
    );
    if (!targetThrottler && isAuthRoute) {
      targetThrottler = optionsArray.find(
        (t: any) => t.name === (isPublic ? 'public' : 'authenticated'),
      );
    }

    if (targetThrottler) {
      // Temporarily override ThrottlerGuard's internal list of active throttlers
      const originalOptions = this.options;
      if (Array.isArray(this.options)) {
        (this as any).options = [targetThrottler];
      } else {
        (this as any).options = {
          ...originalOptions,
          throttlers: [targetThrottler],
        };
      }
      try {
        return await super.canActivate(context);
      } catch (err: any) {
        if (err?.constructor?.name === 'ThrottlerException' || err?.status === 429) {
          throw err;
        }
        console.warn(
          `[Throttler Fallback] Throttler storage exception. Bypassing rate limit:`,
          err.message || err,
        );
        return true;
      } finally {
        (this as any).options = originalOptions;
      }
    }

    try {
      return await super.canActivate(context);
    } catch (err: any) {
      if (err?.constructor?.name === 'ThrottlerException' || err?.status === 429) {
        throw err;
      }
      console.warn(
        `[Throttler Fallback] Throttler storage exception. Bypassing rate limit:`,
        err.message || err,
      );
      return true;
    }
  }
}
