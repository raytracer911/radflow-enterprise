import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { AuditService } from '../audit/audit.service';
import { AppLogger } from '../logger/app-logger.service';
import { ConfigService } from '../config/config.service';
import {
  UnauthorizedException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';

describe('AuthService Security Hardening', () => {
  let service: AuthService;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let auditService: AuditService;
  let logger: AppLogger;
  let configService: ConfigService;

  const mockPrismaService = {
    user: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    role: {
      findUnique: jest.fn(),
    },
    refreshToken: {
      create: jest.fn(),
      findFirst: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      findMany: jest.fn(),
    },
  };

  const mockJwtService = {
    signAsync: jest.fn().mockResolvedValue('mock-token'),
    verifyAsync: jest.fn(),
  };

  const mockAuditService = {
    logEvent: jest.fn().mockResolvedValue({}),
  };

  const mockLogger = {
    log: jest.fn(),
    warn: jest.fn(),
    security: jest.fn(),
  };

  const mockConfigService = {
    get: jest.fn().mockResolvedValue('MULTIPLE'),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: AppLogger, useValue: mockLogger },
        { provide: ConfigService, useValue: mockConfigService },
        {
          provide: 'REDIS_CLIENT',
          useValue: {
            get: jest.fn().mockResolvedValue(null),
            set: jest.fn().mockResolvedValue(null),
            del: jest.fn().mockResolvedValue(null),
          },
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    prisma = module.get<PrismaService>(PrismaService);
    jwtService = module.get<JwtService>(JwtService);
    auditService = module.get<AuditService>(AuditService);
    logger = module.get<AppLogger>(AppLogger);
    configService = module.get<ConfigService>(ConfigService);
  });

  describe('Brute-force Lockout Engine', () => {
    it('should lock the account for 15 minutes after 5 consecutive failed attempts', async () => {
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash('ValidPassword123!', salt);

      const mockUser = {
        id: 'user-uuid',
        username: 'lockeduser',
        email: 'locked@radflow.com',
        passwordHash,
        failedLoginAttempts: 4,
        accountLockedUntil: null,
        isLocked: false,
        isActive: true,
        role: { name: 'Staff' },
      };

      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);

      // Try logging in with wrong password
      await expect(
        service.login('lockeduser', 'WrongPassword123!'),
      ).rejects.toThrow(UnauthorizedException);

      // Assert it incremented attempts and locked the user (set accountLockedUntil and reset failedLoginAttempts to 0)
      expect(mockPrismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user-uuid' },
        data: expect.objectContaining({
          failedLoginAttempts: 0,
          isLocked: true,
          accountLockedUntil: expect.any(Date),
        }),
      });

      // Assert security logs were sent with context ACCOUNT_LOCKOUT_TRIGGERED
      expect(mockLogger.security).toHaveBeenCalledWith(
        expect.stringContaining('locked'),
        'ACCOUNT_LOCKOUT_TRIGGERED',
        expect.objectContaining({
          username: 'lockeduser',
          userId: 'user-uuid',
        }),
      );
    });

    it('should reject login attempt if accountLockedUntil is in the future', async () => {
      const lockTime = new Date();
      lockTime.setMinutes(lockTime.getMinutes() + 10);

      const mockUser = {
        id: 'user-uuid',
        username: 'lockeduser',
        email: 'locked@radflow.com',
        passwordHash: 'somehash',
        failedLoginAttempts: 0,
        accountLockedUntil: lockTime,
        isLocked: true,
        isActive: true,
        role: { name: 'Staff' },
      };

      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);

      await expect(
        service.login('lockeduser', 'ValidPassword123!'),
      ).rejects.toThrow(
        new UnauthorizedException(
          'Account is locked due to too many failed attempts. Please try again later.',
        ),
      );

      // Verify log context
      expect(mockLogger.security).toHaveBeenCalledWith(
        expect.stringContaining('locked'),
        'AUTH_FAILED_ATTEMPT',
        expect.objectContaining({
          username: 'lockeduser',
          reason: 'Account locked',
        }),
      );
    });

    it('should allow login and reset attempts if accountLockedUntil is in the past', async () => {
      const lockTime = new Date();
      lockTime.setMinutes(lockTime.getMinutes() - 10); // 10 minutes ago

      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash('ValidPassword123!', salt);

      const mockUser = {
        id: 'user-uuid',
        username: 'lockeduser',
        email: 'locked@radflow.com',
        passwordHash,
        failedLoginAttempts: 0,
        accountLockedUntil: lockTime,
        isLocked: true,
        isActive: true,
        role: { name: 'Staff' },
      };

      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);

      const result = await service.login('lockeduser', 'ValidPassword123!');
      expect(result).toBeDefined();

      // Assert db update unlocked user
      expect(mockPrismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user-uuid' },
        data: {
          failedLoginAttempts: 0,
          accountLockedUntil: null,
          isLocked: false,
        },
      });
    });

    it('should reset failed login attempts on successful login', async () => {
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash('ValidPassword123!', salt);

      const mockUser = {
        id: 'user-uuid',
        username: 'activeuser',
        email: 'active@radflow.com',
        passwordHash,
        failedLoginAttempts: 2,
        accountLockedUntil: null,
        isLocked: false,
        isActive: true,
        role: { name: 'Staff' },
      };

      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);

      await service.login('activeuser', 'ValidPassword123!');

      // Assert attempts reset
      expect(mockPrismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user-uuid' },
        data: {
          failedLoginAttempts: 0,
          accountLockedUntil: null,
          isLocked: false,
        },
      });
    });
  });

  describe('Password History Governance', () => {
    it('should reject password change if it matches any of the last 5 passwords', async () => {
      const salt = await bcrypt.genSalt(10);
      const p1 = await bcrypt.hash('OldPassword111!', salt);
      const p2 = await bcrypt.hash('OldPassword222!', salt);
      const currentHash = await bcrypt.hash('CurrentPassword123!', salt);

      const mockUser = {
        id: 'user-uuid',
        username: 'activeuser',
        passwordHash: currentHash,
        passwordHistory: JSON.stringify([p1, p2, currentHash]),
        role: { name: 'Staff' },
      };

      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);

      // Attempt to change to OldPassword111! (which is in history)
      await expect(
        service.changePassword(
          'user-uuid',
          'CurrentPassword123!',
          'OldPassword111!',
        ),
      ).rejects.toThrow(
        new BadRequestException(
          'Password has been used recently. Please choose a different password.',
        ),
      );
    });

    it('should reject password change if it does not meet strength guidelines', async () => {
      const salt = await bcrypt.genSalt(10);
      const currentHash = await bcrypt.hash('CurrentPassword123!', salt);

      const mockUser = {
        id: 'user-uuid',
        username: 'activeuser',
        passwordHash: currentHash,
        passwordHistory: JSON.stringify([currentHash]),
        role: { name: 'Staff' },
      };

      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);

      // Weak new password (no special character, short)
      await expect(
        service.changePassword('user-uuid', 'CurrentPassword123!', 'weak'),
      ).rejects.toThrow(
        new BadRequestException(
          'Password does not meet complexity requirements',
        ),
      );
    });

    it('should accept password change if it is strong and not in history, and limit history to 5', async () => {
      const salt = await bcrypt.genSalt(10);
      const p1 = await bcrypt.hash('OldPassword111!', salt);
      const p2 = await bcrypt.hash('OldPassword222!', salt);
      const p3 = await bcrypt.hash('OldPassword333!', salt);
      const p4 = await bcrypt.hash('OldPassword444!', salt);
      const p5 = await bcrypt.hash('OldPassword555!', salt);
      const currentHash = await bcrypt.hash('CurrentPassword123!', salt);

      const history = [p1, p2, p3, p4, p5, currentHash]; // has 6 items originally to test shift

      const mockUser = {
        id: 'user-uuid',
        username: 'activeuser',
        passwordHash: currentHash,
        passwordHistory: JSON.stringify(history),
        role: { name: 'Staff' },
      };

      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);

      const newPassword = 'BrandNewValidPassword123!';
      const result = await service.changePassword(
        'user-uuid',
        'CurrentPassword123!',
        newPassword,
      );

      expect(result.success).toBe(true);

      // Verify user was updated with new hash and shifted history (history should stay max 5)
      expect(mockPrismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user-uuid' },
        data: expect.objectContaining({
          passwordHash: expect.any(String),
          passwordHistory: expect.any(String),
          passwordChangedAt: expect.any(Date),
        }),
      });

      // Retrieve the updated history content from update call arguments
      const updateCall = mockPrismaService.user.update.mock.calls[0][0];
      const savedHistory = JSON.parse(updateCall.data.passwordHistory);
      expect(savedHistory.length).toBe(5);
    });
  });

  describe('Session Architecture & Concurrent Sessions', () => {
    it('should generate JWT with correct claim properties and lifespan', async () => {
      const mockUser = {
        id: 'user-uuid',
        username: 'activeuser',
        email: 'active@radflow.com',
        passwordHash: 'hash',
        roleId: 'role-uuid',
        role: {
          name: 'Staff',
          rolePermissions: [
            { permission: { name: 'READ_STAFF' } },
            { permission: { name: 'WRITE_STAFF' } },
          ],
        },
      };

      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);

      const result = await service.generateTokens('user-uuid', 'activeuser', [
        'Staff',
      ]);
      expect(result).toBeDefined();
      expect(result.accessToken).toBe('mock-token');
      expect(result.refreshToken).toBe('mock-token');

      // Verify signAsync was called with correct Access Token claims
      expect(mockJwtService.signAsync).toHaveBeenCalled();
      const calls = mockJwtService.signAsync.mock.calls;
      expect(calls[0][0]).toEqual(
        expect.objectContaining({
          userId: 'user-uuid',
          role: 'Staff',
          permissions: ['READ_STAFF', 'WRITE_STAFF'],
          sessionId: expect.any(String),
        }),
      );
      expect(calls[0][1]).toEqual(
        expect.objectContaining({
          expiresIn: '24h',
        }),
      );
      expect(calls[1][0]).toEqual(
        expect.objectContaining({
          sub: 'user-uuid',
          sessionId: expect.any(String),
          type: 'refresh',
        }),
      );
      expect(calls[1][1]).toEqual(
        expect.objectContaining({
          expiresIn: '7d',
        }),
      );
    });

    it('should delete existing sessions if concurrent session mode is SINGLE', async () => {
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash('ValidPassword123!', salt);

      const mockUser = {
        id: 'user-uuid',
        username: 'activeuser',
        email: 'active@radflow.com',
        passwordHash,
        failedLoginAttempts: 0,
        accountLockedUntil: null,
        isLocked: false,
        isActive: true,
        role: { name: 'Staff' },
      };

      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      mockConfigService.get.mockResolvedValue('SINGLE');

      await service.login('activeuser', 'ValidPassword123!');

      // Assert existing sessions wiped
      expect(mockPrismaService.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'user-uuid' },
      });
    });

    it('should not delete existing sessions if concurrent session mode is MULTIPLE', async () => {
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash('ValidPassword123!', salt);

      const mockUser = {
        id: 'user-uuid',
        username: 'activeuser',
        email: 'active@radflow.com',
        passwordHash,
        failedLoginAttempts: 0,
        accountLockedUntil: null,
        isLocked: false,
        isActive: true,
        role: { name: 'Staff' },
      };

      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      mockConfigService.get.mockResolvedValue('MULTIPLE');

      await service.login('activeuser', 'ValidPassword123!');

      // Assert existing sessions not wiped
      expect(mockPrismaService.refreshToken.deleteMany).not.toHaveBeenCalled();
    });

    it('should verify hashed refresh tokens using bcrypt during refresh rotation', async () => {
      const salt = await bcrypt.genSalt(10);
      const storedTokenHash = await bcrypt.hash('valid-refresh-token', salt);

      mockJwtService.verifyAsync.mockResolvedValue({
        sub: 'user-uuid',
        type: 'refresh',
        sessionId: 'session-uuid',
      });

      const mockStoredToken = {
        id: 'session-uuid',
        tokenHash: storedTokenHash,
        userId: 'user-uuid',
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
        user: {
          id: 'user-uuid',
          username: 'activeuser',
          isActive: true,
          isLocked: false,
          role: { name: 'Staff' },
        },
      };

      mockPrismaService.refreshToken.findMany.mockResolvedValue([
        mockStoredToken,
      ]);
      mockPrismaService.user.findUnique.mockResolvedValue(mockStoredToken.user);

      const result = await service.refresh('valid-refresh-token');
      expect(result).toBeDefined();

      // Old session deleted
      expect(mockPrismaService.refreshToken.delete).toHaveBeenCalledWith({
        where: { id: 'session-uuid' },
      });
    });

    it('should remove session and log LOGOUT audit event during logout', async () => {
      const salt = await bcrypt.genSalt(10);
      const storedTokenHash = await bcrypt.hash('valid-refresh-token', salt);

      mockJwtService.verifyAsync.mockResolvedValue({
        sub: 'user-uuid',
        type: 'refresh',
      });

      const mockStoredToken = {
        id: 'session-uuid',
        tokenHash: storedTokenHash,
        userId: 'user-uuid',
      };

      mockPrismaService.refreshToken.findMany.mockResolvedValue([
        mockStoredToken,
      ]);

      const result = await service.logout('valid-refresh-token');
      expect(result.success).toBe(true);

      // Session deleted
      expect(mockPrismaService.refreshToken.delete).toHaveBeenCalledWith({
        where: { id: 'session-uuid' },
      });

      // Audit logged
      expect(mockAuditService.logEvent).toHaveBeenCalledWith(
        'LOGOUT',
        'user-uuid',
        expect.objectContaining({ userId: 'user-uuid' }),
        expect.any(String),
      );
    });
  });
});
