import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { namedOpenApiSchemas, toOpenApiSchema } from './zod.js';

describe('named schemas of the contract', () => {
  const tag = z.object({ id: z.string() }).meta({ id: 'SpecTag' });
  const post = z
    .object({
      title: z.string(),
      tag: tag.meta({ description: 'Its tag.' }),
      other: tag.nullable(),
    })
    .meta({ id: 'SpecPost' });

  it('declares a named schema once and references it wherever it is used', () => {
    expect(toOpenApiSchema(z.object({ items: z.array(post) }))).toEqual({
      type: 'object',
      properties: { items: { type: 'array', items: { $ref: '#/components/schemas/SpecPost' } } },
      required: ['items'],
      additionalProperties: false,
    });
    expect(toOpenApiSchema(post)).toEqual({ $ref: '#/components/schemas/SpecPost' });
    const schemas = namedOpenApiSchemas();
    expect(schemas['SpecTag']).toEqual({
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
      additionalProperties: false,
    });
    expect(schemas['SpecPost']?.properties).toMatchObject({
      tag: { $ref: '#/components/schemas/SpecTag', description: 'Its tag.' },
      other: { anyOf: [{ $ref: '#/components/schemas/SpecTag' }, { type: 'null' }] },
    });
    expect(JSON.stringify(schemas)).not.toContain('$defs');
  });

  it('keeps a schema without a name inline', () => {
    expect(toOpenApiSchema(z.object({ name: z.string() }))).toEqual({
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name'],
      additionalProperties: false,
    });
  });

  it('refuses the same name for two different schemas', () => {
    const other = z.object({ other: z.string() }).meta({ id: 'SpecTag' });
    expect(() => toOpenApiSchema(z.object({ other }))).toThrow(
      'Two different schemas are named SpecTag',
    );
  });
});
