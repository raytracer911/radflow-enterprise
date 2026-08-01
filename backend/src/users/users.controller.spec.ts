import { Test, TestingModule } from '@nestjs/testing';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

describe('UsersController', () => {
  let controller: UsersController;
  let service: UsersService;

  const mockUsersService = {
    findAll: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    deactivate: jest.fn(),
    reactivate: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        {
          provide: UsersService,
          useValue: mockUsersService,
        },
      ],
    }).compile();

    controller = module.get<UsersController>(UsersController);
    service = module.get<UsersService>(UsersService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAll', () => {
    it('should return a paginated list of users', async () => {
      const mockResult = {
        data: [{ id: 'user-uuid', username: 'john' }],
        meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
      };
      mockUsersService.findAll.mockResolvedValue(mockResult);

      const result = await controller.findAll({ page: 1, limit: 20 });
      expect(result).toEqual(mockResult);
      expect(service.findAll).toHaveBeenCalledWith(1, 20);
    });
  });

  describe('findOne', () => {
    it('should return a user record by ID', async () => {
      const mockUser = { id: 'user-uuid', username: 'john' };
      mockUsersService.findOne.mockResolvedValue(mockUser);

      const result = await controller.findOne('user-uuid');
      expect(result).toEqual(mockUser);
      expect(service.findOne).toHaveBeenCalledWith('user-uuid');
    });
  });

  describe('create', () => {
    it('should create a new user profile', async () => {
      const mockUser = {
        id: 'user-uuid',
        username: 'john',
        roleId: 'role-uuid',
      };
      mockUsersService.create.mockResolvedValue(mockUser);

      const mockReq = { user: { sub: 'admin-uuid' } };
      const dto = {
        username: 'john',
        email: 'john@radflow.com',
        password: 'Password123!',
        roleId: 'role-uuid',
      };

      const result = await controller.create(mockReq, dto);
      expect(result).toEqual(mockUser);
      expect(service.create).toHaveBeenCalledWith(
        'admin-uuid',
        {
          username: dto.username,
          email: dto.email,
          passwordHash: dto.password,
          roleId: dto.roleId,
        },
        expect.any(String),
        expect.any(String),
      );
    });
  });

  describe('update', () => {
    it('should update user profile details', async () => {
      const mockUser = { id: 'user-uuid', username: 'john-updated' };
      mockUsersService.update.mockResolvedValue(mockUser);

      const mockReq = { user: { sub: 'admin-uuid' } };
      const dto = { username: 'john-updated' };

      const result = await controller.update(mockReq, 'user-uuid', dto);
      expect(result).toEqual(mockUser);
      expect(service.update).toHaveBeenCalledWith(
        'admin-uuid',
        'user-uuid',
        {
          username: dto.username,
          email: undefined,
          passwordHash: undefined,
          roleId: undefined,
        },
        expect.any(String),
        expect.any(String),
      );
    });
  });

  describe('deactivate', () => {
    it('should deactivate a user profile', async () => {
      const mockUser = { id: 'user-uuid', isActive: false };
      mockUsersService.deactivate.mockResolvedValue(mockUser);

      const mockReq = { user: { sub: 'admin-uuid' } };
      const result = await controller.deactivate(mockReq, 'user-uuid');
      expect(result).toEqual(mockUser);
      expect(service.deactivate).toHaveBeenCalledWith(
        'admin-uuid',
        'user-uuid',
        expect.any(String),
        expect.any(String),
      );
    });
  });

  describe('reactivate', () => {
    it('should reactivate a deactivated user profile', async () => {
      const mockUser = { id: 'user-uuid', isActive: true };
      mockUsersService.reactivate.mockResolvedValue(mockUser);

      const mockReq = { user: { sub: 'admin-uuid' } };
      const result = await controller.reactivate(mockReq, 'user-uuid');
      expect(result).toEqual(mockUser);
      expect(service.reactivate).toHaveBeenCalledWith(
        'admin-uuid',
        'user-uuid',
        expect.any(String),
        expect.any(String),
      );
    });
  });
});
