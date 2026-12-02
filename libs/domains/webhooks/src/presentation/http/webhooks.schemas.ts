import { toOpenApiSchema } from '@pilo/http';
import { z } from 'zod';
import {
  WEBHOOK_DESCRIPTION_MAX_LENGTH,
  WEBHOOK_DISABLED_REASONS,
  WEBHOOK_EVENT_TYPES,
  WEBHOOK_URL_MAX_LENGTH,
} from '../../domain/webhooks.constants.js';
import { WEBHOOK_ENDPOINT_ID_EXAMPLE, WEBHOOK_URL_EXAMPLE } from './webhooks.constants.js';

const urlSchema = z.string().min(1).max(WEBHOOK_URL_MAX_LENGTH).meta({
  example: WEBHOOK_URL_EXAMPLE,
  description:
    'HTTPS, without credentials; private, loopback and link-local addresses are refused unless the instance allows private addresses (then plain HTTP is accepted too).',
});
const eventTypesSchema = z
  .array(z.string())
  .min(1)
  .meta({
    example: ['subscription.started', 'subscription.ended'],
    description: 'Event types sent to this endpoint; no wildcard (see GET …/event-types).',
  });
const descriptionSchema = z.string().max(WEBHOOK_DESCRIPTION_MAX_LENGTH).nullable();

export const createWebhookEndpointSchema = z.strictObject({
  url: urlSchema,
  description: descriptionSchema.optional(),
  eventTypes: eventTypesSchema,
});

export const updateWebhookEndpointSchema = z.strictObject({
  url: urlSchema.optional(),
  description: descriptionSchema.optional(),
  eventTypes: eventTypesSchema.optional(),
  enabled: z.boolean().optional().meta({
    description: 'false turns the endpoint off; true turns it back on and clears its failures.',
  }),
});

export const updateWebhookSettingsSchema = z.strictObject({
  allowPrivateAddresses: z.boolean().meta({
    description: 'For a developer testing on localhost. Off by default.',
  }),
});

export const webhookEndpointResponseSchema = z.object({
  id: z.string().meta({ example: WEBHOOK_ENDPOINT_ID_EXAMPLE }),
  url: z.string().meta({ example: WEBHOOK_URL_EXAMPLE }),
  description: z.string().nullable(),
  eventTypes: z.array(z.enum(WEBHOOK_EVENT_TYPES)),
  enabled: z.boolean(),
  disabledReason: z.enum(WEBHOOK_DISABLED_REASONS).nullable().meta({
    description: 'MANUAL: turned off by an admin; FAILING: its deliveries kept failing.',
  }),
  failingSince: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const webhookEndpointWithSecretResponseSchema = webhookEndpointResponseSchema.extend({
  secret: z.string().meta({
    example: 'whsec_dGhpcyBpcyBhbiBleGFtcGxlIHNlY3JldCBvbmx5',
    description:
      'Standard Webhooks signing secret, shown only now. It is never returned again; rotate it to get a new one.',
  }),
});

export const webhookEndpointListResponseSchema = z.object({
  items: z.array(webhookEndpointResponseSchema),
});

export const webhookEventTypesResponseSchema = z.object({
  items: z.array(z.enum(WEBHOOK_EVENT_TYPES)),
});

export const webhookSettingsResponseSchema = z.object({
  allowPrivateAddresses: z.boolean(),
  updatedAt: z.iso.datetime().nullable(),
});

export const CREATE_WEBHOOK_ENDPOINT_OPENAPI = toOpenApiSchema(createWebhookEndpointSchema);
export const UPDATE_WEBHOOK_ENDPOINT_OPENAPI = toOpenApiSchema(updateWebhookEndpointSchema);
export const UPDATE_WEBHOOK_SETTINGS_OPENAPI = toOpenApiSchema(updateWebhookSettingsSchema);
export const WEBHOOK_ENDPOINT_RESPONSE_OPENAPI = toOpenApiSchema(webhookEndpointResponseSchema);
export const WEBHOOK_ENDPOINT_WITH_SECRET_RESPONSE_OPENAPI = toOpenApiSchema(
  webhookEndpointWithSecretResponseSchema,
);
export const WEBHOOK_ENDPOINT_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  webhookEndpointListResponseSchema,
);
export const WEBHOOK_EVENT_TYPES_RESPONSE_OPENAPI = toOpenApiSchema(
  webhookEventTypesResponseSchema,
);
export const WEBHOOK_SETTINGS_RESPONSE_OPENAPI = toOpenApiSchema(webhookSettingsResponseSchema);
