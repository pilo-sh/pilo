import { type PipeTransform } from '@nestjs/common';
import type { SchemaObject } from '@nestjs/swagger';
import { z } from 'zod';
import { HttpError } from './http-error.js';

// Boundary validation (docs/SECURITY.md → Input validation): one Zod schema validates the
// input and documents it in OpenAPI, so both cannot drift apart.
export class ZodValidationPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const details = result.error.issues
        .slice(0, 5)
        .map((issue) =>
          issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message,
        )
        .join('; ');
      throw new HttpError(400, 'INVALID_REQUEST', `Invalid request: ${details}`);
    }
    return result.data;
  }
}

// OpenAPI 3.1 schema objects are JSON Schema 2020-12.
export function toOpenApiSchema(
  schema: z.ZodType,
  io: 'input' | 'output' = 'output',
): SchemaObject {
  const { $schema: _ignored, ...jsonSchema } = z.toJSONSchema(schema, {
    target: 'draft-2020-12',
    io,
    unrepresentable: 'any',
  });
  return jsonSchema as SchemaObject;
}
