import { HttpExceptionFilter } from './http-exception.filter';
import { ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { AppLogger } from '../../logger/app-logger.service';

describe('HttpExceptionFilter', () => {
  let filter: HttpExceptionFilter;
  let mockLogger: jest.Mocked<AppLogger>;

  beforeEach(() => {
    mockLogger = {
      critical: jest.fn(),
      warn: jest.fn(),
      log: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
      verbose: jest.fn(),
    } as any;

    filter = new HttpExceptionFilter(mockLogger);
  });

  it('should be defined', () => {
    expect(filter).toBeDefined();
  });

  it('should format HttpException and return correct status and body', () => {
    const status = HttpStatus.BAD_REQUEST;
    const message = 'Validation failed';
    const exception = new HttpException(message, status);

    const mockResponseJson = jest.fn();
    const mockResponseStatus = jest
      .fn()
      .mockReturnValue({ json: mockResponseJson });
    const mockRequest = { url: '/api/test', method: 'GET' };

    const mockHost = {
      switchToHttp: () => ({
        getResponse: () => ({
          status: mockResponseStatus,
        }),
        getRequest: () => mockRequest,
      }),
    } as ArgumentsHost;

    filter.catch(exception, mockHost);

    expect(mockResponseStatus).toHaveBeenCalledWith(status);
    expect(mockResponseJson).toHaveBeenCalledWith({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: message,
      },
    });
    expect(mockLogger.warn).toHaveBeenCalled();
  });

  it('should extract validation errors from class-validator exceptions', () => {
    const status = HttpStatus.BAD_REQUEST;
    const validationErrors = [
      'username should not be empty',
      'email must be a valid email',
    ];
    const exception = new HttpException(
      {
        message: validationErrors,
        error: 'Bad Request',
      },
      status,
    );

    const mockResponseJson = jest.fn();
    const mockResponseStatus = jest
      .fn()
      .mockReturnValue({ json: mockResponseJson });
    const mockRequest = { url: '/api/test', method: 'POST' };

    const mockHost = {
      switchToHttp: () => ({
        getResponse: () => ({
          status: mockResponseStatus,
        }),
        getRequest: () => mockRequest,
      }),
    } as ArgumentsHost;

    filter.catch(exception, mockHost);

    expect(mockResponseStatus).toHaveBeenCalledWith(status);
    expect(mockResponseJson).toHaveBeenCalledWith({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: validationErrors.join(', '),
      },
    });
    expect(mockLogger.warn).toHaveBeenCalled();
  });

  it('should handle non-HttpException exceptions as 500 Internal Server Error', () => {
    const exception = new Error('Database connection failed');

    const mockResponseJson = jest.fn();
    const mockResponseStatus = jest
      .fn()
      .mockReturnValue({ json: mockResponseJson });
    const mockRequest = { url: '/api/test', method: 'GET' };

    const mockHost = {
      switchToHttp: () => ({
        getResponse: () => ({
          status: mockResponseStatus,
        }),
        getRequest: () => mockRequest,
      }),
    } as ArgumentsHost;

    filter.catch(exception, mockHost);

    expect(mockResponseStatus).toHaveBeenCalledWith(
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
    expect(mockResponseJson).toHaveBeenCalledWith({
      success: false,
      error: {
        code: 'SYSTEM_ERROR',
        message: 'Internal server error',
      },
    });
    expect(mockLogger.critical).toHaveBeenCalled();
  });

  it('should handle exceptionResponse object with error field but no message', () => {
    const status = HttpStatus.BAD_REQUEST;
    const exception = new HttpException(
      {
        error: 'Custom Bad Request Error',
      },
      status,
    );

    const mockResponseJson = jest.fn();
    const mockResponseStatus = jest
      .fn()
      .mockReturnValue({ json: mockResponseJson });
    const mockRequest = { url: '/api/test', method: 'POST' };

    const mockHost = {
      switchToHttp: () => ({
        getResponse: () => ({
          status: mockResponseStatus,
        }),
        getRequest: () => mockRequest,
      }),
    } as ArgumentsHost;

    filter.catch(exception, mockHost);

    expect(mockResponseJson).toHaveBeenCalledWith({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Custom Bad Request Error',
      },
    });
  });

  it('should handle exceptionResponse containing errors array', () => {
    const status = HttpStatus.BAD_REQUEST;
    const errorsList = ['First error', 'Second error'];
    const exception = new HttpException(
      {
        message: 'Invalid parameters',
        errors: errorsList,
      },
      status,
    );

    const mockResponseJson = jest.fn();
    const mockResponseStatus = jest
      .fn()
      .mockReturnValue({ json: mockResponseJson });
    const mockRequest = { url: '/api/test', method: 'POST' };

    const mockHost = {
      switchToHttp: () => ({
        getResponse: () => ({
          status: mockResponseStatus,
        }),
        getRequest: () => mockRequest,
      }),
    } as ArgumentsHost;

    filter.catch(exception, mockHost);

    expect(mockResponseJson).toHaveBeenCalledWith({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: errorsList.join(', '),
      },
    });
  });

  it('should handle exceptionResponse containing single error value in errors field', () => {
    const status = HttpStatus.BAD_REQUEST;
    const exception = new HttpException(
      {
        message: 'Invalid parameters',
        errors: 'Single field error message',
      },
      status,
    );

    const mockResponseJson = jest.fn();
    const mockResponseStatus = jest
      .fn()
      .mockReturnValue({ json: mockResponseJson });
    const mockRequest = { url: '/api/test', method: 'POST' };

    const mockHost = {
      switchToHttp: () => ({
        getResponse: () => ({
          status: mockResponseStatus,
        }),
        getRequest: () => mockRequest,
      }),
    } as ArgumentsHost;

    filter.catch(exception, mockHost);

    expect(mockResponseJson).toHaveBeenCalledWith({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Single field error message',
      },
    });
  });
});
