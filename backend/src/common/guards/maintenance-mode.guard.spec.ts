import { Test, TestingModule } from '@nestjs/testing';
import { MaintenanceModeGuard } from './maintenance-mode.guard';
import { ConfigService } from '../../config/config.service';
import { ExecutionContext, ServiceUnavailableException } from '@nestjs/common';

describe('MaintenanceModeGuard', () => {
  let guard: MaintenanceModeGuard;
  let configService: ConfigService;

  const mockConfigService = {
    getBoolean: jest.fn(),
  };

  const createMockContext = (method: string, url: string): ExecutionContext => {
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          method,
          url,
        }),
      }),
    } as unknown as ExecutionContext;
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MaintenanceModeGuard,
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    guard = module.get<MaintenanceModeGuard>(MaintenanceModeGuard);
    configService = module.get<ConfigService>(ConfigService);
  });

  it('should be defined', () => {
    expect(guard).toBeDefined();
  });

  it('should return true if request is undefined/null', async () => {
    const mockContext = {
      switchToHttp: () => ({
        getRequest: () => null,
      }),
    } as unknown as ExecutionContext;

    const result = await guard.canActivate(mockContext);
    expect(result).toBe(true);
  });

  it('should return true if maintenance mode is disabled', async () => {
    mockConfigService.getBoolean.mockResolvedValue(false);
    const mockContext = createMockContext('POST', '/api/v1/assignments');

    const result = await guard.canActivate(mockContext);
    expect(result).toBe(true);
    expect(configService.getBoolean).toHaveBeenCalledWith('maintenance_mode');
  });

  it('should return true for read-only methods when maintenance mode is active', async () => {
    mockConfigService.getBoolean.mockResolvedValue(true);

    const contextGet = createMockContext('GET', '/api/v1/assignments');
    const contextHead = createMockContext('HEAD', '/api/v1/assignments');
    const contextOptions = createMockContext('OPTIONS', '/api/v1/assignments');

    expect(await guard.canActivate(contextGet)).toBe(true);
    expect(await guard.canActivate(contextHead)).toBe(true);
    expect(await guard.canActivate(contextOptions)).toBe(true);
  });

  it('should return true for bypass routes when maintenance mode is active', async () => {
    mockConfigService.getBoolean.mockResolvedValue(true);

    const contextAuth = createMockContext('POST', '/api/v1/auth/login');
    const contextConfig = createMockContext(
      'PATCH',
      '/api/v1/config/maintenance_mode',
    );
    const contextUpgrade = createMockContext('POST', '/api/v1/upgrade/execute');
    const contextMigration = createMockContext('POST', '/api/v1/migration/run');

    expect(await guard.canActivate(contextAuth)).toBe(true);
    expect(await guard.canActivate(contextConfig)).toBe(true);
    expect(await guard.canActivate(contextUpgrade)).toBe(true);
    expect(await guard.canActivate(contextMigration)).toBe(true);
  });

  it('should throw ServiceUnavailableException for write methods on normal routes during maintenance mode', async () => {
    mockConfigService.getBoolean.mockResolvedValue(true);
    const mockContext = createMockContext('POST', '/api/v1/emergency');

    await expect(guard.canActivate(mockContext)).rejects.toThrow(
      new ServiceUnavailableException('503 System Under Maintenance'),
    );
  });
});
