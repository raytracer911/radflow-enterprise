import { Test, TestingModule } from '@nestjs/testing';
import { RolesGuard } from './roles.guard';
import { Reflector } from '@nestjs/core';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: Reflector;

  const mockReflector = {
    getAllAndOverride: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RolesGuard,
        { provide: Reflector, useValue: mockReflector },
      ],
    }).compile();

    guard = module.get<RolesGuard>(RolesGuard);
    reflector = module.get<Reflector>(Reflector);
  });

  const createMockContext = (user?: any): ExecutionContext => {
    const request = { user };
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as any;
  };

  it('should return true if no roles are required', () => {
    mockReflector.getAllAndOverride.mockReturnValue(null);
    const context = createMockContext();
    const result = guard.canActivate(context);
    expect(result).toBe(true);
  });

  it('should throw ForbiddenException if user has no role claims', () => {
    mockReflector.getAllAndOverride.mockReturnValue(['Administrator']);
    const context = createMockContext({});
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('should return true if user has required role (as single role string)', () => {
    mockReflector.getAllAndOverride.mockReturnValue(['Administrator']);
    const context = createMockContext({ role: 'Administrator' });
    const result = guard.canActivate(context);
    expect(result).toBe(true);
  });

  it('should return true if user has required role (as roles array)', () => {
    mockReflector.getAllAndOverride.mockReturnValue(['Administrator']);
    const context = createMockContext({ roles: ['Administrator', 'Supervisor'] });
    const result = guard.canActivate(context);
    expect(result).toBe(true);
  });

  it('should throw ForbiddenException if user has incorrect role', () => {
    mockReflector.getAllAndOverride.mockReturnValue(['Administrator']);
    const context = createMockContext({ role: 'Staff' });
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });
});
