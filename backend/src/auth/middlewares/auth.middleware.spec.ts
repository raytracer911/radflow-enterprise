import { Test, TestingModule } from '@nestjs/testing';
import { AuthMiddleware } from './auth.middleware';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { UnauthorizedException } from '@nestjs/common';
import { Request, Response } from 'express';

describe('AuthMiddleware', () => {
  let middleware: AuthMiddleware;
  let jwtService: JwtService;
  let prisma: PrismaService;

  const mockJwtService = {
    verifyAsync: jest.fn(),
  };

  const mockPrismaService = {
    refreshToken: {
      findUnique: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthMiddleware,
        { provide: JwtService, useValue: mockJwtService },
        { provide: PrismaService, useValue: mockPrismaService },
      ],
    }).compile();

    middleware = module.get<AuthMiddleware>(AuthMiddleware);
    jwtService = module.get<JwtService>(JwtService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  const mockNext = jest.fn();

  it('should be defined', () => {
    expect(middleware).toBeDefined();
  });

  it('should bypass public paths', async () => {
    const req = { path: '/api/v1/auth/login', headers: {} } as any;
    const res = {} as any;

    await middleware.use(req, res, mockNext);

    expect(mockNext).toHaveBeenCalled();
    expect(req.user).toBeUndefined();
  });

  it('should verify token even on public paths if present', async () => {
    const req = {
      path: '/api/v1/auth/login',
      headers: { authorization: 'Bearer valid-token' },
    } as any;
    const res = {} as any;

    mockJwtService.verifyAsync.mockResolvedValue({ sub: 'user-uuid' });

    await middleware.use(req, res, mockNext);

    expect(mockNext).toHaveBeenCalled();
    expect(req.user).toEqual({ sub: 'user-uuid' });
  });

  it('should fail with UnauthorizedException if token is missing', async () => {
    const req = { path: '/api/v1/users', headers: {} } as any;
    const res = {} as any;

    await expect(middleware.use(req, res, mockNext)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(mockNext).not.toHaveBeenCalled();
  });

  it('should fail with UnauthorizedException if token is malformed', async () => {
    const req = {
      path: '/api/v1/users',
      headers: { authorization: 'InvalidToken' },
    } as any;
    const res = {} as any;

    await expect(middleware.use(req, res, mockNext)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(mockNext).not.toHaveBeenCalled();
  });

  it('should verify valid token and attach payload to request', async () => {
    const req = {
      path: '/api/v1/users',
      headers: { authorization: 'Bearer valid-token' },
    } as any;
    const res = {} as any;

    mockJwtService.verifyAsync.mockResolvedValue({ sub: 'user-uuid' });

    await middleware.use(req, res, mockNext);

    expect(mockNext).toHaveBeenCalled();
    expect(req.user).toEqual({ sub: 'user-uuid' });
  });

  it('should verify sessionId is active in database and fail if revoked', async () => {
    const req = {
      path: '/api/v1/users',
      headers: { authorization: 'Bearer revoked-token' },
    } as any;
    const res = {} as any;

    mockJwtService.verifyAsync.mockResolvedValue({
      sub: 'user-uuid',
      sessionId: 'session-id',
    });
    mockPrismaService.refreshToken.findUnique.mockResolvedValue(null);

    await expect(middleware.use(req, res, mockNext)).rejects.toThrow(
      new UnauthorizedException('Session has been invalidated'),
    );
    expect(mockNext).not.toHaveBeenCalled();
  });

  it('should verify sessionId is active in database and pass if valid', async () => {
    const req = {
      path: '/api/v1/users',
      headers: { authorization: 'Bearer active-token' },
    } as any;
    const res = {} as any;

    mockJwtService.verifyAsync.mockResolvedValue({
      sub: 'user-uuid',
      sessionId: 'session-id',
    });
    mockPrismaService.refreshToken.findUnique.mockResolvedValue({
      id: 'session-id',
    });

    await middleware.use(req, res, mockNext);

    expect(mockNext).toHaveBeenCalled();
    expect(req.user).toEqual({ sub: 'user-uuid', sessionId: 'session-id' });
  });
});
