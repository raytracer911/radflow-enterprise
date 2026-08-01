import { Test, TestingModule } from '@nestjs/testing';
import { RouterController } from './router.controller';
import { RouterService } from './router.service';
import { ForbiddenException } from '@nestjs/common';

describe('RouterController', () => {
  let controller: RouterController;
  let service: RouterService;

  const mockRouterService = {
    getAssignments: jest.fn(),
    getPendingRequests: jest.fn(),
    assignRequest: jest.fn(),
    manualOverride: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [RouterController],
      providers: [{ provide: RouterService, useValue: mockRouterService }],
    }).compile();

    controller = module.get<RouterController>(RouterController);
    service = module.get<RouterService>(RouterService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('getAssignments should call service.getAssignments', async () => {
    mockRouterService.getAssignments.mockResolvedValue([]);
    const result = await controller.getAssignments();
    expect(service.getAssignments).toHaveBeenCalled();
    expect(result).toEqual([]);
  });

  it('getPendingRequests should call service.getPendingRequests', async () => {
    mockRouterService.getPendingRequests.mockResolvedValue([]);
    const result = await controller.getPendingRequests();
    expect(service.getPendingRequests).toHaveBeenCalled();
    expect(result).toEqual([]);
  });

  it('assign should call service.assignRequest', async () => {
    const mockReq = { user: { sub: 'admin-uuid' } };
    mockRouterService.assignRequest.mockResolvedValue({ success: true });
    const result = await controller.assign(
      'req-1',
      { type: 'emergency' },
      mockReq,
    );
    expect(service.assignRequest).toHaveBeenCalledWith(
      'req-1',
      'emergency',
      'admin-uuid',
    );
    expect(result).toEqual({ success: true });
  });

  it('override should call service.manualOverride', async () => {
    const mockReq = { user: { sub: 'admin-uuid' } };
    mockRouterService.manualOverride.mockResolvedValue({ success: true });
    const result = await controller.override(
      'req-1',
      { type: 'emergency', staffId: 'staff-1', reason: 'Coherence' },
      mockReq,
    );
    expect(service.manualOverride).toHaveBeenCalledWith(
      'req-1',
      'emergency',
      'staff-1',
      'admin-uuid',
      'Coherence',
    );
    expect(result).toEqual({ success: true });
  });

  it('override should throw ForbiddenException if user is missing', async () => {
    await expect(
      controller.override(
        'req-1',
        { type: 'emergency', staffId: 'staff-1', reason: 'Coherence' },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});
