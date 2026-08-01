import { Test, TestingModule } from '@nestjs/testing';
import { QualificationService } from './qualification.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotFoundException, ConflictException } from '@nestjs/common';

describe('QualificationService', () => {
  let service: QualificationService;
  let prisma: PrismaService;

  const mockPrismaService = {
    qualification: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };

  const mockAuditService = {
    logEvent: jest.fn().mockResolvedValue({}),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        QualificationService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = module.get<QualificationService>(QualificationService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('should return all qualifications when activeOnly is false', async () => {
      mockPrismaService.qualification.findMany.mockResolvedValue([
        { id: 'q1', name: 'Qual 1' },
      ]);
      const result = await service.findAll(false);
      expect(prisma.qualification.findMany).toHaveBeenCalledWith({
        where: {},
        orderBy: { name: 'asc' },
      });
      expect(result).toEqual([{ id: 'q1', name: 'Qual 1' }]);
    });

    it('should filter by active status when activeOnly is true', async () => {
      mockPrismaService.qualification.findMany.mockResolvedValue([
        { id: 'q1', name: 'Qual 1', active: true },
      ]);
      const result = await service.findAll(true);
      expect(prisma.qualification.findMany).toHaveBeenCalledWith({
        where: { active: true },
        orderBy: { name: 'asc' },
      });
      expect(result).toEqual([{ id: 'q1', name: 'Qual 1', active: true }]);
    });
  });

  describe('findOne', () => {
    it('should return qualification if found', async () => {
      const mockQual = { id: 'q1', name: 'Qual 1' };
      mockPrismaService.qualification.findUnique.mockResolvedValue(mockQual);
      const result = await service.findOne('q1');
      expect(prisma.qualification.findUnique).toHaveBeenCalledWith({
        where: { id: 'q1' },
      });
      expect(result).toEqual(mockQual);
    });

    it('should throw NotFoundException if qualification not found', async () => {
      mockPrismaService.qualification.findUnique.mockResolvedValue(null);
      await expect(service.findOne('q2')).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('should create qualification and log event', async () => {
      mockPrismaService.qualification.findFirst.mockResolvedValue(null);
      const mockQual = {
        id: 'q1',
        name: 'Qual 1',
        code: 'Q1',
        description: 'Desc',
      };
      mockPrismaService.qualification.create.mockResolvedValue(mockQual);

      const result = await service.create('actor-1', {
        name: 'Qual 1',
        code: 'Q1',
        description: 'Desc',
      });
      expect(prisma.qualification.create).toHaveBeenCalled();
      expect(mockAuditService.logEvent).toHaveBeenCalledWith(
        'QUALIFICATION_CREATED',
        'actor-1',
        expect.any(Object),
        expect.any(String),
      );
      expect(result).toEqual(mockQual);
    });

    it('should throw ConflictException if qualification exists', async () => {
      mockPrismaService.qualification.findFirst.mockResolvedValue({
        id: 'existing',
      });
      await expect(
        service.create('actor-1', { name: 'Qual 1', code: 'Q1' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('update', () => {
    it('should update qualification and log event', async () => {
      const original = { id: 'q1', name: 'Qual 1', code: 'Q1', active: true };
      const updated = { id: 'q1', name: 'Qual 2', code: 'Q2', active: false };

      mockPrismaService.qualification.findUnique.mockImplementation(
        async (args) => {
          if (args.where.id === 'q1') return original;
          return null;
        },
      );
      mockPrismaService.qualification.update.mockResolvedValue(updated);

      const result = await service.update('actor-1', 'q1', {
        name: 'Qual 2',
        code: 'Q2',
        active: false,
      });
      expect(prisma.qualification.update).toHaveBeenCalled();
      expect(mockAuditService.logEvent).toHaveBeenCalledWith(
        'QUALIFICATION_UPDATED',
        'actor-1',
        expect.any(Object),
        expect.any(String),
      );
      expect(result).toEqual(updated);
    });

    it('should throw ConflictException if new name is already taken', async () => {
      const original = { id: 'q1', name: 'Qual 1', code: 'Q1', active: true };
      mockPrismaService.qualification.findUnique.mockImplementation(
        async (args) => {
          if (args.where.id === 'q1') return original;
          if (args.where.name === 'Qual 2') return { id: 'q2', name: 'Qual 2' };
          return null;
        },
      );

      await expect(
        service.update('actor-1', 'q1', { name: 'Qual 2' }),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw ConflictException if new code is already taken', async () => {
      const original = { id: 'q1', name: 'Qual 1', code: 'Q1', active: true };
      mockPrismaService.qualification.findUnique.mockImplementation(
        async (args) => {
          if (args.where.id === 'q1') return original;
          if (args.where.code === 'Q2') return { id: 'q2', code: 'Q2' };
          return null;
        },
      );

      await expect(
        service.update('actor-1', 'q1', { code: 'Q2' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('disable', () => {
    it('should soft disable qualification if currently active', async () => {
      const original = { id: 'q1', name: 'Qual 1', active: true };
      mockPrismaService.qualification.findUnique.mockResolvedValue(original);
      mockPrismaService.qualification.update.mockResolvedValue({
        ...original,
        active: false,
      });

      const result = await service.disable('actor-1', 'q1');
      expect(prisma.qualification.update).toHaveBeenCalledWith({
        where: { id: 'q1' },
        data: { active: false },
      });
      expect(mockAuditService.logEvent).toHaveBeenCalledWith(
        'QUALIFICATION_DISABLED',
        'actor-1',
        expect.any(Object),
        expect.any(String),
      );
      expect(result.active).toBe(false);
    });

    it('should return qualification directly if already disabled', async () => {
      const original = { id: 'q1', name: 'Qual 1', active: false };
      mockPrismaService.qualification.findUnique.mockResolvedValue(original);

      const result = await service.disable('actor-1', 'q1');
      expect(prisma.qualification.update).not.toHaveBeenCalled();
      expect(result).toEqual(original);
    });
  });
});
