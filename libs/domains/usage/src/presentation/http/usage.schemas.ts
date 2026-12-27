import { periodSchema, toOpenApiSchema, pageInfoSchema, pageQueryShape } from '@pilo/http';
import { z } from 'zod';
import { METER_ACTIVITY_DAYS, USAGE_GROUPINGS } from '../../application/usage.constants.js';
import {
  DESCRIPTION_MAX_LENGTH,
  EXTERNAL_ID_MAX_LENGTH,
  GRANT_REASON_MAX_LENGTH,
  IDEMPOTENCY_KEY_MAX_LENGTH,
  LEDGER_KINDS,
  MAX_EVENT_ITEMS,
  MAX_RULES_PER_VERSION,
  NAME_MAX_LENGTH,
  RESERVATION_POLICIES,
  RESERVATION_REFERENCE_MAX_LENGTH,
  RESERVATION_STATUSES,
  UNIT_MAX_LENGTH,
  UNIT_NAME_MAX_LENGTH,
} from '../../domain/usage.constants.js';
import {
  METER_KEY_EXAMPLE,
  ORGANIZATION_ID_EXAMPLE,
  RESERVATION_ID_EXAMPLE,
  SOURCE_KEY_EXAMPLE,
} from './usage.constants.js';

// HTTP boundary schemas: they validate shapes; the domain validates the rules.

const dimensionsSchema = z
  .record(z.string(), z.string())
  .default({})
  .meta({
    description: 'Free key/value pairs (provider, model…), meaningless to Pilo.',
    example: { provider: 'p1', model: 'm1' },
  });
const credits = (description: string) => z.number().meta({ description });

export const defineMeterSchema = z.strictObject({
  key: z.string().min(1).max(64).meta({ example: METER_KEY_EXAMPLE }),
  unit: z.string().min(1).max(UNIT_MAX_LENGTH).meta({ example: 'token' }),
  description: z.string().max(DESCRIPTION_MAX_LENGTH).nullable().optional(),
});

export const updateMeterSchema = z
  .strictObject({
    description: z.string().max(DESCRIPTION_MAX_LENGTH).nullable().optional(),
    active: z
      .boolean()
      .optional()
      .meta({ description: 'false: events on this meter are refused.' }),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'description or active is required' });

export const registerSourceSchema = z.strictObject({
  key: z.string().min(1).max(50).meta({ example: SOURCE_KEY_EXAMPLE }),
  displayName: z.string().min(1).max(NAME_MAX_LENGTH).meta({ example: 'Product backend' }),
});

export const updateSourceSchema = z
  .strictObject({
    displayName: z.string().min(1).max(NAME_MAX_LENGTH).optional(),
    active: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'displayName or active is required' });

export const publishPricingSchema = z.strictObject({
  rules: z
    .array(
      z.strictObject({
        meter: z.string().min(1).meta({ example: METER_KEY_EXAMPLE }),
        dimensions: dimensionsSchema,
        rate: z
          .number()
          .nonnegative()
          .meta({ description: 'Credits per unit, 6 decimals at most.', example: 0.004 }),
        priority: z.number().int().default(0),
      }),
    )
    .max(MAX_RULES_PER_VERSION),
});

export const usageSettingsSchema = z.strictObject({
  unitName: z.string().min(1).max(UNIT_NAME_MAX_LENGTH).optional().meta({
    description: 'Name of the commercial unit shown to customers.',
    example: 'Acme Token',
  }),
  reservationPolicy: z.enum(RESERVATION_POLICIES).optional().meta({
    description:
      '`DENY_OVER_AVAILABLE`: a reservation fits in the available credits. `ALLOW_DEBT`: it may also use the debt limit.',
  }),
  debtLimit: z
    .number()
    .nonnegative()
    .optional()
    .meta({ description: 'In credits: how far reservations may go into debt under `ALLOW_DEBT`.' }),
  reservationDefaultTtlSeconds: z.number().int().optional().meta({ example: 3600 }),
  reservationMaxTtlSeconds: z.number().int().optional().meta({ example: 86_400 }),
});

export const grantCreditsSchema = z.strictObject({
  credits: z.number().positive().meta({ example: 500 }),
  reason: z.string().min(1).max(GRANT_REASON_MAX_LENGTH).meta({ example: 'Early access' }),
  expiresAt: z.iso.datetime().nullable().optional(),
});

