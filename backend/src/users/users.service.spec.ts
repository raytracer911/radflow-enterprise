import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: PrismaService;
  let auditService: AuditService;

  const mockPrismaService = {
    user: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    role: {
      findUnique: jest.fn(),
    },
  };

  const mockAuditService = {
    logEvent: jest.fn().mockResolvedValue({}),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
    prisma = module.get<PrismaService>(PrismaService);
    auditService = module.get<AuditService>(AuditService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('should paginate users and return correct meta structure', async () => {
      mockPrismaService.user.findMany.mockResolvedValue([]);
      mockPrismaService.user.count.mockResolvedValue(0);

      const result = await service.findAll(1, 10);
      expect(prisma.user.findMany).toHaveBeenCalled();
      expect(result.meta.total).toBe(0);
      expect(result.meta.totalPages).toBe(0);
    });
  });

  describe('findOne', () => {
    it('should return user details if found', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        id: 'user-uuid',
        username: 'admin',
      });
      const result = await service.findOne('user-uuid');
      expect(result.username).toBe('admin');
    });

    it('should throw NotFoundException if user not found', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(null);
      await expect(service.findOne('invalid-uuid')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('create', () => {
    it('should throw BadRequestException if role does not exist', async () => {
      mockPrismaService.role.findUnique.mockResolvedValue(null);
      await expect(
        service.create('actor-uuid', {
          username: 'user',
          email: 'e@r.com',
          passwordHash: 'P123!',
          roleId: 'role-missing',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw ConflictException if username or email already exists', async () => {
      mockPrismaService.role.findUnique.mockResolvedValue({ id: 'role-uuid' });
      mockPrismaService.user.findFirst.mockResolvedValue({
        id: 'existing-uuid',
      });
      await expect(
        service.create('actor-uuid', {
          username: 'user',
          email: 'e@r.com',
          passwordHash: 'P123!',
          roleId: 'role-uuid',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should successfully create a new user profile', async () => {
      mockPrismaService.role.findUnique.mockResolvedValue({ id: 'role-uuid' });
      mockPrismaService.user.findFirst.mockResolvedValue(null);

      const mockNewUser = {
        id: 'new-user-uuid',
        username: 'newuser',
        email: 'new@email.com',
        roleId: 'role-uuid',
        isActive: true,
        isLocked: false,
        createdAt: new Date(),
      };
      mockPrismaService.user.create.mockResolvedValue(mockNewUser);

      const result = await service.create(
        'admin-uuid',
        {
          username: 'newuser',
          email: 'new@email.com',
          passwordHash: 'Password123!',
          roleId: 'role-uuid',
        },
        '127.0.0.1',
        'dev-1',
      );

      expect(prisma.user.create).toHaveBeenCalled();
      expect(mockAuditService.logEvent).toHaveBeenCalledWith(
        'USER_CREATED',
        'admin-uuid',
        expect.any(Object),
        expect.any(String),
        '127.0.0.1',
        'dev-1',
        null,
        expect.any(Object),
      );
      expect(result.id).toBe('new-user-uuid');
    });
  });

  describe('update', () => {
    it('should throw ConflictException if username is taken by another user', async () => {
      const original = {
        id: 'user-1',
        username: 'user1',
        email: 'u1@m.com',
        roleId: 'r-1',
        isActive: true,
        isLocked: false,
      };
      mockPrismaService.user.findUnique.mockImplementation(async (args) => {
        if (args.where.id === 'user-1') return original;
        if (args.where.username === 'taken-user')
          return { id: 'user-2', username: 'taken-user' };
        return null;
      });

      await expect(
        service.update('admin-uuid', 'user-1', { username: 'taken-user' }),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw ConflictException if email is taken by another user', async () => {
      const original = {
        id: 'user-1',
        username: 'user1',
        email: 'u1@m.com',
        roleId: 'r-1',
        isActive: true,
        isLocked: false,
      };
      mockPrismaService.user.findUnique.mockImplementation(async (args) => {
        if (args.where.id === 'user-1') return original;
        if (args.where.email === 'taken@m.com')
          return { id: 'user-2', email: 'taken@m.com' };
        return null;
      });

      await expect(
        service.update('admin-uuid', 'user-1', { email: 'taken@m.com' }),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw BadRequestException if password does not meet complexity requirements', async () => {
      const original = {
        id: 'user-1',
        username: 'user1',
        email: 'u1@m.com',
        roleId: 'r-1',
        isActive: true,
        isLocked: false,
      };
      mockPrismaService.user.findUnique.mockResolvedValue(original);

      await expect(
        service.update('admin-uuid', 'user-1', { passwordHash: 'simple' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if password was used recently', async () => {
      const original = {
        id: 'user-1',
        username: 'user1',
        email: 'u1@m.com',
        roleId: 'r-1',
        isActive: true,
        isLocked: false,
      };
      mockPrismaService.user.findUnique.mockImplementation(async (args) => {
        if (args.where.id === 'user-1') {
          const hash = await bcrypt.hash('ComplexPassword123!', 10);
          return {
            ...original,
            passwordHash: hash,
            passwordHistory: JSON.stringify([hash]),
          };
        }
        return null;
      });

      await expect(
        service.update('admin-uuid', 'user-1', {
          passwordHash: 'ComplexPassword123!',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should successfully update user details and push to password history', async () => {
      const original = {
        id: 'user-1',
        username: 'user1',
        email: 'u1@m.com',
        roleId: 'r-1',
        isActive: true,
        isLocked: false,
      };
      mockPrismaService.user.findUnique.mockImplementation(async (args) => {
        if (args.where.id === 'user-1') {
          const oldHash = await bcrypt.hash('OldPassword123!', 10);
          return {
            ...original,
            passwordHash: oldHash,
            passwordHistory: JSON.stringify([oldHash]),
          };
        }
        return null;
      });

      mockPrismaService.user.update.mockResolvedValue({
        id: 'user-1',
        username: 'user2',
        email: 'u2@m.com',
        roleId: 'r-1',
        isActive: true,
        isLocked: false,
      });

      const result = await service.update(
        'admin-uuid',
        'user-1',
        {
          username: 'user2',
          email: 'u2@m.com',
          passwordHash: 'NewPassword123!',
        },
        '127.0.0.1',
        'dev-1',
      );

      expect(prisma.user.update).toHaveBeenCalled();
      expect(mockAuditService.logEvent).toHaveBeenCalledWith(
        'USER_UPDATED',
        'admin-uuid',
        expect.any(Object),
        expect.any(String),
        '127.0.0.1',
        'dev-1',
        expect.any(Object),
        expect.any(Object),
      );
      expect(result.username).toBe('user2');
    });
  });

  describe('deactivate', () => {
    it('should de-activate active user', async () => {
      const mockUser = { id: 'user-1', username: 'user1', isActive: true };
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      mockPrismaService.user.update.mockResolvedValue({
        ...mockUser,
        isActive: false,
      });

      const result = await service.deactivate('admin-uuid', 'user-1');

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { isActive: false },
        select: expect.any(Object),
      });
      expect(result.isActive).toBe(false);
    });

    it('should directly return if user is already inactive', async () => {
      const mockUser = { id: 'user-1', username: 'user1', isActive: false };
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);

      const result = await service.deactivate('admin-uuid', 'user-1');

      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(result.isActive).toBe(false);
    });
  });

  describe('reactivate', () => {
    it('should re-activate inactive user', async () => {
      const mockUser = { id: 'user-1', username: 'user1', isActive: false };
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);
      mockPrismaService.user.update.mockResolvedValue({
        ...mockUser,
        isActive: true,
      });

      const result = await service.reactivate('admin-uuid', 'user-1');

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { isActive: true },
        select: expect.any(Object),
      });
      expect(result.isActive).toBe(true);
    });

    it('should directly return if user is already active', async () => {
      const mockUser = { id: 'user-1', username: 'user1', isActive: true };
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);

      const result = await service.reactivate('admin-uuid', 'user-1');

      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(result.isActive).toBe(true);
    });
  });
});
