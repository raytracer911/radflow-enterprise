import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { AppLogger } from '../../logger/app-logger.service';
import { PrismaService } from '../../prisma/prisma.service';
import { performance } from 'perf_hooks';

@Injectable()
export class PerformanceTelemetryInterceptor implements NestInterceptor {
  constructor(
    private readonly logger: AppLogger,
    private readonly prisma?: PrismaService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const http = context.switchToHttp();
    const request = http.getRequest();
    if (!request) {
      return next.handle();
    }

    const url = request.url || '';
    const method = request.method || '';
    const startTime = performance.now();

    return next.handle().pipe(
      tap(() => {
        const duration = performance.now() - startTime;

        let threshold = 500; // default Core API target
        let category = 'Core API';

        if (url.includes('/notifications') || url.includes('/emergency')) {
          threshold = 5000;
          category = 'Emergency Notifications';
        } else if (url.includes('/assignments') || url.includes('/router')) {
          threshold = 2000;
          category = 'Assignment Processing';
        } else if (url.includes('/analytics') || url.includes('/reports')) {
          threshold = 2000;
          category = 'Dashboard';
        }

        if (duration > threshold) {
          this.logger.warn(
            `[SLA BREACH] ${category} SLA breached: ${method} ${url} took ${duration.toFixed(3)}ms (Threshold: ${threshold}ms)`,
            'PerformanceTelemetry',
          );

          if (this.prisma && this.prisma.systemHealthLog) {
            this.prisma.systemHealthLog
              .create({
                data: {
                  serviceName: 'ApiService',
                  status: 'Unhealthy',
                  details: {
                    category,
                    method,
                    url,
                    durationMs: parseFloat(duration.toFixed(3)),
                    thresholdMs: threshold,
                    reason: 'SLA Breach detected.',
                  },
                },
              })
              .catch((err) => {
                this.logger.error(
                  `Failed to write SLA breach to SystemHealthLog: ${err.message}`,
                  err.stack,
                );
              });
          }
        }
      }),
    );
  }
}