export const recordUsageSchema = z.strictObject({
  source: z.string().min(1).optional().meta({
    deprecated: true,
    description:
      'Deprecated: the source is the one the API key is linked to. When sent, it must be that source.',
    example: SOURCE_KEY_EXAMPLE,
  }),
  id: z.string().min(1).max(EXTERNAL_ID_MAX_LENGTH).optional().meta({
    description:
      'Idempotency key chosen by the source, unique across the whole source (every organization). Required here or in the `Idempotency-Key` header; equal when both are sent.',
    example: 'task_123:llm',
  }),
  organizationId: z.string().min(1).meta({ example: ORGANIZATION_ID_EXAMPLE }),
  projectId: z.string().min(1).nullable().optional().meta({ description: 'For reporting.' }),
  occurredAt: z.iso.datetime(),
  items: z
    .array(
      z.strictObject({
        meter: z.string().min(1).meta({ example: METER_KEY_EXAMPLE }),
        quantity: z
          .number()
          .nonnegative()
          .meta({ description: '6 decimals at most.', example: 5420 }),
        dimensions: dimensionsSchema,
      }),
    )
    .min(1)
    .max(MAX_EVENT_ITEMS),
  reservationId: z.string().min(1).nullable().optional().meta({
    description:
      'A pending reservation of the same organization and source: the event cost counts against it. A settled, released or expired one: `RESERVATION_CLOSED`.',
    example: RESERVATION_ID_EXAMPLE,
  }),
  metadata: z.record(z.string(), z.unknown()).optional().meta({
    description:
      'Informative, not interpreted (4 KB at most). Excluded from idempotency: a retry keeps the first metadata.',
  }),
});

export const usageReportQuerySchema = z.strictObject({
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  groupBy: z.enum(USAGE_GROUPINGS).default('day'),
  ...pageQueryShape,
});

export const ledgerQuerySchema = z.strictObject({
  before: z.iso
    .datetime()
    .optional()
    .meta({ description: 'Page of entries created before this instant.' }),
});

export const usageEventsQuerySchema = z.strictObject({
  before: z.iso.datetime().optional().meta({
    description: 'Page of events recorded before this instant (`recordedAt` of the last).',
  }),
});

export const meterResponseSchema = z.object({
  key: z.string().meta({ example: METER_KEY_EXAMPLE }),
  unit: z.string(),
  description: z.string().nullable(),
  active: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const meterListItemSchema = meterResponseSchema.extend({
  activity: z.object({
    events: z
      .number()
      .int()
      .meta({
        description: `Events that used the meter over the last ${METER_ACTIVITY_DAYS} days (UTC), today included, across organizations.`,
      }),
    quantity: z.number().meta({ description: 'Quantity recorded over the same days, in `unit`.' }),
    lastEventDay: z.iso
      .date()
      .nullable()
      .meta({ description: 'UTC day of the last event, at any time; null when never used.' }),
  }),
});

export const meterListResponseSchema = z.object({ items: z.array(meterListItemSchema) });

export const sourceResponseSchema = z.object({
  key: z.string().meta({ example: SOURCE_KEY_EXAMPLE }),
  displayName: z.string(),
  active: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  credentials: z
    .array(z.string())
    .meta({ description: 'Ids of the API keys reporting for this source.' }),
});

export const pricingVersionResponseSchema = z.object({
  number: z.number().int(),
  rules: z.array(
    z.object({
      meter: z.string(),
      dimensions: z.record(z.string(), z.string()),
      rate: credits('Credits per unit.'),
      priority: z.number().int(),
    }),
  ),
  publishedAt: z.iso.datetime(),
});

export const usageSettingsResponseSchema = z.object({
  unitName: z.string(),
  reservationPolicy: z.enum(RESERVATION_POLICIES),
  debtLimit: z.number(),
  reservationDefaultTtlSeconds: z.number().int(),
  reservationMaxTtlSeconds: z.number().int(),
  updatedAt: z.iso.datetime().nullable(),
});

export const reserveCreditsSchema = z.strictObject({
  amount: z.number().positive().meta({
    description: 'Credits to engage, 6 decimals at most. Pilo does not estimate it.',
    example: 500,
  }),
  idempotencyKey: z.string().min(1).max(IDEMPOTENCY_KEY_MAX_LENGTH).optional().meta({
    description:
      'Unique across the source: a retry with the same content returns the same reservation. Required here or in the `Idempotency-Key` header; equal when both are sent.',
    example: 'op_123',
  }),
  reference: z
    .string()
    .max(RESERVATION_REFERENCE_MAX_LENGTH)
    .nullable()
    .optional()
    .meta({ description: 'Free reference of the operation, not interpreted.' }),
  expiresAt: z.iso
    .datetime()
    .nullable()
    .optional()
    .meta({ description: 'Defaults to the instance default; at most the instance maximum ahead.' }),
});

export const reservationResponseSchema = z
  .object({
    id: z.string().meta({ example: RESERVATION_ID_EXAMPLE }),
    organizationId: z.string(),
    source: z.string(),
    idempotencyKey: z.string(),
    reference: z.string().nullable(),
    status: z.enum(RESERVATION_STATUSES),
    amount: credits('Credits reserved.'),
    consumed: credits('Cost of the usage events attributed to the reservation.'),
    held: credits('What the reservation still holds of the reservable capacity.'),
    expiresAt: z.iso.datetime(),
    createdAt: z.iso.datetime(),
    closedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'CreditReservation' });

export const usageEventResponseSchema = z.object({
  id: z.string().meta({ description: 'Pilo id of the recorded event.' }),
  source: z.string(),
  eventId: z.string().meta({ description: 'The idempotency key sent by the source.' }),
  organizationId: z.string(),
  pricingVersion: z.number().int().nullable(),
  credits: credits('Credits consumed by the event.'),
  items: z.array(
    z.object({
      meter: z.string(),
      quantity: z.number(),
      dimensions: z.record(z.string(), z.string()),
      rate: z.number().nullable().meta({ description: 'null when no rule applies.' }),
      credits: z.number(),
    }),
  ),
  available: credits('Credits available after the event (negative while in debt).'),
});

export const creditsResponseSchema = z.object({
  unitName: z.string().meta({ example: 'Acme Token' }),
  available: credits('Remaining credits of grants not expired, minus debt.'),
  reserved: credits('Credits held by pending reservations.'),
  nextExpiry: z
    .object({
      at: z.iso.datetime(),
      amount: credits('Credits left in the grants expiring then.'),
    })
    .nullable()
    .meta({ description: 'The next grants to expire with credits left; null when none expires.' }),
  debt: credits('Consumption not covered by credits, repaid by the next grant.'),
  period: periodSchema
    .nullable()
    .meta({ description: 'Period of the current recurring credit allocations.' }),
  allowance: credits('Recurring credits allocated for the period.'),
  used: credits('Credits consumed during the period.'),
  included: z.array(
    z.object({
      meter: z.string(),
      amount: z.number(),
      used: z.number(),
      remaining: z.number(),
      periodStart: z.iso.datetime(),
      periodEnd: z.iso.datetime(),
    }),
  ),
});

export const ledgerResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(LEDGER_KINDS),
      credits: credits('Signed amount.'),
      grantId: z.string().nullable(),
      usageEventId: z.string().nullable(),
      createdAt: z.iso.datetime(),
    }),
  ),
});

