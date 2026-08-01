import { Test, TestingModule } from '@nestjs/testing';
import { AuthGuard } from './auth.guard';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../prisma/prisma.service';
import { AppLogger } from '../../logger/app-logger.service';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';

describe('AuthGuard', () => {
  let guard: AuthGuard;
  let jwtService: JwtService;
  let reflector: Reflector;
  let prisma: PrismaService;

  const mockJwtService = {
    verifyAsync: jest.fn(),
  };

  const mockReflector = {
    getAllAndOverride: jest.fn(),
  };

  const mockPrismaService = {
    refreshToken: {
      findUnique: jest.fn(),
    },
  };

  const mockAppLogger = {
    security: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthGuard,
        { provide: JwtService, useValue: mockJwtService },
        { provide: Reflector, useValue: mockReflector },
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AppLogger, useValue: mockAppLogger },
      ],
    }).compile();

    guard = module.get<AuthGuard>(AuthGuard);
    jwtService = module.get<JwtService>(JwtService);
    reflector = module.get<Reflector>(Reflector);
    prisma = module.get<PrismaService>(PrismaService);
  });

  const createMockContext = (authHeader?: string): ExecutionContext => {
    const request = {
      headers: {
        authorization: authHeader,
      },
      ip: '127.0.0.1',
      connection: {},
    };
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as any;
  };

  it('should return true if route is marked public', async () => {
    mockReflector.getAllAndOverride.mockReturnValue(true);
    const context = createMockContext();
    const result = await guard.canActivate(context);
    expect(result).toBe(true);
  });

  it('should throw UnauthorizedException if token is missing', async () => {
    mockReflector.getAllAndOverride.mockReturnValue(false);
    const context = createMockContext();
    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('should verify valid token and return true', async () => {
    mockReflector.getAllAndOverride.mockReturnValue(false);
    const context = createMockContext('Bearer valid-token');
    mockJwtService.verifyAsync.mockResolvedValue({ sub: 'user-uuid' });
    const result = await guard.canActivate(context);
    expect(result).toBe(true);
  });

  it('should check dynamic session status and throw if session is revoked', async () => {
    mockReflector.getAllAndOverride.mockReturnValue(false);
    const context = createMockContext('Bearer revoked-token');
    mockJwtService.verifyAsync.mockResolvedValue({
      sub: 'user-uuid',
      sessionId: 'session-id',
    });
    mockPrismaService.refreshToken.findUnique.mockResolvedValue(null);
    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('should check dynamic session status and pass if session is active', async () => {
    mockReflector.getAllAndOverride.mockReturnValue(false);
    const context = createMockContext('Bearer active-token');
    mockJwtService.verifyAsync.mockResolvedValue({
      sub: 'user-uuid',
      sessionId: 'session-id',
    });
    mockPrismaService.refreshToken.findUnique.mockResolvedValue({
      id: 'session-id',
    });
    const result = await guard.canActivate(context);
    expect(result).toBe(true);
  });
});
