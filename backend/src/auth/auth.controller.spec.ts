import { Test, TestingModule } from '@nestjs/testing';
import {
  AuthController,
  LoginDto,
  RegisterDto,
  RefreshDto,
  LogoutDto,
  ChangePasswordDto,
  ForgotPasswordDto,
} from './auth.controller';
import { AuthService } from './auth.service';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';

describe('AuthController', () => {
  let controller: AuthController;
  let service: AuthService;

  const mockAuthService = {
    login: jest.fn(),
    register: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
    changePassword: jest.fn(),
    forgotPassword: jest.fn(),
    updateFcmToken: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: mockAuthService }],
    }).compile();

    controller = module.get<AuthController>(AuthController);
    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('login', () => {
    it('should call authService.login', async () => {
      const dto: LoginDto = { username: 'user', password: 'password' };
      mockAuthService.login.mockResolvedValue({ accessToken: 'token' });
      const result = await controller.login(dto);
      expect(service.login).toHaveBeenCalledWith('user', 'password');
      expect(result).toEqual({ accessToken: 'token' });
    });

    it('should throw BadRequestException if missing username or password', async () => {
      await expect(
        controller.login({ username: '', password: '' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('register', () => {
    it('should call authService.register', async () => {
      const dto: RegisterDto = {
        username: 'new',
        email: 'n@r.com',
        passwordHash: 'P123!4567890',
        roleName: 'Staff',
      };
      mockAuthService.register.mockResolvedValue({ id: 'uuid' });
      const result = await controller.register(dto);
      expect(service.register).toHaveBeenCalledWith({
        username: dto.username,
        email: dto.email,
        password: dto.passwordHash,
        passwordHash: dto.passwordHash,
        roleName: dto.roleName,
        roleId: undefined,
        staffId: undefined,
      });
      expect(result).toEqual({ id: 'uuid' });
    });
  });

  describe('refresh', () => {
    it('should call authService.refresh', async () => {
      const dto: RefreshDto = { refreshToken: 'token' };
      mockAuthService.refresh.mockResolvedValue({ accessToken: 'new-token' });
      const result = await controller.refresh(dto);
      expect(service.refresh).toHaveBeenCalledWith('token');
      expect(result).toEqual({ accessToken: 'new-token' });
    });
  });

  describe('logout', () => {
    it('should call authService.logout', async () => {
      const dto: LogoutDto = { refreshToken: 'token' };
      mockAuthService.logout.mockResolvedValue({ success: true });
      const result = await controller.logout(dto);
      expect(service.logout).toHaveBeenCalledWith('token');
      expect(result).toEqual({ success: true });
    });
  });

  describe('changePassword', () => {
    it('should call authService.changePassword', async () => {
      const dto: ChangePasswordDto = { oldPassword: 'old', newPassword: 'new' };
      mockAuthService.changePassword.mockResolvedValue({ success: true });
      const mockReq = { user: { sub: 'user-uuid' } };
      const result = await controller.changePassword(mockReq, dto);
      expect(service.changePassword).toHaveBeenCalledWith(
        'user-uuid',
        'old',
        'new',
      );
      expect(result).toEqual({ success: true });
    });

    it('should throw UnauthorizedException if no user sub in request', async () => {
      const dto: ChangePasswordDto = { oldPassword: 'old', newPassword: 'new' };
      const mockReq = {};
      await expect(controller.changePassword(mockReq, dto)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('forgotPassword', () => {
    it('should call authService.forgotPassword', async () => {
      const dto: ForgotPasswordDto = { email: 'e@r.com' };
      mockAuthService.forgotPassword.mockResolvedValue({ success: true });
      const result = await controller.forgotPassword(dto);
      expect(service.forgotPassword).toHaveBeenCalledWith('e@r.com');
      expect(result).toEqual({ success: true });
    });
  });

  describe('updateFcmToken', () => {
    it('should call authService.updateFcmToken', async () => {
      const mockReq = { user: { sub: 'user-uuid' } };
      mockAuthService.updateFcmToken.mockResolvedValue({ success: true });
      const result = await controller.updateFcmToken(mockReq, {
        token: 'token',
      });
      expect(service.updateFcmToken).toHaveBeenCalledWith('user-uuid', 'token');
      expect(result).toEqual({ success: true });
    });

    it('should throw UnauthorizedException if user is missing', async () => {
      await expect(
        controller.updateFcmToken({}, { token: 'token' }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });
});
