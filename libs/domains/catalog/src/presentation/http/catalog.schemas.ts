import { toOpenApiSchema } from '@pilo-platform/http';
import { z } from 'zod';
import {
  ALLOCATION_CADENCES,
  ALLOCATION_EXPIRATIONS,
  ALLOCATION_REASONS,
  CANCEL_TIMINGS,
  CHANGE_TIMINGS,
  ENTITLEMENT_MODES,
  ENTITLEMENT_TYPES,
  MAX_ALLOCATIONS_PER_REVISION,
  MAX_ENTITLEMENTS_PER_REVISION,
  OFFER_KINDS,
  OFFER_NAME_MAX_LENGTH,
  PRICE_INTERVALS,
  PRICE_TYPES,
  PURCHASE_STATUSES,
  SUBSCRIPTION_STATUSES,
  UNLIMITED,
} from '../../domain/catalog.constants.js';
import {
  OFFER_KEY_EXAMPLE,
  ORGANIZATION_ID_EXAMPLE,
  PRICE_ID_EXAMPLE,
  PURCHASE_ID_EXAMPLE,
  SUBSCRIPTION_ID_EXAMPLE,
} from './catalog.constants.js';

// HTTP boundary schemas: they validate shapes; the domain validates the rules.

const entitlementValueSchema = z.union([z.boolean(), z.number().int(), z.literal(UNLIMITED)]);

const entitlementSchema = z.strictObject({
  key: z.string().min(1).max(64).meta({ example: 'projects.max' }),
  type: z.enum(ENTITLEMENT_TYPES),
  mode: z.enum(ENTITLEMENT_MODES).default('SET').meta({
    description: '`SET` fixes a value; `INCREMENT` adds to a limit (e.g. extra seats).',
  }),
  value: entitlementValueSchema.meta({
    description: 'true / false, a whole number, or "unlimited".',
    example: 20,
  }),
});

const allocationSchema = z.strictObject({
  unit: z.string().min(1).max(80).meta({
    description: '`credits`, or `meter:<meter key>` for an included quantity of a meter.',
    example: 'credits',
  }),
  amount: z.number().int().positive().meta({ example: 10000 }),
  cadence: z.enum(ALLOCATION_CADENCES).meta({ description: 'Independent of the billing cadence.' }),
  expiration: z.enum(ALLOCATION_EXPIRATIONS).nullable().default(null).meta({
    description:
      'Credits only: `end_of_period` (no rollover), `never`, or `after` `expirationDays`.',
  }),
  expirationDays: z.number().int().positive().nullable().default(null),
});

const revisionContentSchema = {
  entitlements: z.array(entitlementSchema).max(MAX_ENTITLEMENTS_PER_REVISION).default([]),
  allocations: z.array(allocationSchema).max(MAX_ALLOCATIONS_PER_REVISION).default([]),
};

export const createOfferSchema = z.strictObject({
  key: z.string().min(1).max(50).meta({ example: OFFER_KEY_EXAMPLE }),
  kind: z
    .enum(OFFER_KINDS)
    .meta({ description: '`plan`: the main offer of an organization; `add_on`: on top of it.' }),
  name: z.string().trim().min(1).max(OFFER_NAME_MAX_LENGTH).meta({ example: 'Pro' }),
  ...revisionContentSchema,
});

export const updateOfferSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(OFFER_NAME_MAX_LENGTH).optional(),
    active: z
      .boolean()
      .optional()
      .meta({ description: 'false: no longer offered; existing customers keep it.' }),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'name or active is required' });

export const publishRevisionSchema = z.strictObject(revisionContentSchema);

export const migrateRevisionSchema = z.strictObject({
  fromRevisions: z
    .array(z.number().int().positive())
    .min(1)
    .meta({ example: [1] }),
  effective: z.enum(CHANGE_TIMINGS).meta({
    description:
      '`IMMEDIATE` (allocation differential) or `NEXT_PERIOD` (end of each subscription period; purchases are not moved).',
  }),
});

export const addPriceSchema = z.strictObject({
  type: z.enum(PRICE_TYPES),
  amount: z
    .number()
    .int()
    .nonnegative()
    .meta({ description: 'Minor units (2900 = 29.00).', example: 2900 }),
  currency: z.string().length(3).meta({ example: 'EUR' }),
  interval: z
    .enum(PRICE_INTERVALS)
    .nullable()
    .optional()
    .meta({ description: 'Recurring prices only.' }),
  intervalCount: z.number().int().positive().optional().meta({ example: 1 }),
});

export const setPriceActiveSchema = z.strictObject({ active: z.boolean() });

