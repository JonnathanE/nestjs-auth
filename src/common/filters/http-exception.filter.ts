import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { Request } from 'express';

interface HttpExceptionResponse {
  message?: string | string[];
  error?: string;
  statusCode?: number;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    // In some cases, the httpAdapter is not available in the constructor,
    // so it is resolved here (official Nest recommendation).
    const { httpAdapter } = this.httpAdapterHost;

    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const message = this.resolveMessage(exception, status);

    // Full log of the actual error (including the stack trace), even though we
    // send the client a generic message for unhandled errors.
    const stack = exception instanceof Error ? exception.stack : undefined;
    this.logger.error(
      `${request.method} ${request.url} -> ${status}: ${JSON.stringify(message)}`,
      stack,
    );

    const responseBody = {
      statusCode: status,
      message,
      timestamp: new Date().toISOString(),
      path: httpAdapter.getRequestUrl(request) as string,
    };

    httpAdapter.reply(ctx.getResponse(), responseBody, status);
  }

  private resolveMessage(
    exception: unknown,
    status: HttpStatus,
  ): string | string[] {
    if (exception instanceof HttpException) {
      const exceptionResponse = exception.getResponse();
      if (typeof exceptionResponse === 'string') {
        return exceptionResponse;
      }
      const { message } = exceptionResponse as HttpExceptionResponse;
      return message ?? exception.message;
    }

    // We never return the actual message of an unhandled error:
    // it could reveal internal details (paths, variable names, etc.)
    if (status === HttpStatus.INTERNAL_SERVER_ERROR) {
      return 'Internal Server Error';
    }

    return 'Unexpected error';
  }
}
