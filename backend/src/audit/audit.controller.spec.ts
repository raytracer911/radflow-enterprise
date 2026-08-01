import { Test, TestingModule } from '@nestjs/testing';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';

describe('AuditController', () => {
  let controller: AuditController;
  let service: AuditService;

  const mockAuditService = {
    findAll: jest.fn(),
    findOne: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuditController],
      providers: [
        {
          provide: AuditService,
          useValue: mockAuditService,
        },
      ],
    }).compile();

    controller = module.get<AuditController>(AuditController);
    service = module.get<AuditService>(AuditService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAll', () => {
    it('should invoke findAll service', async () => {
      mockAuditService.findAll.mockResolvedValue({ logs: [] });

      const result = await controller.findAll({
        page: 1,
        limit: 20,
        search: 'test',
        sort: 'createdAt:desc',
      });
      expect(result).toEqual({ logs: [] });
      expect(service.findAll).toHaveBeenCalledWith(
        1,
        20,
        'test',
        'createdAt:desc',
      );
    });
  });

  describe('findOne', () => {
    it('should invoke findOne service', async () => {
      mockAuditService.findOne.mockResolvedValue({
        id: 'log-uuid',
        eventType: 'TEST',
      });

      const result = await controller.findOne('log-uuid');
      expect(result).toEqual({ id: 'log-uuid', eventType: 'TEST' });
      expect(service.findOne).toHaveBeenCalledWith('log-uuid');
    });
  });
});