export const adminUsageEventListResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      source: z.string(),
      eventId: z.string().meta({ description: 'The idempotency key sent by the source.' }),
      projectId: z.string().nullable(),
      occurredAt: z.iso.datetime(),
      recordedAt: z.iso.datetime(),
      pricingVersion: z.number().int().nullable(),
      credits: credits('Credits consumed by the event.'),
      items: z.array(
        z.object({
          meter: z.string(),
          quantity: z.number(),
          dimensions: z.record(z.string(), z.string()),
          rate: z.number().nullable().meta({ description: 'null when no rule applies.' }),
          credits: z.number(),
        }),
      ),
      metadata: z.record(z.string(), z.unknown()),
    }),
  ),
});

export const usageReportResponseSchema = z.object({
  groupBy: z.enum(USAGE_GROUPINGS),
  items: z.array(
    z.object({
      key: z
        .string()
        .meta({ description: 'Day (UTC), meter key or project id (empty without project).' }),
      quantity: z.number(),
      credits: z.number(),
      lines: z.number().int(),
    }),
  ),
  pageInfo: pageInfoSchema,
});

export const DEFINE_METER_OPENAPI = toOpenApiSchema(defineMeterSchema, 'input');
export const UPDATE_METER_OPENAPI = toOpenApiSchema(updateMeterSchema, 'input');
export const REGISTER_SOURCE_OPENAPI = toOpenApiSchema(registerSourceSchema, 'input');
export const UPDATE_SOURCE_OPENAPI = toOpenApiSchema(updateSourceSchema, 'input');
export const PUBLISH_PRICING_OPENAPI = toOpenApiSchema(publishPricingSchema, 'input');
export const USAGE_SETTINGS_OPENAPI = toOpenApiSchema(usageSettingsSchema, 'input');
export const GRANT_CREDITS_OPENAPI = toOpenApiSchema(grantCreditsSchema, 'input');
export const RECORD_USAGE_OPENAPI = toOpenApiSchema(recordUsageSchema, 'input');
export const METER_RESPONSE_OPENAPI = toOpenApiSchema(meterResponseSchema);
export const METER_LIST_OPENAPI = toOpenApiSchema(meterListResponseSchema);
export const SOURCE_RESPONSE_OPENAPI = toOpenApiSchema(sourceResponseSchema);
export const SOURCE_LIST_OPENAPI = toOpenApiSchema(
  z.object({ items: z.array(sourceResponseSchema) }),
);
export const PRICING_VERSION_OPENAPI = toOpenApiSchema(pricingVersionResponseSchema);
export const PRICING_VERSION_LIST_OPENAPI = toOpenApiSchema(
  z.object({ items: z.array(pricingVersionResponseSchema) }),
);
export const RESERVE_CREDITS_OPENAPI = toOpenApiSchema(reserveCreditsSchema, 'input');
export const RESERVATION_RESPONSE_OPENAPI = toOpenApiSchema(reservationResponseSchema);
export const USAGE_SETTINGS_RESPONSE_OPENAPI = toOpenApiSchema(usageSettingsResponseSchema);
export const USAGE_EVENT_RESPONSE_OPENAPI = toOpenApiSchema(usageEventResponseSchema);
export const CREDITS_RESPONSE_OPENAPI = toOpenApiSchema(creditsResponseSchema);
export const LEDGER_RESPONSE_OPENAPI = toOpenApiSchema(ledgerResponseSchema);
export const USAGE_REPORT_RESPONSE_OPENAPI = toOpenApiSchema(usageReportResponseSchema);
export const ADMIN_USAGE_EVENT_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  adminUsageEventListResponseSchema,
);
