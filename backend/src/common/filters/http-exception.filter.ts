import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response, Request } from 'express';
import { AppLogger } from '../../logger/app-logger.service';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: AppLogger) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const exceptionResponse =
      exception instanceof HttpException
        ? exception.getResponse()
        : 'Internal server error';

    let message = 'An error occurred';
    let errors: any[] = [];

    if (typeof exceptionResponse === 'string') {
      message = exceptionResponse;
    } else if (
      typeof exceptionResponse === 'object' &&
      exceptionResponse !== null
    ) {
      const rawMessage = (exceptionResponse as any).message;
      if (Array.isArray(rawMessage)) {
        errors = rawMessage;
        message = 'Validation failed';
      } else {
        message =
          rawMessage || (exceptionResponse as any).error || 'An error occurred';
      }

      if ((exceptionResponse as any).errors) {
        errors = Array.isArray((exceptionResponse as any).errors)
          ? (exceptionResponse as any).errors
          : [(exceptionResponse as any).errors];
      }
    }

    const trace = exception instanceof Error ? exception.stack : undefined;
    const errorMessage =
      exception instanceof Error ? exception.message : String(exception);

    // Filter by status code to route to critical or warn
    if (status >= 500) {
      this.logger.critical(
        `Unhandled Exception [500+]: ${errorMessage} at ${request.method} ${request.url}`,
        'HttpExceptionFilter',
        trace,
        {
          statusCode: status,
          path: request.url,
          method: request.method,
        },
      );
    } else {
      this.logger.warn(
        `Http Client Warning [${status}]: ${errorMessage} at ${request.method} ${request.url}`,
        'HttpExceptionFilter',
      );
    }

    let code = 'SYSTEM_ERROR';
    const exceptionResponseStr = exceptionResponse
      ? typeof exceptionResponse === 'string'
        ? exceptionResponse
        : JSON.stringify(exceptionResponse)
      : '';
    const combinedMsg = errorMessage + ' ' + exceptionResponseStr;

    if (
      status === 400 ||
      message === 'Validation failed' ||
      errors.length > 0
    ) {
      code = 'VALIDATION_ERROR';
    } else if (status === 401) {
      code = 'AUTHENTICATION_ERROR';
    } else if (status === 403) {
      code = 'AUTHORIZATION_ERROR';
    } else if (status === 404) {
      code = 'NOT_FOUND';
    } else if (status === 409) {
      const isDuplicate =
        combinedMsg.toLowerCase().includes('duplicate') ||
        combinedMsg.toLowerCase().includes('unique constraint') ||
        combinedMsg.toLowerCase().includes('already exists');
      code = isDuplicate ? 'DUPLICATE_RECORD' : 'CONFLICT';
    } else if (status >= 500) {
      code = 'SYSTEM_ERROR';
    }

    let detailedMessage =
      typeof message === 'string' ? message : String(message);
    if (errors && errors.length > 0) {
      detailedMessage = errors.join(', ');
    }

    response.status(status).json({
      success: false,
      error: {
        code,
        message: detailedMessage,
      },
    });
  }
}
