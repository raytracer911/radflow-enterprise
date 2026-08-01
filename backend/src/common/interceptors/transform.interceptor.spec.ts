import { TransformInterceptor } from './transform.interceptor';
import { ExecutionContext, CallHandler } from '@nestjs/common';
import { of } from 'rxjs';

describe('TransformInterceptor', () => {
  let interceptor: TransformInterceptor<any>;

  beforeEach(() => {
    interceptor = new TransformInterceptor();
  });

  it('should be defined', () => {
    expect(interceptor).toBeDefined();
  });

  it('should wrap successful response in standard layout', async () => {
    const mockContext = {} as ExecutionContext;
    const mockData = { id: 1, name: 'Test' };
    const mockCallHandler = {
      handle: () => of(mockData),
    } as CallHandler;

    const result = await interceptor
      .intercept(mockContext, mockCallHandler)
      .toPromise();

    expect(result).toEqual({
      success: true,
      message: 'Success',
      data: mockData,
    });
  });

  it('should bypass wrapping if data is already in standard format', async () => {
    const mockContext = {} as ExecutionContext;
    const mockData = {
      success: true,
      message: 'Custom success',
      data: { id: 2 },
    };
    const mockCallHandler = {
      handle: () => of(mockData),
    } as CallHandler;

    const result = await interceptor
      .intercept(mockContext, mockCallHandler)
      .toPromise();

    expect(result).toEqual(mockData);
  });

  it('should format null/undefined to empty object', async () => {
    const mockContext = {} as ExecutionContext;
    const mockCallHandler = {
      handle: () => of(null),
    } as CallHandler;

    const result = await interceptor
      .intercept(mockContext, mockCallHandler)
      .toPromise();

    expect(result).toEqual({
      success: true,
      message: 'Success',
      data: {},
    });
  });
});
