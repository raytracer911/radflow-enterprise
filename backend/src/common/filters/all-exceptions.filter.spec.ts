import { Test, TestingModule } from '@nestjs/testing';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { AppLogger } from '../../logger/app-logger.service';
import { ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';

describe('AllExceptionsFilter', () => {
  let filter: AllExceptionsFilter;
  let logger: AppLogger;

  const mockLogger = {
    critical: jest.fn(),
    warn: jest.fn(),
  };

  const mockResponse = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
  };

  const mockRequest = {
    url: '/test-route',
    method: 'GET',
  };

  const mockArgumentsHost = {
    switchToHttp: jest.fn().mockReturnValue({
      getResponse: () => mockResponse,
      getRequest: () => mockRequest,
    }),
  } as unknown as ArgumentsHost;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AllExceptionsFilter,
        { provide: AppLogger, useValue: mockLogger },
      ],
    }).compile();

    filter = module.get<AllExceptionsFilter>(AllExceptionsFilter);
    logger = module.get<AppLogger>(AppLogger);
  });

  it('should be defined', () => {
    expect(filter).toBeDefined();
  });

  it('should catch HttpExceptions and log them as warn if status < 500', () => {
    const exception = new HttpException(
      'Bad Request Claim',
      HttpStatus.BAD_REQUEST,
    );

    filter.catch(exception, mockArgumentsHost);

    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Http Client Warning [400]'),
      'AllExceptionsFilter',
    );
    expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(mockResponse.json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Bad Request Claim',
      }),
    );
  });

  it('should catch unhandled errors and log them as critical with 500 status', () => {
    const exception = new Error('Database crash');

    filter.catch(exception, mockArgumentsHost);

    expect(logger.critical).toHaveBeenCalledWith(
      expect.stringContaining('Unhandled Exception [500+]'),
      'AllExceptionsFilter',
      exception.stack,
      expect.any(Object),
    );
    expect(mockResponse.status).toHaveBeenCalledWith(
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
  });
});
