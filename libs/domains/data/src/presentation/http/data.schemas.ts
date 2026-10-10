import { toOpenApiSchema } from '@pilo-platform/http';
import { z } from 'zod';
import {
  COLLECTION_POLICIES,
  FIELD_TYPES,
  INSTANCE_DEFAULT_MAX_RECORDS,
  OWNER_KINDS,
} from '../../domain/data.constants.js';
import { COLLECTION_KEY_EXAMPLE } from './data.constants.js';

// HTTP boundary schemas: they validate shapes; the domain validates the rules (ADR-014 §§ 1–3).

const fieldSchema = z.strictObject({
  type: z.enum(FIELD_TYPES),
  required: z.boolean().default(false),
  unique: z
    .boolean()
    .default(false)
    .meta({ description: 'One record per value in the collection, across owners.' }),
  indexed: z.boolean().default(false).meta({ description: 'Exact lookups on this field.' }),
  auditable: z
    .boolean()
    .default(false)
    .meta({ description: 'Its values are recorded in the audit log of an audited collection.' }),
  maxLength: z
    .int()
    .positive()
    .optional()
    .meta({ description: 'Strings only; required, at most 256, when unique or indexed.' }),
  pattern: z.string().optional().meta({
    description:
      'Strings only: an RE2 regular expression (no backreference nor lookaround, 200 characters at most) that values match; anchor it with `^…$` to constrain the whole value.',
  }),
  values: z.array(z.string()).optional().meta({ description: 'Enums only: the allowed values.' }),
});

export const defineCollectionSchema = z.strictObject({
  owner: z.enum(OWNER_KINDS).meta({ description: 'What owns each record. Immutable.' }),
  onePerOwner: z
    .boolean()
    .default(false)
    .meta({ description: 'At most one record per owner (organization or project). Immutable.' }),
  policy: z.enum(COLLECTION_POLICIES).meta({
    description: 'Who reaches the records: `service`, runtime keys holding its scopes. Immutable.',
  }),
  audited: z
    .boolean()
    .default(false)
    .meta({ description: 'Writes go to the security audit log. Can be turned on, never off.' }),
  deprecated: z.boolean().default(false).meta({
    description: 'No new record nor key for it; existing ones keep working. Never undone.',
  }),
  maxRecords: z
    .int()
    .positive()
    .max(INSTANCE_DEFAULT_MAX_RECORDS)
    .optional()
    .meta({
      description: `Lowers the instance's default (${INSTANCE_DEFAULT_MAX_RECORDS}) for this collection.`,
    }),
  fields: z.record(z.string(), fieldSchema).meta({
    description:
      'By name. Evolves additively only: a new optional field, more enum values, a larger maxLength.',
  }),
});

const fieldResponseSchema = z.object({
  type: z.enum(FIELD_TYPES),
  required: z.boolean(),
  unique: z.boolean(),
  indexed: z.boolean(),
  auditable: z.boolean(),
  maxLength: z.int().optional(),
  pattern: z.string().optional(),
  values: z.array(z.string()).optional(),
});

export const collectionResponseSchema = z.object({
  key: z.string().meta({ example: COLLECTION_KEY_EXAMPLE }),
  owner: z.enum(OWNER_KINDS),
  onePerOwner: z.boolean(),
  policy: z.enum(COLLECTION_POLICIES),
  audited: z.boolean(),
  deprecated: z.boolean(),
  maxRecords: z.int(),
  fields: z.record(z.string(), fieldResponseSchema),
  version: z.int().meta({ description: 'Grows with each change of the definition.' }),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const DEFINE_COLLECTION_OPENAPI = toOpenApiSchema(defineCollectionSchema, 'input');
export const COLLECTION_RESPONSE_OPENAPI = toOpenApiSchema(collectionResponseSchema);
export const COLLECTION_LIST_OPENAPI = toOpenApiSchema(
  z.object({ items: z.array(collectionResponseSchema) }),
);
