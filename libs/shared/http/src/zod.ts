import { type PipeTransform } from '@nestjs/common';
import type { SchemaObject } from '@nestjs/swagger';
import { z } from 'zod';
import {
  HTTP_ERROR_CODES,
  MAX_REPORTED_VALIDATION_ISSUES,
  NAMED_SCHEMA_SOURCES,
  OPENAPI_SCHEMA_REF_PREFIX,
  ZOD_DEFINITION_REF_PREFIX,
} from './http.constants.js';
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

// Schemas given a name (`.meta({ id: 'Organization' })`) are declared once in the contract's
// `components.schemas` and referenced wherever they are used (#395): Zod writes a reference to
// its own definitions, rewritten here to the contract's.
function withContractRefs<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item: unknown) => withContractRefs(item)) as T;
  }
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]: [string, unknown]) => [
      key,
      key === '$ref' && typeof entry === 'string' && entry.startsWith(ZOD_DEFINITION_REF_PREFIX)
        ? `${OPENAPI_SCHEMA_REF_PREFIX}${entry.slice(ZOD_DEFINITION_REF_PREFIX.length)}`
        : withContractRefs(entry),
    ]),
  ) as T;
}

// A name is one schema: the same name for two different ones is a mistake of the declaring code
// (two domains choosing the same name, or a named schema read as an input that differs from the
// answer it describes).
function declareNamedSchema(name: string, source: string): void {
  const known = NAMED_SCHEMA_SOURCES.get(name);
  if (known !== undefined && known !== source) {
    throw new Error(`Two different schemas are named ${name}`);
  }
  NAMED_SCHEMA_SOURCES.set(name, source);
}

// OpenAPI 3.1 schema objects are JSON Schema 2020-12. A named schema found inside becomes a
// reference to `components.schemas`, whose content namedOpenApiSchemas() gives.
export function toOpenApiSchema(schema: z.ZodType, io: SchemaDirection = 'output'): SchemaObject {
  const {
    $schema: _ignored,
    $defs: definitions = {},
    ...jsonSchema
  } = z.toJSONSchema(schema, {
    target: 'draft-2020-12',
    io,
    unrepresentable: 'any',
  });
  for (const [name, definition] of Object.entries(definitions)) {
    declareNamedSchema(name, JSON.stringify(definition));
  }
  return withContractRefs(jsonSchema) as SchemaObject;
}

// Every named schema declared so far, by name, as an answer describes it.
export function namedOpenApiSchemas(): Record<string, SchemaObject> {
  const { schemas } = z.toJSONSchema(z.globalRegistry, {
    target: 'draft-2020-12',
    io: 'output',
    unrepresentable: 'any',
    uri: (name) => `${OPENAPI_SCHEMA_REF_PREFIX}${name}`,
  });
  return Object.fromEntries(
    Object.entries(schemas)
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([name, { $schema: _ignored, $id: _name, ...schema }]) => [
        name,
        schema as SchemaObject,
      ]),
  );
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
