import { Test, TestingModule } from '@nestjs/testing';
import {
  StaffController,
  CreateStaffDto,
  UpdateStaffDto,
} from './staff.controller';
import { StaffService } from './staff.service';
import { AuditService } from '../audit/audit.service';

describe('StaffController', () => {
  let controller: StaffController;
  let service: StaffService;
  let audit: AuditService;

  const mockStaffService = {
    findAll: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    softDelete: jest.fn(),
    getDepartments: jest.fn(),
  };

  const mockAuditService = {
    logEvent: jest.fn().mockResolvedValue({}),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [StaffController],
      providers: [
        { provide: StaffService, useValue: mockStaffService },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    controller = module.get<StaffController>(StaffController);
    service = module.get<StaffService>(StaffService);
    audit = module.get<AuditService>(AuditService);
  });

  const mockReq = { user: { sub: 'admin-uuid', username: 'admin' } };

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('findAll should call service.findAll', async () => {
    mockStaffService.findAll.mockResolvedValue([]);
    const result = await controller.findAll({});
    expect(service.findAll).toHaveBeenCalled();
    expect(result).toEqual([]);
  });

  it('findOne should call service.findOne', async () => {
    mockStaffService.findOne.mockResolvedValue({ id: 'staff-uuid' });
    const result = await controller.findOne('staff-uuid');
    expect(service.findOne).toHaveBeenCalledWith('staff-uuid');
    expect(result).toEqual({ id: 'staff-uuid' });
  });

  it('create should call service.create and audit event', async () => {
    const dto: CreateStaffDto = {
      firstName: 'Jane',
      lastName: 'Doe',
      mobileNumber: '0501234567',
      email: 'jane@radflow.com',
    };
    mockStaffService.create.mockResolvedValue({
      id: 'staff-uuid',
      employeeNumber: 'EMP-1',
      ...dto,
    });
    const result = await controller.create(mockReq, dto);
    expect(service.create).toHaveBeenCalledWith(dto);
    expect(audit.logEvent).toHaveBeenCalledWith(
      'STAFF_CREATED',
      'admin-uuid',
      expect.objectContaining({ staffId: 'staff-uuid' }),
      expect.any(String),
    );
    expect(result.id).toBe('staff-uuid');
  });

  it('update should call service.update and audit event', async () => {
    const dto: UpdateStaffDto = { availability: 'Busy' };
    mockStaffService.findOne.mockResolvedValue({
      id: 'staff-uuid',
      firstName: 'Jane',
      lastName: 'Doe',
      availability: 'Available',
    });
    mockStaffService.update.mockResolvedValue({
      id: 'staff-uuid',
      firstName: 'Jane',
      lastName: 'Doe',
      availability: 'Busy',
    });
    const result = await controller.update('staff-uuid', dto, mockReq);
    expect(service.update).toHaveBeenCalledWith('staff-uuid', dto);
    expect(audit.logEvent).toHaveBeenCalledWith(
      'STAFF_AVAILABILITY_CHANGE',
      'admin-uuid',
      expect.objectContaining({ staffId: 'staff-uuid' }),
      expect.any(String),
    );
    expect(result.availability).toBe('Busy');
  });

  it('remove should call service.softDelete and audit event', async () => {
    mockStaffService.findOne.mockResolvedValue({
      id: 'staff-uuid',
      firstName: 'Jane',
      lastName: 'Doe',
    });
    mockStaffService.softDelete.mockResolvedValue({
      id: 'staff-uuid',
      isActive: false,
    });
    const result = await controller.remove('staff-uuid', mockReq, 'Retired');
    expect(service.softDelete).toHaveBeenCalledWith('staff-uuid', 'Retired');
    expect(audit.logEvent).toHaveBeenCalledWith(
      'STAFF_AVAILABILITY_CHANGE',
      'admin-uuid',
      expect.objectContaining({ staffId: 'staff-uuid' }),
      expect.any(String),
    );
    expect(result.isActive).toBe(false);
  });
});
