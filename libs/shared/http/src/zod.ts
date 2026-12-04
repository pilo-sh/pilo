import { type PipeTransform } from '@nestjs/common';
import type { SchemaObject } from '@nestjs/swagger';
import { z } from 'zod';
import { HTTP_ERROR_CODES, MAX_REPORTED_VALIDATION_ISSUES } from './http.constants.js';
import { HttpError } from './http-error.js';
import type { InvalidField, SchemaDirection } from './http.types.js';

// Boundary validation (docs/SECURITY.md → Input validation): one Zod schema validates the
// input and documents it in OpenAPI, so both cannot drift apart.
export class ZodValidationPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const fields: InvalidField[] = result.error.issues
        .slice(0, MAX_REPORTED_VALIDATION_ISSUES)
        .map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
      const summary = fields
        .map((field) => (field.path ? `${field.path}: ${field.message}` : field.message))
        .join('; ');
      throw new HttpError(400, HTTP_ERROR_CODES.invalidRequest, `Invalid request: ${summary}`, {
        details: { fields },
      });
    }
    return result.data;
  }
}

// OpenAPI 3.1 schema objects are JSON Schema 2020-12.
export function toOpenApiSchema(schema: z.ZodType, io: SchemaDirection = 'output'): SchemaObject {
  const { $schema: _ignored, ...jsonSchema } = z.toJSONSchema(schema, {
    target: 'draft-2020-12',
    io,
    unrepresentable: 'any',
  });
  return jsonSchema as SchemaObject;
}

// A date in a query string: a UTC day (2026-11-01, its midnight) or an instant with its offset.
export function dateQueryParam(description: string) {
  return z
    .union([z.iso.date(), z.iso.datetime({ offset: true })])
    .transform((value) => new Date(value))
    .meta({ description, example: '2026-11-01' });
}

// A [from, to) range given by query parameters must not be empty.
export function isOrderedRange(range: { from?: Date; to?: Date }): boolean {
  return range.from === undefined || range.to === undefined || range.from < range.to;
}
