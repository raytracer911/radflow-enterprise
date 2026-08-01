import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { AppLogger } from '../../logger/app-logger.service';
import { Request, Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: AppLogger) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const rawMessage =
      exception instanceof HttpException
        ? exception.getResponse()
        : { message: 'Internal server error' };

    const message =
      typeof rawMessage === 'object' &&
      rawMessage !== null &&
      'message' in rawMessage
        ? (rawMessage as any).message
        : rawMessage;

    const trace = exception instanceof Error ? exception.stack : undefined;
    const errorMessage =
      exception instanceof Error ? exception.message : String(exception);

    // Filter by status code to route to critical or warn
    if (status >= 500) {
      this.logger.critical(
        `Unhandled Exception [500+]: ${errorMessage} at ${request.method} ${request.url}`,
        'AllExceptionsFilter',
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
        'AllExceptionsFilter',
      );
    }

    response.status(status).json({
      statusCode: status,
      message,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }
}
