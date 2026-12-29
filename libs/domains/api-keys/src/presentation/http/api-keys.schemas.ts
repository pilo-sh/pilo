import { DATA_SCOPE_PATTERN, RUNTIME_SCOPES, toOpenApiSchema } from '@pilo/http';
import { z } from 'zod';
import { API_KEY_NAME_MAX_LENGTH } from '../../domain/api-keys.constants.js';
import { API_KEY_ID_EXAMPLE, API_KEY_PREFIX_EXAMPLE } from './api-keys.constants.js';

export const createApiKeySchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(API_KEY_NAME_MAX_LENGTH)
    .meta({ description: 'What the key is used for.', example: 'Acme BFF' }),
  scopes: z
    .array(
      z.union([
        z.enum(RUNTIME_SCOPES),
        z.string().regex(DATA_SCOPE_PATTERN).meta({
          description:
            'A data scope, `data.<collection>.read` or `data.<collection>.write`, of an existing, non-deprecated collection (ADR-014).',
          example: 'data.project-instances.read',
        }),
      ]),
    )
    .min(1)
    .meta({
      description:
        'The runtime scopes the key holds: a route answers 403 to a key without its scope. Grant the least each caller needs (ADR-013, ADR-014).',
      example: ['auth.flows', 'users.act', 'projects.read', 'projects.write'],
    }),
  expiresAt: z.iso
    .datetime()
    .optional()
    .meta({ description: 'Optional expiry, in the future: the key is refused afterwards.' }),
});

// Anything absent stays; the secret and the expiry never change here.
export const updateApiKeySchema = z
  .strictObject({
    name: createApiKeySchema.shape.name.optional(),
    scopes: createApiKeySchema.shape.scopes.optional().meta({
      description:
        'Replaces every scope the key holds, under the rules of creation. The key holds them from its next request.',
      example: ['auth.flows', 'users.act', 'emails.send'],
    }),
  })
  .refine((body) => body.name !== undefined || body.scopes !== undefined, {
    message: 'name or scopes is required',
  });

export const apiKeyResponseSchema = z.object({
  id: z.string().meta({ example: API_KEY_ID_EXAMPLE }),
  name: z.string(),
  prefix: z
    .string()
    .meta({ description: 'Visible beginning of the key.', example: API_KEY_PREFIX_EXAMPLE }),
  scopes: z.array(z.string()).meta({ description: 'The only runtime scopes the key holds.' }),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
  lastUsedAt: z.iso.datetime().nullable(),
  revokedAt: z.iso.datetime().nullable(),
});

export const createdApiKeyResponseSchema = apiKeyResponseSchema.extend({
  secret: z.string().meta({
    description: 'The API key. Returned only once: store it securely.',
    example: 'sk_k3m9x2pq...',
  }),
});

export const apiKeyListResponseSchema = z.object({ items: z.array(apiKeyResponseSchema) });

export const CREATE_API_KEY_OPENAPI = toOpenApiSchema(createApiKeySchema, 'input');
export const CREATED_API_KEY_RESPONSE_OPENAPI = toOpenApiSchema(createdApiKeyResponseSchema);
export const UPDATE_API_KEY_OPENAPI = toOpenApiSchema(updateApiKeySchema, 'input');
export const API_KEY_RESPONSE_OPENAPI = toOpenApiSchema(apiKeyResponseSchema);
export const API_KEY_LIST_RESPONSE_OPENAPI = toOpenApiSchema(apiKeyListResponseSchema);
