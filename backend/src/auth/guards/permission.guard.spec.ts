import { Test, TestingModule } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import { PermissionGuard } from './permission.guard';
import { AppLogger } from '../../logger/app-logger.service';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { PrismaService } from '../../prisma/prisma.service';

describe('PermissionGuard', () => {
  let guard: PermissionGuard;
  let reflector: Reflector;
  let logger: AppLogger;

  const mockReflector = {
    getAllAndOverride: jest.fn(),
  };

  const mockLogger = {
    security: jest.fn(),
    error: jest.fn(),
  };

  const mockAuditService = {
    logEvent: jest.fn().mockResolvedValue({}),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PermissionGuard,
        { provide: Reflector, useValue: mockReflector },
        { provide: AppLogger, useValue: mockLogger },
        { provide: AuditService, useValue: mockAuditService },
        {
          provide: PrismaService,
          useValue: { user: { findUnique: jest.fn() } },
        },
        {
          provide: 'REDIS_CLIENT',
          useValue: {
            get: jest.fn().mockResolvedValue(null),
            set: jest.fn().mockResolvedValue(null),
          },
        },
      ],
    }).compile();

    guard = module.get<PermissionGuard>(PermissionGuard);
    reflector = module.get<Reflector>(Reflector);
    logger = module.get<AppLogger>(AppLogger);
  });

  const createMockContext = (request: any): ExecutionContext => {
    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as any;
  };

  it('should allow access if endpoint is decorated with @Public()', async () => {
    mockReflector.getAllAndOverride.mockImplementation((key) => {
      if (key === 'isPublic') return true;
      return null;
    });

    const context = createMockContext({});
    expect(await guard.canActivate(context)).toBe(true);
  });

  it('should allow access if no required permissions are configured', async () => {
    mockReflector.getAllAndOverride.mockImplementation((key) => {
      if (key === 'isPublic') return false;
      if (key === 'permissions') return null;
      return null;
    });

    const context = createMockContext({});
    expect(await guard.canActivate(context)).toBe(true);
  });

  it('should throw ForbiddenException and log PERMISSION_VIOLATION if user context is missing permissions', async () => {
    mockReflector.getAllAndOverride.mockImplementation((key) => {
      if (key === 'isPublic') return false;
      if (key === 'permissions') return ['approve:leave'];
      return null;
    });

    const request = {
      ip: '127.0.0.1',
      headers: {
        'x-device-id': 'test-device',
      },
      user: {
        userId: 'user-uuid',
      },
    };

    const context = createMockContext(request);

    await expect(guard.canActivate(context)).rejects.toThrow(
      ForbiddenException,
    );
    expect(mockLogger.security).toHaveBeenCalledWith(
      expect.stringContaining('PERMISSION_VIOLATION'),
      'PermissionGuard',
      expect.objectContaining({
        userId: 'user-uuid',
        ipAddress: '127.0.0.1',
        deviceId: 'test-device',
        requiredPermissions: ['approve:leave'],
      }),
    );
  });

  it('should throw ForbiddenException and log PERMISSION_VIOLATION if user lacks required permission', async () => {
    mockReflector.getAllAndOverride.mockImplementation((key) => {
      if (key === 'isPublic') return false;
      if (key === 'permissions') return ['approve:leave'];
      return null;
    });

    const request = {
      ip: '127.0.0.1',
      headers: {
        'x-device-id': 'test-device',
      },
      user: {
        userId: 'user-uuid',
        permissions: ['read:leave'],
      },
    };

    const context = createMockContext(request);

    await expect(guard.canActivate(context)).rejects.toThrow(
      ForbiddenException,
    );
    expect(mockLogger.security).toHaveBeenCalledWith(
      expect.stringContaining('PERMISSION_VIOLATION'),
      'PermissionGuard',
      expect.objectContaining({
        userId: 'user-uuid',
        ipAddress: '127.0.0.1',
        deviceId: 'test-device',
        requiredPermissions: ['approve:leave'],
        userPermissions: ['read:leave'],
      }),
    );
  });

  it('should allow access if user has all required permissions', async () => {
    mockReflector.getAllAndOverride.mockImplementation((key) => {
      if (key === 'isPublic') return false;
      if (key === 'permissions') return ['approve:leave', 'read:leave'];
      return null;
    });

    const request = {
      user: {
        userId: 'user-uuid',
        permissions: ['approve:leave', 'read:leave', 'create:leave'],
      },
    };

    const context = createMockContext(request);
    expect(await guard.canActivate(context)).toBe(true);
    expect(mockLogger.security).not.toHaveBeenCalled();
  });
});
