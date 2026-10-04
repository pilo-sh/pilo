import { applyDecorators } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import {
  ERROR_ENVELOPE_SCHEMA,
  ERROR_RESPONSE_DESCRIPTIONS,
  RETRY_AFTER_HEADER_SCHEMA,
} from './http.constants.js';

export function ApiErrorResponses(...statuses: number[]): ReturnType<typeof applyDecorators> {
  return applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({
        status,
        description: ERROR_RESPONSE_DESCRIPTIONS[status] ?? 'Error.',
        content: { 'application/json': { schema: ERROR_ENVELOPE_SCHEMA } },
        ...(status === 429 ? { headers: RETRY_AFTER_HEADER_SCHEMA } : {}),
      }),
    ),
  );
}
