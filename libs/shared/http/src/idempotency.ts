import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import type { Request } from 'express';
import { HTTP_ERROR_CODES, IDEMPOTENCY_KEY_HEADER } from './http.constants.js';
import { HttpError } from './http-error.js';

// The idempotency key of a create that may be retried (docs/API.md → Idempotency): sent in the
// `Idempotency-Key` header, in the body field that has always carried it, or in both when they
// are equal.

function extractIdempotencyKey(_data: unknown, context: ExecutionContext): string | undefined {
  return context.switchToHttp().getRequest<Request>().header(IDEMPOTENCY_KEY_HEADER)?.trim();
}

// Parameter decorator: the `Idempotency-Key` header, when the caller sent one.
export const IdempotencyKey = createParamDecorator(extractIdempotencyKey);

export function ApiIdempotencyKeyHeader(field: string): MethodDecorator & ClassDecorator {
  return ApiHeader({
    name: IDEMPOTENCY_KEY_HEADER,
    required: false,
    description: `The idempotency key of the request: the same as \`${field}\` in the body. One of the two is required; when both are sent they must be equal (\`400\` otherwise).`,
    example: 'op_123',
  });
}

function refused(field: string, message: string): HttpError {
  return new HttpError(
    400,
    HTTP_ERROR_CODES.invalidRequest,
    `Invalid request: ${field}: ${message}`,
    {
      details: { fields: [{ path: field, message }] },
    },
  );
}

// The key a request carries, whichever way it was sent. `field` names the body field in errors.
export function idempotencyKeyOf(
  header: string | undefined,
  body: string | undefined,
  field: string,
  maxLength: number,
): string {
  if (header !== undefined && (header === '' || header.length > maxLength)) {
    throw refused(field, `The ${IDEMPOTENCY_KEY_HEADER} header holds 1 to ${maxLength} characters`);
  }
  if (header !== undefined && body !== undefined && header !== body) {
    throw refused(field, `The ${IDEMPOTENCY_KEY_HEADER} header and the body's ${field} differ`);
  }
  const key = header ?? body;
  if (key === undefined) {
    throw refused(field, `Required, here or in the ${IDEMPOTENCY_KEY_HEADER} header`);
  }
  return key;
}
