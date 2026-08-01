import { Test, TestingModule } from '@nestjs/testing';
import { ShiftController } from './shift.controller';
import { ShiftService } from './shift.service';

describe('ShiftController', () => {
  let controller: ShiftController;
  let service: ShiftService;

  const mockShiftService = {
    findAllStaffShifts: jest.fn(),
    createTemplate: jest.fn(),
    updateTemplate: jest.fn(),
    assignShift: jest.fn(),
    findRotationSchedules: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ShiftController],
      providers: [
        {
          provide: ShiftService,
          useValue: mockShiftService,
        },
      ],
    }).compile();

    controller = module.get<ShiftController>(ShiftController);
    service = module.get<ShiftService>(ShiftService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAllActiveShifts', () => {
    it('should return staff shifts list', async () => {
      const mockResult = [
        { id: 'staff-shift-uuid', shiftDate: new Date('2026-06-11') },
      ];
      mockShiftService.findAllStaffShifts.mockResolvedValue(mockResult);

      const result = await controller.findAllActiveShifts({
        date: '2026-06-11',
      });
      expect(result).toEqual(mockResult);
      expect(service.findAllStaffShifts).toHaveBeenCalledWith({
        date: '2026-06-11',
      });
    });
  });

  describe('createTemplate', () => {
    it('should create a shift timeline template', async () => {
      const mockTemplate = { id: 'temp-uuid', shiftName: '07:00 15:00' };
      mockShiftService.createTemplate.mockResolvedValue(mockTemplate);

      const mockReq = { user: { sub: 'admin-uuid' } };
      const dto = {
        shiftName: '07:00 15:00',
        startTime: '07:00',
        endTime: '15:00',
        durationHours: 8,
      };

      const result = await controller.createTemplate(mockReq, dto);
      expect(result).toEqual(mockTemplate);
      expect(service.createTemplate).toHaveBeenCalledWith('admin-uuid', dto);
    });
  });

  describe('updateTemplate', () => {
    it('should update a shift template config', async () => {
      const mockTemplate = { id: 'temp-uuid', shiftName: '07:00 15:00' };
      mockShiftService.updateTemplate.mockResolvedValue(mockTemplate);

      const mockReq = { user: { sub: 'admin-uuid' } };
      const dto = { shiftName: '07:00 15:00', active: false };

      const result = await controller.updateTemplate('temp-uuid', dto, mockReq);
      expect(result).toEqual(mockTemplate);
      expect(service.updateTemplate).toHaveBeenCalledWith(
        'admin-uuid',
        'temp-uuid',
        dto,
      );
    });
  });

  describe('assignShift', () => {
    it('should pair a clinician to a shift template', async () => {
      const mockAssignment = {
        id: 'staff-shift-uuid',
        staffId: 'staff-uuid',
        shiftTemplateId: 'temp-uuid',
      };
      mockShiftService.assignShift.mockResolvedValue(mockAssignment);

      const mockReq = { user: { sub: 'supervisor-uuid' } };
      const dto = {
        staffId: 'staff-uuid',
        shiftTemplateId: 'temp-uuid',
        shiftDate: '2026-06-11',
      };

      const result = await controller.assignShift(mockReq, dto);
      expect(result).toEqual(mockAssignment);
      expect(service.assignShift).toHaveBeenCalledWith('supervisor-uuid', dto);
    });
  });

  describe('findRotationSchedules', () => {
    it('should return chronological rotation schedules for staff clinician', async () => {
      const mockResult = [
        { id: 'staff-shift-uuid', shiftDate: new Date('2026-06-11') },
      ];
      mockShiftService.findRotationSchedules.mockResolvedValue(mockResult);

      const result = await controller.findRotationSchedules('staff-uuid');
      expect(result).toEqual(mockResult);
      expect(service.findRotationSchedules).toHaveBeenCalledWith('staff-uuid');
    });
  });
});
