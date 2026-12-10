import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Inject,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { type ErrorEnvelope, HttpError, invalidCursor } from '@pilo/http';
import { InvalidPageKeyError } from '@pilo/pagination';
import { RateLimitExceededError } from '@pilo/rate-limit';
import {
  API_ERROR_CODES,
  AUTHENTICATION_FAILURE_CODES,
  ERROR_CODES_BY_STATUS,
} from './api.constants.js';
import type { MappedError } from './api.types.js';
import { AuthenticationFailures } from './authentication-failures.js';
import { requestIdOf } from './request-id.js';
import { safeError } from '@pilo/redaction';

// One stable error envelope for every failure (docs/API.md → Errors): no stack trace, SQL or
// provider detail ever reaches the response.
@Catch()
export class ErrorEnvelopeFilter implements ExceptionFilter {
  private readonly logger = new Logger('ErrorEnvelopeFilter');

  constructor(
    @Inject(AuthenticationFailures) private readonly authenticationFailures: AuthenticationFailures,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const requestId = requestIdOf(response);
    const error = this.map(exception);

    if (error.status >= 500) {
      this.logger.error({
        message: 'Unhandled error',
        requestId,
        // Never the raw error: its message may hold SQL parameters or a provider's answer (#70).
        error: safeError(exception, { withStack: true, trusted: [HttpError] }),
      });
    }

    const body: ErrorEnvelope = {
      code: error.code,
      message: error.message,
      requestId,
      ...(error.details ? { details: error.details } : {}),
    };
    response.status(error.status).set(error.headers).json(body);

    // Every authentication failure passes here once, whichever layer refused it (the instance
    // guard, or the identity domain): counted after the answer is sent (ADR-013 § 10).
    const kind = AUTHENTICATION_FAILURE_CODES[error.code];
    if (kind) {
      void this.authenticationFailures.note(
        host.switchToHttp().getRequest<Request>(),
        response,
        kind,
      );
    }
  }

  private map(exception: unknown): MappedError {
    if (exception instanceof InvalidPageKeyError) {
      // A cursor that decodes but names no place in the list asked: refused by the list's query.
      return this.map(invalidCursor());
    }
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
