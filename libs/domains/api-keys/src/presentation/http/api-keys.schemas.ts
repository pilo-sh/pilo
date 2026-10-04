import { toOpenApiSchema } from '@pilo-platform/http';
import { z } from 'zod';
import { API_KEY_NAME_MAX_LENGTH } from '../../domain/api-keys.constants.js';
import { API_KEY_ID_EXAMPLE, API_KEY_PREFIX_EXAMPLE } from './api-keys.constants.js';

export const createApiKeySchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(API_KEY_NAME_MAX_LENGTH)
    .meta({ description: 'What the key is used for.', example: 'Pilo BFF' }),
});

export const apiKeyResponseSchema = z.object({
  id: z.string().meta({ example: API_KEY_ID_EXAMPLE }),
  name: z.string(),
  prefix: z
    .string()
    .meta({ description: 'Visible beginning of the key.', example: API_KEY_PREFIX_EXAMPLE }),
  createdAt: z.iso.datetime(),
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
