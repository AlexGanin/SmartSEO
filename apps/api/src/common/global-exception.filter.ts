import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { DomainError } from './domain-error.js';

interface ErrorPayload {
  code?: unknown;
  message?: unknown;
  details?: unknown;
}

function isPrismaUniqueError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request>();
    const response = context.getResponse<Response>();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'Внутренняя ошибка сервера';
    let details: Record<string, unknown> = {};

    if (exception instanceof DomainError) {
      status = exception.status;
      code = exception.code;
      message = exception.message;
      details = exception.details;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const payload = exception.getResponse();
      if (typeof payload === 'object' && payload !== null) {
        const candidate = payload as ErrorPayload;
        code = typeof candidate.code === 'string' ? candidate.code : `HTTP_${status}`;
        message = typeof candidate.message === 'string' ? candidate.message : exception.message;
        details =
          typeof candidate.details === 'object' && candidate.details !== null
            ? (candidate.details as Record<string, unknown>)
            : {};
      } else {
        code = `HTTP_${status}`;
        message = typeof payload === 'string' ? payload : exception.message;
      }
    } else if (isPrismaUniqueError(exception)) {
      status = HttpStatus.CONFLICT;
      code = 'RESOURCE_ALREADY_EXISTS';
      message = 'Такая запись уже существует';
    }

    if (status >= 500) {
      this.logger.error(`Request ${request.requestId ?? 'unknown'} failed`);
    }

    response.status(status).json({
      error: {
        code,
        message,
        details,
        requestId: request.requestId,
      },
    });
  }
}