export const catalogSettingsSchema = z
  .strictObject({
    defaultPlan: z
      .strictObject({ offerKey: z.string().min(1), priceId: z.string().min(1) })
      .nullable()
      .optional()
      .meta({ description: 'Given to organizations without a plan; null removes it.' }),
    upgradeTiming: z.enum(CHANGE_TIMINGS).optional(),
    downgradeTiming: z.enum(CHANGE_TIMINGS).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'at least one setting is required' })
  .meta({ description: 'Settings left out keep their value.' });

export const subscribeSchema = z.strictObject({
  offerKey: z.string().min(1).meta({ example: OFFER_KEY_EXAMPLE }),
  priceId: z.string().min(1).meta({ example: PRICE_ID_EXAMPLE }),
  quantity: z
    .number()
    .int()
    .positive()
    .optional()
    .meta({ description: 'Add-ons only (e.g. seat packs).', example: 1 }),
});

export const changeSubscriptionSchema = z
  .strictObject({
    offerKey: z.string().min(1).optional(),
    priceId: z.string().min(1).optional(),
    quantity: z.number().int().positive().optional(),
    effective: z.enum(CHANGE_TIMINGS).optional().meta({
      description: "Defaults to the instance's upgrade or downgrade policy.",
    }),
  })
  .refine(
    (body) =>
      body.offerKey !== undefined || body.priceId !== undefined || body.quantity !== undefined,
    {
      message: 'offerKey, priceId or quantity is required',
    },
  );

export const cancelSubscriptionSchema = z.strictObject({
  effective: z.enum(CANCEL_TIMINGS).default('END_OF_PERIOD'),
});

const priceResponseSchema = z.object({
  id: z.string().meta({ example: PRICE_ID_EXAMPLE }),
  type: z.enum(PRICE_TYPES),
  amount: z.number().int(),
  currency: z.string(),
  interval: z.enum(PRICE_INTERVALS).nullable(),
  intervalCount: z.number().int(),
  active: z.boolean(),
  createdAt: z.iso.datetime(),
});

const revisionResponseSchema = z.object({
  number: z.number().int(),
  entitlements: z.array(
    z.object({
      key: z.string(),
      type: z.enum(ENTITLEMENT_TYPES),
      mode: z.enum(ENTITLEMENT_MODES),
      value: entitlementValueSchema,
    }),
  ),
  allocations: z.array(
    z.object({
      unit: z.string(),
      amount: z.number().int(),
      cadence: z.enum(ALLOCATION_CADENCES),
      expiration: z.enum(ALLOCATION_EXPIRATIONS).nullable(),
      expirationDays: z.number().int().nullable(),
    }),
  ),
  createdAt: z.iso.datetime(),
});

