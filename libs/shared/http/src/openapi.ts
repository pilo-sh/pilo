import { applyDecorators } from '@nestjs/common';
import { ApiResponse, type SchemaObject } from '@nestjs/swagger';

export const ERROR_ENVELOPE_SCHEMA: SchemaObject = {
  type: 'object',
  required: ['code', 'message', 'requestId'],
  properties: {
    code: { type: 'string', description: 'Stable, machine-readable error code.' },
    message: { type: 'string', description: 'Human-readable message.' },
    requestId: { type: 'string', description: 'Correlation ID of the request.' },
  },
  example: {
    code: 'INVALID_REQUEST',
    message: 'Invalid request: email: Invalid email address',
    requestId: 'req_01jabc',
  },
};

const DESCRIPTIONS: Record<number, string> = {
  400: 'Invalid request (`INVALID_REQUEST`, `CLIENT_IP_REQUIRED`).',
  401: 'Missing or invalid service credentials (`UNAUTHENTICATED`).',
  404: 'Resource not found.',
  409: 'Business or resource conflict.',
  429: 'Rate limit exceeded (`RATE_LIMITED`); see the `Retry-After` header.',
  500: 'Internal error (`INTERNAL_ERROR`).',
};

export const ApiErrorResponses = (...statuses: number[]) =>
  applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({
        status,
        description: DESCRIPTIONS[status] ?? 'Error.',
        content: { 'application/json': { schema: ERROR_ENVELOPE_SCHEMA } },
        ...(status === 429
          ? {
              headers: {
                'Retry-After': { description: 'Seconds to wait.', schema: { type: 'integer' } },
              },
            }
          : {}),
      }),
    ),
  );
