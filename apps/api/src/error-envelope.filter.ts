import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { type ErrorEnvelope, HttpError } from '@pilo-platform/http';
import { RateLimitExceededError } from '@pilo-platform/rate-limit';
import { API_ERROR_CODES, ERROR_CODES_BY_STATUS } from './api.constants.js';
import type { MappedError } from './api.types.js';
import { requestIdOf } from './request-id.js';

// One stable error envelope for every failure (docs/API.md → Errors): no stack trace, SQL or
// provider detail ever reaches the response.
@Catch()
export class ErrorEnvelopeFilter implements ExceptionFilter {
  private readonly logger = new Logger('ErrorEnvelopeFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const requestId = requestIdOf(response);
    const error = this.map(exception);

    if (error.status >= 500) {
      this.logger.error({
        message: 'Unhandled error',
        requestId,
        error: exception instanceof Error ? exception.stack : String(exception),
      });
    }

    const body: ErrorEnvelope = {
      code: error.code,
      message: error.message,
      requestId,
      ...(error.details ? { details: error.details } : {}),
    };
    response.status(error.status).set(error.headers).json(body);
  }

  private map(exception: unknown): MappedError {
    if (exception instanceof HttpError) {
      const message = (exception.getResponse() as { message: string }).message;
      return {
        status: exception.getStatus(),
        code: exception.code,
        message,
        headers: exception.headers,
        details: exception.details,
      };
    }
    if (exception instanceof RateLimitExceededError) {
      return {
        status: 429,
        code: API_ERROR_CODES.rateLimited,
        message: 'Too many requests, retry later',
        headers: { 'Retry-After': String(exception.retryAfterSeconds) },
        details: { retryAfter: exception.retryAfterSeconds },
      };
    }
    if (exception instanceof HttpException && exception.getStatus() < 500) {
      // Framework errors (unknown route, malformed JSON, body too large…).
      const status = exception.getStatus();
      return {
        status,
        code: ERROR_CODES_BY_STATUS[status] ?? API_ERROR_CODES.requestError,
        message: exception.message,
        headers: {},
      };
    }
    return {
      status: 500,
      code: API_ERROR_CODES.internalError,
      message: 'Internal error',
      headers: {},
    };
  }
}
