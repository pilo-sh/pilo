import { toOpenApiSchema } from '@pilo-platform/http';
import { z } from 'zod';
import { API_KEY_NAME_MAX_LENGTH } from '../../domain/api-keys.constants.js';
import {
  API_KEY_ID_EXAMPLE,
  API_KEY_PREFIX_EXAMPLE,
  RUNTIME_SCOPES,
} from './api-keys.constants.js';

export const createApiKeySchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(API_KEY_NAME_MAX_LENGTH)
    .meta({ description: 'What the key is used for.', example: 'Pilo BFF' }),
  scopes: z
    .array(z.enum(RUNTIME_SCOPES))
    .min(1)
    .meta({
      description:
        'The runtime scopes the key holds: a route answers 403 to a key without its scope. Grant the least each caller needs (ADR-013).',
      example: ['auth.flows', 'users.act', 'projects.read', 'projects.write'],
    }),
  expiresAt: z.iso
    .datetime()
    .optional()
    .meta({ description: 'Optional expiry, in the future: the key is refused afterwards.' }),
});

export const apiKeyResponseSchema = z.object({
  id: z.string().meta({ example: API_KEY_ID_EXAMPLE }),
  name: z.string(),
  prefix: z
    .string()
    .meta({ description: 'Visible beginning of the key.', example: API_KEY_PREFIX_EXAMPLE }),
  scopes: z.array(z.string()),
  allScopes: z.boolean().meta({
    description:
      'True for keys created before scopes existed: they hold every runtime scope. Replace them with scoped keys.',
  }),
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
export const API_KEY_LIST_RESPONSE_OPENAPI = toOpenApiSchema(apiKeyListResponseSchema);
