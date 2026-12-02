import { toOpenApiSchema } from '@pilo/http';
import { ID_PATTERN } from '@pilo/ids';
import { z } from 'zod';
import { WEBHOOK_DELIVERY_LIST_LIMITS } from '../../application/webhooks.constants.js';
import {
  WEBHOOK_ATTEMPT_ERRORS,
  WEBHOOK_DELIVERY_ID_PREFIX,
  WEBHOOK_DELIVERY_STATUSES,
  WEBHOOK_DESCRIPTION_MAX_LENGTH,
  WEBHOOK_DISABLED_REASONS,
  WEBHOOK_EVENT_TYPES,
  WEBHOOK_URL_MAX_LENGTH,
} from '../../domain/webhooks.constants.js';
import {
  WEBHOOK_DELIVERY_ID_EXAMPLE,
  WEBHOOK_ENDPOINT_ID_EXAMPLE,
  WEBHOOK_EVENT_ID_EXAMPLE,
  WEBHOOK_URL_EXAMPLE,
} from './webhooks.constants.js';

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

export const resendFailedWebhookDeliveriesSchema = z.strictObject({
  from: z.iso.datetime().meta({
    example: '2026-12-01T00:00:00Z',
    description: 'Deliveries created from this instant (included).',
  }),
  to: z.iso.datetime().meta({
    example: '2026-12-02T00:00:00Z',
    description: 'Until this instant (excluded); after `from`.',
  }),
});

export const resendFailedWebhookDeliveriesResponseSchema = z.object({
  resent: z.number().int().meta({ example: 12, description: 'FAILED deliveries sent again.' }),
});

export const webhookDeliveryQuerySchema = z.strictObject({
  status: z.enum(WEBHOOK_DELIVERY_STATUSES).optional(),
  cursor: z
    .string()
    .refine(
      (value) => value.startsWith(`${WEBHOOK_DELIVERY_ID_PREFIX}_`) && ID_PATTERN.test(value),
      'Expected a delivery id.',
    )
    .optional()
    .meta({ description: '`pageInfo.nextCursor` of the previous page.' }),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(WEBHOOK_DELIVERY_LIST_LIMITS.max)
    .optional()
    .meta({ description: `Default ${WEBHOOK_DELIVERY_LIST_LIMITS.default}.` }),
});

const attemptResultFields = {
  httpStatus: z
    .number()
    .int()
    .nullable()
    .meta({ example: 503, description: "The endpoint's answer; null when none came." }),
  error: z.enum(WEBHOOK_ATTEMPT_ERRORS).nullable().meta({
    description:
      'Why no answer came: ADDRESS_REFUSED (private address), UNRESOLVED (DNS), TIMEOUT (10 s), TLS_FAILED, CONNECTION_FAILED. Null when the endpoint answered.',
  }),
};

export const webhookDeliveryResponseSchema = z.object({
  id: z.string().meta({ example: WEBHOOK_DELIVERY_ID_EXAMPLE }),
  endpointId: z.string().meta({ example: WEBHOOK_ENDPOINT_ID_EXAMPLE }),
  eventId: z.string().meta({
    example: WEBHOOK_EVENT_ID_EXAMPLE,
    description: 'Sent as the `webhook-id` header: the consumer deduplicates on it.',
  }),
  eventType: z.enum(WEBHOOK_EVENT_TYPES),
  occurredAt: z.iso.datetime(),
  status: z.enum(WEBHOOK_DELIVERY_STATUSES).meta({
    description:
      'PENDING: being tried, or waiting for its next attempt; SUCCEEDED: answered with a 2xx; FAILED: every attempt failed, or its endpoint was turned off.',
  }),
  attempts: z.number().int().meta({ description: 'Attempts since it was created or resent.' }),
  nextAttemptAt: z.iso.datetime().nullable().meta({ description: 'Null unless PENDING.' }),
  lastAttemptAt: z.iso.datetime().nullable(),
  lastAttempt: z
    .object(attemptResultFields)
    .nullable()
    .meta({ description: 'The latest attempt logged, resends included; null before the first.' }),
  createdAt: z.iso.datetime(),
});

export const webhookDeliveryListResponseSchema = z.object({
  items: z.array(webhookDeliveryResponseSchema),
  pageInfo: z.object({
    nextCursor: z
      .string()
      .nullable()
      .meta({ description: 'Pass as `cursor` for the next page; null on the last page.' }),
  }),
});

export const webhookAttemptResponseSchema = z.object({
  id: z.string(),
  attemptedAt: z.iso.datetime(),
  ...attemptResultFields,
  durationMs: z.number().int(),
});

export const webhookDeliveryDetailResponseSchema = webhookDeliveryResponseSchema.extend({
  payload: z
    .object({
      type: z.enum(WEBHOOK_EVENT_TYPES),
      timestamp: z.iso.datetime(),
      data: z.record(z.string(), z.unknown()),
    })
    .meta({ description: 'The JSON body sent to the endpoint.' }),
  attemptLog: z.array(webhookAttemptResponseSchema).meta({
    description: 'Every attempt, oldest first, resends included. Never the response body.',
  }),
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
export const RESEND_FAILED_WEBHOOK_DELIVERIES_OPENAPI = toOpenApiSchema(
  resendFailedWebhookDeliveriesSchema,
);
export const RESEND_FAILED_WEBHOOK_DELIVERIES_RESPONSE_OPENAPI = toOpenApiSchema(
  resendFailedWebhookDeliveriesResponseSchema,
);
export const WEBHOOK_DELIVERY_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  webhookDeliveryListResponseSchema,
);
export const WEBHOOK_DELIVERY_DETAIL_RESPONSE_OPENAPI = toOpenApiSchema(
  webhookDeliveryDetailResponseSchema,
);
