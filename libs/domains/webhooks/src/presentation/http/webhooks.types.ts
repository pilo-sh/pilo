import type { z } from 'zod';
import type {
  createWebhookEndpointSchema,
  updateWebhookEndpointSchema,
  updateWebhookSettingsSchema,
  webhookEndpointListResponseSchema,
  webhookEndpointResponseSchema,
  webhookEndpointWithSecretResponseSchema,
  webhookEventTypesResponseSchema,
  webhookSettingsResponseSchema,
} from './webhooks.schemas.js';

export type CreateWebhookEndpointBody = z.infer<typeof createWebhookEndpointSchema>;
export type UpdateWebhookEndpointBody = z.infer<typeof updateWebhookEndpointSchema>;
export type UpdateWebhookSettingsBody = z.infer<typeof updateWebhookSettingsSchema>;
export type WebhookEndpointResponse = z.infer<typeof webhookEndpointResponseSchema>;
export type WebhookEndpointWithSecretResponse = z.infer<
  typeof webhookEndpointWithSecretResponseSchema
>;
export type WebhookEndpointListResponse = z.infer<typeof webhookEndpointListResponseSchema>;
export type WebhookEventTypesResponse = z.infer<typeof webhookEventTypesResponseSchema>;
export type WebhookSettingsResponse = z.infer<typeof webhookSettingsResponseSchema>;
