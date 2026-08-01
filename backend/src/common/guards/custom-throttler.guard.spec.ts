import { Test, TestingModule } from '@nestjs/testing';
import { CustomThrottlerGuard } from './custom-throttler.guard';
import { Reflector } from '@nestjs/core';
import { ExecutionContext } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';

describe('CustomThrottlerGuard', () => {
  let guard: CustomThrottlerGuard;
  let reflector: Reflector;

  const mockReflector = {
    getAllAndOverride: jest.fn(),
  };

  const mockThrottlerStorage = {
    increment: jest.fn().mockResolvedValue({ totalHits: 1, timeToBlock: 0 }),
  };

  const mockExecutionContext = {
    getHandler: jest.fn(),
    getClass: jest.fn(),
    switchToHttp: jest.fn().mockReturnValue({
      getRequest: () => ({
        ip: '127.0.0.1',
        headers: {},
      }),
    }),
  } as unknown as ExecutionContext;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        {
          provide: CustomThrottlerGuard,
          useFactory: (ref: Reflector) => {
            const guardInstance = new CustomThrottlerGuard(
              {
                throttlers: [
                  { name: 'public', limit: 10, ttl: 60 },
                  { name: 'authenticated', limit: 5, ttl: 60 },
                ],
              } as any,
              mockThrottlerStorage as any,
              ref,
            );
            return guardInstance;
          },
          inject: [Reflector],
        },
        { provide: Reflector, useValue: mockReflector },
      ],
    }).compile();

    guard = module.get<CustomThrottlerGuard>(CustomThrottlerGuard);
    reflector = module.get<Reflector>(Reflector);
  });

  it('should be defined', () => {
    expect(guard).toBeDefined();
  });

  it('should choose correct throttler name based on public/authenticated route status', async () => {
    // Mock public route status
    mockReflector.getAllAndOverride.mockReturnValue(true);

    const superCanActivateSpy = jest
      .spyOn(
        Object.getPrototypeOf(CustomThrottlerGuard.prototype),
        'canActivate',
      )
      .mockResolvedValue(true);

    const result = await guard.canActivate(mockExecutionContext);

    expect(reflector.getAllAndOverride).toHaveBeenCalled();
    expect(superCanActivateSpy).toHaveBeenCalled();
    expect(result).toBe(true);
  });

  it('should support options as an array', async () => {
    const customGuard = new CustomThrottlerGuard(
      [
        { name: 'public', limit: 10, ttl: 60 },
        { name: 'authenticated', limit: 5, ttl: 60 },
      ] as any,
      mockThrottlerStorage as any,
      reflector,
    );
    mockReflector.getAllAndOverride.mockReturnValue(true);

    const superCanActivateSpy = jest
      .spyOn(
        Object.getPrototypeOf(CustomThrottlerGuard.prototype),
        'canActivate',
      )
      .mockResolvedValue(true);

    const result = await customGuard.canActivate(mockExecutionContext);
    expect(result).toBe(true);
  });

  it('should fall back to super.canActivate if targetThrottler is not found', async () => {
    const customGuard = new CustomThrottlerGuard(
      {
        throttlers: [{ name: 'other', limit: 10, ttl: 60 }],
      } as any,
      mockThrottlerStorage as any,
      reflector,
    );
    mockReflector.getAllAndOverride.mockReturnValue(true);

    const superCanActivateSpy = jest
      .spyOn(
        Object.getPrototypeOf(CustomThrottlerGuard.prototype),
        'canActivate',
      )
      .mockResolvedValue(true);

    const result = await customGuard.canActivate(mockExecutionContext);
    expect(result).toBe(true);
  });

  it('should fall back gracefully to true if super.canActivate throws a storage exception', async () => {
    mockReflector.getAllAndOverride.mockReturnValue(true);

    const superCanActivateSpy = jest
      .spyOn(
        Object.getPrototypeOf(CustomThrottlerGuard.prototype),
        'canActivate',
      )
      .mockRejectedValue(new Error('Redis connection timeout'));

    const consoleWarnSpy = jest
      .spyOn(console, 'warn')
      .mockImplementation(() => {});

    const result = await guard.canActivate(mockExecutionContext);

    expect(superCanActivateSpy).toHaveBeenCalled();
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        '[Throttler Fallback] Throttler storage exception. Bypassing rate limit:',
      ),
      'Redis connection timeout',
    );
    expect(result).toBe(true);

    consoleWarnSpy.mockRestore();
  });
});
