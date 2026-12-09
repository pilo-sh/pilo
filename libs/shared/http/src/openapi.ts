import { applyDecorators } from '@nestjs/common';
import { ApiExtension, ApiQuery, ApiResponse } from '@nestjs/swagger';
import type { SchemaObject } from '@nestjs/swagger';
import type { z } from 'zod';
import {
  ERROR_CODES_EXTENSION,
  ERROR_ENVELOPE_SCHEMA,
  ERROR_RESPONSE_DESCRIPTIONS,
  RETRY_AFTER_HEADER_SCHEMA,
} from './http.constants.js';
import { toOpenApiSchema } from './zod.js';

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

// The errors a runtime route answers: by status, the codes of its domain it may carry. The
// contract lists them on each response (apps/api openapi-runtime adds the codes every runtime
// route shares), and the SDKs type them (#395). A status without a code of the domain is `[]`.
export function ApiErrorCodes(
  codes: Readonly<Record<number, readonly string[]>>,
): ReturnType<typeof applyDecorators> {
  return applyDecorators(
    ApiErrorResponses(...Object.keys(codes).map(Number)),
    ApiExtension(ERROR_CODES_EXTENSION, codes),
  );
}

// Declares a route's query parameters from the Zod schema that validates them, so the OpenAPI
// contract never drifts from what the route accepts (one parameter per property).
export function ApiQueryParams(schema: z.ZodType): ReturnType<typeof applyDecorators> {
  const { properties = {}, required = [] } = toOpenApiSchema(schema, 'input');
  return applyDecorators(
    ...Object.entries(properties).map(([name, property]) => {
      const { description, ...parameterSchema } = property as SchemaObject;
      return ApiQuery({
        name,
        required: required.includes(name),
        ...(description === undefined ? {} : { description }),
        schema: parameterSchema,
      });
    }),
  );
}
