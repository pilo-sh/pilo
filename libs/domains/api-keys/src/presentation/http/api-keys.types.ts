import type { z } from 'zod';
import type {
  apiKeyListResponseSchema,
  apiKeyResponseSchema,
  createApiKeySchema,
  createdApiKeyResponseSchema,
  updateApiKeySchema,
} from './api-keys.schemas.js';

export type CreateApiKeyBody = z.output<typeof createApiKeySchema>;
export type UpdateApiKeyBody = z.output<typeof updateApiKeySchema>;
export type ApiKeyResponse = z.infer<typeof apiKeyResponseSchema>;
export type CreatedApiKeyResponse = z.infer<typeof createdApiKeyResponseSchema>;
export type ApiKeyListResponse = z.infer<typeof apiKeyListResponseSchema>;
