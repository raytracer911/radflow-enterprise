import { Test, TestingModule } from '@nestjs/testing';
import { StaffService } from './staff.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';

describe('StaffService', () => {
  let service: StaffService;
  let prisma: PrismaService;

  const mockPrismaService = {
    staff: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    department: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StaffService,
        { provide: PrismaService, useValue: mockPrismaService },
      ],
    }).compile();

    service = module.get<StaffService>(StaffService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('should query findMany with where clause', async () => {
      mockPrismaService.staff.findMany.mockResolvedValue([]);
      const result = await service.findAll({ search: 'Jane', active: true });
      expect(prisma.staff.findMany).toHaveBeenCalled();
      expect(result).toEqual([]);
    });

    it('should query findMany with sorting parameters', async () => {
      mockPrismaService.staff.findMany.mockResolvedValue([]);
      await service.findAll({ sort: 'full_name' });
      await service.findAll({ sort: 'employee_number' });
      await service.findAll({ sort: 'created_at' });
      expect(prisma.staff.findMany).toHaveBeenCalledTimes(3);
    });
  });

  describe('findOne', () => {
    it('should return staff profile if found', async () => {
      const staffMock = { id: 'staff-uuid', firstName: 'Jane' };
      mockPrismaService.staff.findUnique.mockResolvedValue(staffMock);
      const result = await service.findOne('staff-uuid');
      expect(result).toEqual(staffMock);
    });

    it('should throw NotFoundException if not found', async () => {
      mockPrismaService.staff.findUnique.mockResolvedValue(null);
      await expect(service.findOne('invalid-uuid')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('create', () => {
    it('should create staff successfully', async () => {
      mockPrismaService.department.findFirst.mockResolvedValue({
        id: 'radiology-uuid',
        name: 'Radiology',
      });
      mockPrismaService.staff.create.mockResolvedValue({
        id: 'new-uuid',
        firstName: 'John',
      });

      const result = await service.create({
        firstName: 'John',
        lastName: 'Smith',
      });
      expect(prisma.staff.create).toHaveBeenCalled();
      expect(result.id).toBe('new-uuid');
    });

    it('should throw BadRequestException if user ID does not exist', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(null);
      await expect(service.create({ userId: 'missing-user' })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw ConflictException if user ID is already associated', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue({
        id: 'exists-user',
      });
      mockPrismaService.staff.findUnique.mockResolvedValue({
        id: 'existing-staff-uuid',
      });
      await expect(service.create({ userId: 'exists-user' })).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('update', () => {
    it('should update staff details', async () => {
      mockPrismaService.staff.findUnique.mockResolvedValue({
        id: 'staff-uuid',
        firstName: 'Jane',
      });
      mockPrismaService.staff.update.mockResolvedValue({
        id: 'staff-uuid',
        firstName: 'JaneUpdated',
      });

      const result = await service.update('staff-uuid', {
        firstName: 'JaneUpdated',
      });
      expect(prisma.staff.update).toHaveBeenCalled();
      expect(result.firstName).toBe('JaneUpdated');
    });
  });

  describe('softDelete', () => {
    it('should toggle isActive to false and return updated record', async () => {
      mockPrismaService.staff.findUnique.mockResolvedValue({
        id: 'staff-uuid',
        firstName: 'Jane',
      });
      mockPrismaService.staff.update.mockResolvedValue({
        id: 'staff-uuid',
        isActive: false,
      });

      const result = await service.softDelete('staff-uuid');
      expect(prisma.staff.update).toHaveBeenCalledWith({
        where: { id: 'staff-uuid' },
        data: { isActive: false, status: 'Retired', availability: 'Off Duty' },
        include: {
          department: true,
          staffQualifications: {
            include: {
              qualification: true,
            },
          },
        },
      });
      expect(result.isActive).toBe(false);
    });
  });

  describe('getDepartments', () => {
    it('should return list of departments', async () => {
      mockPrismaService.department.findMany.mockResolvedValue([
        { id: 'dept-1' },
      ]);
      const result = await service.getDepartments();
      expect(prisma.department.findMany).toHaveBeenCalled();
      expect(result).toEqual([{ id: 'dept-1' }]);
    });
  });
});