export const offerResponseSchema = z.object({
  id: z.string(),
  key: z.string().meta({ example: OFFER_KEY_EXAMPLE }),
  name: z.string(),
  kind: z.enum(OFFER_KINDS),
  active: z.boolean(),
  currentRevision: z.number().int().meta({ description: 'Revision offered to new customers.' }),
  revisions: z.array(revisionResponseSchema),
  prices: z.array(priceResponseSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const offerListResponseSchema = z.object({ items: z.array(offerResponseSchema) });
export const revisionResultSchema = revisionResponseSchema;
export const priceResultSchema = priceResponseSchema;
export const migrationResultSchema = z.object({
  subscriptions: z.number().int().meta({ description: 'Subscriptions moved or scheduled.' }),
  purchases: z.number().int(),
});

export const catalogSettingsResponseSchema = z.object({
  defaultPlan: z.object({ offerKey: z.string(), priceId: z.string() }).nullable(),
  upgradeTiming: z.enum(CHANGE_TIMINGS),
  downgradeTiming: z.enum(CHANGE_TIMINGS),
  updatedAt: z.iso.datetime().nullable(),
});

const offerSummarySchema = z.object({
  key: z.string(),
  name: z.string(),
  kind: z.enum(OFFER_KINDS),
});

export const subscriptionResponseSchema = z.object({
  id: z.string().meta({ example: SUBSCRIPTION_ID_EXAMPLE }),
  organizationId: z.string().meta({ example: ORGANIZATION_ID_EXAMPLE }),
  offer: offerSummarySchema,
  revision: z.number().int(),
  price: priceResponseSchema,
  quantity: z.number().int(),
  status: z.enum(SUBSCRIPTION_STATUSES),
  startedAt: z.iso.datetime(),
  currentPeriod: z.object({ start: z.iso.datetime(), end: z.iso.datetime() }),
  pendingChange: z
    .object({
      offer: offerSummarySchema,
      revision: z.number().int(),
      price: priceResponseSchema,
      quantity: z.number().int(),
      effectiveAt: z.iso.datetime(),
    })
    .nullable(),
  canceledAt: z.iso.datetime().nullable(),
  endsAt: z.iso.datetime().nullable(),
});

export const purchaseResponseSchema = z.object({
  id: z.string().meta({ example: PURCHASE_ID_EXAMPLE }),
  organizationId: z.string(),
  offer: offerSummarySchema,
  revision: z.number().int(),
  price: priceResponseSchema,
  quantity: z.number().int(),
  status: z.enum(PURCHASE_STATUSES),
  purchasedAt: z.iso.datetime(),
  refundedAt: z.iso.datetime().nullable(),
});

export const allocationResponseSchema = z.object({
  id: z.string(),
  unit: z.string(),
  amount: z.number().int(),
  reason: z.enum(ALLOCATION_REASONS),
  periodStart: z.iso.datetime(),
  periodEnd: z.iso.datetime().nullable(),
  expiresAt: z.iso.datetime().nullable(),
  subscriptionId: z.string().nullable(),
  purchaseId: z.string().nullable(),
});

const planSummarySchema = z
  .object({ key: z.string(), name: z.string(), revision: z.number().int() })
  .nullable()
  .meta({ description: 'The live plan.' });

export const entitlementsResponseSchema = z.object({
  entitlements: z.record(z.string(), entitlementValueSchema).meta({
    example: { 'projects.max': 20, 'members.max': 5, custom_domain: true },
  }),
  plan: planSummarySchema,
});

export const subscriptionListResponseSchema = z.object({
  items: z.array(subscriptionResponseSchema),
});
export const purchaseListResponseSchema = z.object({ items: z.array(purchaseResponseSchema) });
export const allocationListResponseSchema = z.object({
  items: z.array(allocationResponseSchema).meta({ description: 'Allocations in force now.' }),
});

export const commerceResponseSchema = z.object({
  entitlements: entitlementsResponseSchema.shape.entitlements,
  plan: planSummarySchema,
  subscriptions: z.array(subscriptionResponseSchema),
  purchases: z.array(purchaseResponseSchema),
  allocations: z.array(allocationResponseSchema),
});

export const CREATE_OFFER_OPENAPI = toOpenApiSchema(createOfferSchema, 'input');
export const UPDATE_OFFER_OPENAPI = toOpenApiSchema(updateOfferSchema, 'input');
export const PUBLISH_REVISION_OPENAPI = toOpenApiSchema(publishRevisionSchema, 'input');
export const MIGRATE_REVISION_OPENAPI = toOpenApiSchema(migrateRevisionSchema, 'input');
export const ADD_PRICE_OPENAPI = toOpenApiSchema(addPriceSchema, 'input');
export const SET_PRICE_ACTIVE_OPENAPI = toOpenApiSchema(setPriceActiveSchema, 'input');
export const CATALOG_SETTINGS_OPENAPI = toOpenApiSchema(catalogSettingsSchema, 'input');
export const SUBSCRIBE_OPENAPI = toOpenApiSchema(subscribeSchema, 'input');
export const CHANGE_SUBSCRIPTION_OPENAPI = toOpenApiSchema(changeSubscriptionSchema, 'input');
export const CANCEL_SUBSCRIPTION_OPENAPI = toOpenApiSchema(cancelSubscriptionSchema, 'input');
export const OFFER_RESPONSE_OPENAPI = toOpenApiSchema(offerResponseSchema);
export const OFFER_LIST_RESPONSE_OPENAPI = toOpenApiSchema(offerListResponseSchema);
export const REVISION_RESPONSE_OPENAPI = toOpenApiSchema(revisionResultSchema);
export const PRICE_RESPONSE_OPENAPI = toOpenApiSchema(priceResultSchema);
export const MIGRATION_RESPONSE_OPENAPI = toOpenApiSchema(migrationResultSchema);
export const CATALOG_SETTINGS_RESPONSE_OPENAPI = toOpenApiSchema(catalogSettingsResponseSchema);
export const SUBSCRIPTION_RESPONSE_OPENAPI = toOpenApiSchema(subscriptionResponseSchema);
export const PURCHASE_RESPONSE_OPENAPI = toOpenApiSchema(purchaseResponseSchema);
export const ENTITLEMENTS_RESPONSE_OPENAPI = toOpenApiSchema(entitlementsResponseSchema);
export const SUBSCRIPTION_LIST_RESPONSE_OPENAPI = toOpenApiSchema(subscriptionListResponseSchema);
export const PURCHASE_LIST_RESPONSE_OPENAPI = toOpenApiSchema(purchaseListResponseSchema);
export const ALLOCATION_LIST_RESPONSE_OPENAPI = toOpenApiSchema(allocationListResponseSchema);
export const COMMERCE_RESPONSE_OPENAPI = toOpenApiSchema(commerceResponseSchema);
