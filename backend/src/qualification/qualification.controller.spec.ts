import { Test, TestingModule } from '@nestjs/testing';
import { QualificationsController } from './qualification.controller';
import { QualificationService } from './qualification.service';

describe('QualificationsController', () => {
  let controller: QualificationsController;
  let service: QualificationService;

  const mockQualificationService = {
    findAll: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    disable: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [QualificationsController],
      providers: [
        {
          provide: QualificationService,
          useValue: mockQualificationService,
        },
      ],
    }).compile();

    controller = module.get<QualificationsController>(QualificationsController);
    service = module.get<QualificationService>(QualificationService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAll', () => {
    it('should return a list of qualifications', async () => {
      const mockResult = [{ id: 'qual-uuid', name: 'MRI', active: true }];
      mockQualificationService.findAll.mockResolvedValue(mockResult);

      const result = await controller.findAll('true');
      expect(result).toEqual(mockResult);
      expect(service.findAll).toHaveBeenCalledWith(true);
    });
  });

  describe('findOne', () => {
    it('should return qualification details', async () => {
      const mockQual = { id: 'qual-uuid', name: 'MRI', active: true };
      mockQualificationService.findOne.mockResolvedValue(mockQual);

      const result = await controller.findOne('qual-uuid');
      expect(result).toEqual(mockQual);
      expect(service.findOne).toHaveBeenCalledWith('qual-uuid');
    });
  });

  describe('create', () => {
    it('should create a qualification capability specification', async () => {
      const mockQual = { id: 'qual-uuid', name: 'MRI', code: 'QUAL-MRI' };
      mockQualificationService.create.mockResolvedValue(mockQual);

      const mockReq = { user: { sub: 'admin-uuid' } };
      const dto = {
        name: 'MRI',
        description: 'MRI certified',
        code: 'QUAL-MRI',
      };

      const result = await controller.create(mockReq, dto);
      expect(result).toEqual(mockQual);
      expect(service.create).toHaveBeenCalledWith('admin-uuid', dto);
    });
  });

  describe('update', () => {
    it('should update qualification specifications', async () => {
      const mockQual = { id: 'qual-uuid', name: 'MRI-updated' };
      mockQualificationService.update.mockResolvedValue(mockQual);

      const mockReq = { user: { sub: 'admin-uuid' } };
      const dto = { name: 'MRI-updated' };

      const result = await controller.update('qual-uuid', dto, mockReq);
      expect(result).toEqual(mockQual);
      expect(service.update).toHaveBeenCalledWith(
        'admin-uuid',
        'qual-uuid',
        dto,
      );
    });
  });

  describe('disable', () => {
    it('should soft disable a qualification capability', async () => {
      const mockQual = { id: 'qual-uuid', active: false };
      mockQualificationService.disable.mockResolvedValue(mockQual);

      const mockReq = { user: { sub: 'admin-uuid' } };
      const result = await controller.disable('qual-uuid', mockReq);
      expect(result).toEqual(mockQual);
      expect(service.disable).toHaveBeenCalledWith('admin-uuid', 'qual-uuid');
    });
  });
});
