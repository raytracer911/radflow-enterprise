import { ExecutionContext, CallHandler } from '@nestjs/common';
import { of } from 'rxjs';
import { PerformanceTelemetryInterceptor } from './performance-telemetry.interceptor';
import { AppLogger } from '../../logger/app-logger.service';
import { performance } from 'perf_hooks';

describe('PerformanceTelemetryInterceptor', () => {
  let interceptor: PerformanceTelemetryInterceptor;
  let mockLogger: jest.Mocked<AppLogger>;

  beforeEach(() => {
    mockLogger = {
      warn: jest.fn(),
      log: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
      verbose: jest.fn(),
    } as any;

    interceptor = new PerformanceTelemetryInterceptor(mockLogger);
  });

  const createMockContext = (
    url: string,
    method: string = 'GET',
  ): ExecutionContext => {
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          url,
          method,
        }),
      }),
    } as any;
  };

  it('should not log warning if dashboard request resolves under 2 seconds', (done) => {
    const context = createMockContext('/api/v1/analytics/dashboard');
    const next: CallHandler = {
      handle: () => of({ success: true }),
    };

    interceptor.intercept(context, next).subscribe({
      next: () => {
        expect(mockLogger.warn).not.toHaveBeenCalled();
      },
      complete: () => done(),
    });
  });

  it('should log warning if dashboard request breaches 2 seconds SLA threshold', (done) => {
    const context = createMockContext('/api/v1/analytics/dashboard');
    const next: CallHandler = {
      handle: () => of({ success: true }),
    };

    const originalNow = performance.now;
    let tick = 0;
    performance.now = jest.fn().mockImplementation(() => {
      tick += 2500; // Increment by 2.5s on each call to simulate time elapsed
      return tick;
    });

    interceptor.intercept(context, next).subscribe({
      next: () => {
        expect(mockLogger.warn).toHaveBeenCalledWith(
          expect.stringContaining(
            '[SLA BREACH] Dashboard SLA breached: GET /api/v1/analytics/dashboard took',
          ),
          'PerformanceTelemetry',
        );
        performance.now = originalNow;
      },
      complete: () => done(),
    });
  });

  it('should log warning if emergency notifications request breaches 5 seconds SLA threshold', (done) => {
    const context = createMockContext('/api/v1/notifications/list', 'GET');
    const next: CallHandler = {
      handle: () => of({ success: true }),
    };

    const originalNow = performance.now;
    let tick = 0;
    performance.now = jest.fn().mockImplementation(() => {
      tick += 6000; // 6s elapsed
      return tick;
    });

    interceptor.intercept(context, next).subscribe({
      next: () => {
        expect(mockLogger.warn).toHaveBeenCalledWith(
          expect.stringContaining(
            '[SLA BREACH] Emergency Notifications SLA breached: GET /api/v1/notifications/list took',
          ),
          'PerformanceTelemetry',
        );
        performance.now = originalNow;
      },
      complete: () => done(),
    });
  });

  it('should log warning if Core API request breaches 500 ms SLA threshold', (done) => {
    const context = createMockContext('/api/v1/users/profile');
    const next: CallHandler = {
      handle: () => of({ success: true }),
    };

    const originalNow = performance.now;
    let tick = 0;
    performance.now = jest.fn().mockImplementation(() => {
      tick += 600; // 600ms elapsed
      return tick;
    });

    interceptor.intercept(context, next).subscribe({
      next: () => {
        expect(mockLogger.warn).toHaveBeenCalledWith(
          expect.stringContaining(
            '[SLA BREACH] Core API SLA breached: GET /api/v1/users/profile took',
          ),
          'PerformanceTelemetry',
        );
        performance.now = originalNow;
      },
      complete: () => done(),
    });
  });
});
