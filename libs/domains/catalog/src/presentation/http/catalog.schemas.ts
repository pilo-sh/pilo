import { ID_PATTERN } from '@pilo/ids';
import {
  dateQueryParam,
  isOrderedRange,
  periodSchema,
  toOpenApiSchema,
  pageInfoSchema,
  pageQueryShape,
} from '@pilo/http';
import { SALES_LIST_LIMITS } from '../../application/catalog.constants.js';
import { z } from 'zod';
import {
  ALLOCATION_CADENCES,
  ALLOCATION_EXPIRATIONS,
  ALLOCATION_REASONS,
  CANCEL_TIMINGS,
  CANCELLATION_COMMENT_MAX_LENGTH,
  CANCELLATION_REASONS,
  CHANGE_TIMINGS,
  ENTITLEMENT_MODES,
  ENTITLEMENT_TYPES,
  GROUP_SELECTIONS,
  MAX_ALLOCATIONS_PER_REVISION,
  MAX_HIGHLIGHTS,
  MAX_ENTITLEMENTS_PER_REVISION,
  METADATA_KEY_PATTERN,
  METADATA_KEYS_MAX,
  METADATA_VALUE_MAX_LENGTH,
  PRODUCT_KINDS,
  PRODUCT_VISIBILITIES,
  PRODUCT_NAME_MAX_LENGTH,
  PRICE_INTERVALS,
  PRICE_TYPES,
  PURCHASE_ID_PREFIX,
  PURCHASE_STATUSES,
  SALES_SUBSCRIPTION_STATUSES,
  SUBSCRIPTION_ID_PREFIX,
  SUBSCRIPTION_MANAGEMENTS,
  SUBSCRIPTION_STATUSES,
  TRIAL_DAYS_MAX,
  UNLIMITED,
} from '../../domain/catalog.constants.js';
import {
  GROUP_KEY_EXAMPLE,
  LOCALE_EXAMPLE,
  MARKET_KEY_EXAMPLE,
  PRODUCT_KEY_EXAMPLE,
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

const metadataSchema = z
  .record(z.string().regex(METADATA_KEY_PATTERN), z.string().max(METADATA_VALUE_MAX_LENGTH))
  .refine((metadata) => Object.keys(metadata).length <= METADATA_KEYS_MAX, {
    message: `metadata holds at most ${METADATA_KEYS_MAX} keys`,
  })
  .meta({
    description:
      'Your own key-value pairs (an icon key, a CMS id…), returned as is and never read by Pilo: at most 50 keys of 1 to 40 letters, digits, `_`, `.` or `-`, and string values of 500 characters at most. Given, it replaces the whole map.',
    example: { icon: 'rocket', cmsId: '4821' },
  });
const metadataResponseSchema = z
  .record(z.string(), z.string())
  .meta({ description: 'Your own key-value pairs, as you set them.' });
const trialDaysSchema = z.number().int().min(1).max(TRIAL_DAYS_MAX).nullable().meta({
  description:
    'Days of free trial before the first paid period, recurring prices only; null: none. An organization gets one trial per product: a former subscriber starts paid. Changing it only affects later sales.',
  example: 14,
});
const productVisibilitySchema = z.enum(PRODUCT_VISIBILITIES).meta({
  description:
    'PUBLIC (default): listed by the runtime catalog. PRIVATE: left out of the list (still readable by its key), sold through a checkout link or assigned by the admin only.',
});

export const createProductSchema = z.strictObject({
  key: z.string().min(1).max(50).meta({ example: PRODUCT_KEY_EXAMPLE }),
  kind: z.enum(PRODUCT_KINDS).meta({
    description:
      'Descriptive only (plan, module or add-on, service). How products combine is set by their group.',
  }),
  name: z.string().trim().min(1).max(PRODUCT_NAME_MAX_LENGTH).meta({
    description: 'Internal name; customers see translations.',
    example: 'Pro',
  }),
  groupKey: z.string().min(1).nullable().optional().meta({ example: GROUP_KEY_EXAMPLE }),
  metadata: metadataSchema.optional(),
  visibility: productVisibilitySchema.optional(),
  ...revisionContentSchema,
});

export const updateProductSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(PRODUCT_NAME_MAX_LENGTH).optional(),
    active: z
      .boolean()
      .optional()
      .meta({ description: 'false: no longer offered; existing customers keep it.' }),
    groupKey: z
      .string()
      .min(1)
      .nullable()
      .optional()
      .meta({ description: 'Products never sold only.' }),
    metadata: metadataSchema.optional(),
    visibility: productVisibilitySchema.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'name, active, groupKey, metadata or visibility is required',
  });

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
  marketKey: z.string().min(1).nullable().optional().meta({
    description: 'Market of the price; none for the default price.',
    example: MARKET_KEY_EXAMPLE,
  }),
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
  trialDays: trialDaysSchema.optional(),
  metadata: metadataSchema.optional(),
});

export const updatePriceSchema = z
  .strictObject({
    active: z
      .boolean()
      .optional()
      .meta({ description: 'false: withdrawn; existing subscriptions keep it.' }),
    trialDays: trialDaysSchema.optional(),
    metadata: metadataSchema.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'active, trialDays or metadata is required',
  });

export const catalogSettingsSchema = z
  .strictObject({
    primaryGroupKey: z.string().min(1).nullable().optional().meta({
      description: "Group whose active product is the organization's primary product.",
      example: GROUP_KEY_EXAMPLE,
    }),
    defaultLocale: z.string().min(2).max(10).optional().meta({ example: LOCALE_EXAMPLE }),
    supportedLocales: z
      .array(z.string().min(2).max(10))
      .optional()
      .meta({ example: ['fr-FR', 'en-US'] }),
    upgradeTiming: z.enum(CHANGE_TIMINGS).optional(),
    downgradeTiming: z.enum(CHANGE_TIMINGS).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'at least one setting is required' })
  .meta({ description: 'Settings left out keep their value.' });

export const createGroupSchema = z.strictObject({
  key: z.string().min(1).max(50).meta({ example: GROUP_KEY_EXAMPLE }),
  name: z.string().trim().min(1).max(PRODUCT_NAME_MAX_LENGTH).meta({ example: 'Main plan' }),
  selection: z.enum(GROUP_SELECTIONS).meta({
    description:
      '`SINGLE`: one active product of the group per organization (subscription or purchase); `MULTIPLE`: any.',
  }),
});

export const updateGroupSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(PRODUCT_NAME_MAX_LENGTH).optional(),
    defaultProduct: z
      .strictObject({ productKey: z.string().min(1), priceId: z.string().min(1) })
      .nullable()
      .optional()
      .meta({
        description:
          'SINGLE groups: given to organizations with nothing active in the group; null removes it.',
      }),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'name or defaultProduct is required',
  });

export const createMarketSchema = z.strictObject({
  key: z.string().min(1).max(32).meta({ example: MARKET_KEY_EXAMPLE }),
  name: z.string().trim().min(1).max(PRODUCT_NAME_MAX_LENGTH).meta({ example: 'France' }),
  countries: z
    .array(z.string().length(2))
    .meta({ description: 'ISO 3166-1 alpha-2.', example: ['FR'] }),
  currency: z
    .string()
    .length(3)
    .meta({ description: 'Never changes once created.', example: 'EUR' }),
});

export const updateMarketSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(PRODUCT_NAME_MAX_LENGTH).optional(),
    countries: z.array(z.string().length(2)).optional(),
    active: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'at least one field is required' });

export const translationSchema = z.strictObject({
  name: z.string().trim().min(1).max(100).meta({ example: 'Facturation + Stock' }),
  shortDescription: z.string().max(300).nullable().default(null),
  description: z.string().max(5000).nullable().default(null),
  highlights: z
    .array(z.string().max(200))
    .max(MAX_HIGHLIGHTS)
    .default([])
    .meta({
      example: ['Factures illimitées', 'Gestion du stock'],
    }),
});

export const browseCatalogQuerySchema = z.strictObject({
  locale: z.string().min(2).max(10).optional().meta({ example: LOCALE_EXAMPLE }),
  market: z.string().min(1).max(32).optional().meta({ example: MARKET_KEY_EXAMPLE }),
});

// The list is paginated (docs/API.md → Pagination).
export const listCatalogQuerySchema = browseCatalogQuerySchema.extend(pageQueryShape);

export const subscribeSchema = z.strictObject({
  productKey: z.string().min(1).meta({ example: PRODUCT_KEY_EXAMPLE }),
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
    productKey: z.string().min(1).optional(),
    priceId: z.string().min(1).optional(),
    quantity: z.number().int().positive().optional(),
    effective: z.enum(CHANGE_TIMINGS).optional().meta({
      description: "Defaults to the instance's upgrade or downgrade policy.",
    }),
  })
  .refine(
    (body) =>
      body.productKey !== undefined || body.priceId !== undefined || body.quantity !== undefined,
    {
      message: 'productKey, priceId or quantity is required',
    },
  );

export const cancelSubscriptionSchema = z.strictObject({
  effective: z.enum(CANCEL_TIMINGS).default('END_OF_PERIOD'),
  reason: z.enum(CANCELLATION_REASONS).optional().meta({ description: 'Why, when known (#533).' }),
  comment: z.string().trim().min(1).max(CANCELLATION_COMMENT_MAX_LENGTH).optional().meta({
    description: 'Free text about why.',
  }),
});

const cancellationResponseSchema = z
  .object({
    reason: z.enum(CANCELLATION_REASONS).nullable(),
    comment: z.string().nullable(),
  })
  .nullable()
  .meta({ description: 'Why it was canceled, when said; null otherwise or once resumed.' });

const priceResponseSchema = z
  .object({
    id: z.string().meta({ example: PRICE_ID_EXAMPLE }),
    market: z.string().nullable().meta({ description: 'Market key; null for the default price.' }),
    type: z.enum(PRICE_TYPES),
    amount: z.number().int(),
    currency: z.string(),
    interval: z.enum(PRICE_INTERVALS).nullable(),
    intervalCount: z.number().int(),
    trialDays: z.number().int().nullable(),
    active: z.boolean(),
    metadata: metadataResponseSchema,
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Price' });

const translationResponseSchema = z.object({
  locale: z.string(),
  name: z.string(),
  shortDescription: z.string().nullable(),
  description: z.string().nullable(),
  highlights: z.array(z.string()),
  updatedAt: z.iso.datetime(),
});

const entitlementGrantResponseSchema = z
  .object({
    key: z.string(),
    type: z.enum(ENTITLEMENT_TYPES),
    mode: z.enum(ENTITLEMENT_MODES),
    value: entitlementValueSchema,
  })
  .meta({ id: 'ProductEntitlement' });

const allocationDefinitionResponseSchema = z
  .object({
    unit: z.string(),
    amount: z.number().int(),
    cadence: z.enum(ALLOCATION_CADENCES),
    expiration: z.enum(ALLOCATION_EXPIRATIONS).nullable(),
    expirationDays: z.number().int().nullable(),
  })
  .meta({ id: 'ProductAllocation' });

const revisionResponseSchema = z.object({
  number: z.number().int(),
  translations: z.array(translationResponseSchema),
  entitlements: z.array(entitlementGrantResponseSchema),
  allocations: z.array(allocationDefinitionResponseSchema),
  createdAt: z.iso.datetime(),
});

export const productResponseSchema = z.object({
  id: z.string(),
  key: z.string().meta({ example: PRODUCT_KEY_EXAMPLE }),
  name: z.string(),
  kind: z.enum(PRODUCT_KINDS),
  group: z.string().nullable().meta({ description: 'Group key.' }),
  active: z.boolean(),
  visibility: z.enum(PRODUCT_VISIBILITIES),
  currentRevision: z.number().int().meta({ description: 'Revision offered to new customers.' }),
  metadata: metadataResponseSchema,
  revisions: z.array(revisionResponseSchema),
  prices: z.array(priceResponseSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const productListResponseSchema = z.object({ items: z.array(productResponseSchema) });
export const revisionResultSchema = revisionResponseSchema;
export const priceResultSchema = priceResponseSchema;
export const migrationResultSchema = z.object({
  subscriptions: z.number().int().meta({ description: 'Subscriptions moved or scheduled.' }),
  purchases: z.number().int(),
});

// Who holds a product now (#218): live subscriptions (not ended) and completed purchases.
export const productCustomersResponseSchema = z.object({
  product: z.string().meta({ description: 'The product key.', example: 'PRO' }),
  organizations: z
    .number()
    .int()
    .meta({ description: 'Organizations holding the product, through any revision or price.' }),
  revisions: z.array(
    z.object({
      revision: z.number().int(),
      current: z.boolean().meta({ description: 'The revision new customers get.' }),
      subscriptions: z.number().int().meta({ description: 'Live subscriptions on it.' }),
      purchases: z.number().int().meta({ description: 'Completed purchases on it.' }),
      organizations: z.number().int().meta({ description: 'Organizations holding it.' }),
      scheduledSubscriptions: z.number().int().meta({
        description: 'Live subscriptions with a change scheduled to it (migration or plan change).',
      }),
    }),
  ),
  prices: z.array(
    z.object({
      priceId: z.string(),
      subscriptions: z.number().int().meta({ description: 'Live subscriptions at this price.' }),
      purchases: z.number().int().meta({ description: 'Completed purchases at this price.' }),
      quantity: z.number().int().meta({ description: 'Their quantities summed (seats, packs).' }),
    }),
  ),
});

export const groupResponseSchema = z.object({
  key: z.string().meta({ example: GROUP_KEY_EXAMPLE }),
  name: z.string(),
  selection: z.enum(GROUP_SELECTIONS),
  defaultProduct: z.object({ productKey: z.string(), priceId: z.string() }).nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const groupListResponseSchema = z.object({ items: z.array(groupResponseSchema) });

export const marketResponseSchema = z.object({
  key: z.string().meta({ example: MARKET_KEY_EXAMPLE }),
  name: z.string(),
  countries: z.array(z.string()),
  currency: z.string(),
  active: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const marketListResponseSchema = z.object({ items: z.array(marketResponseSchema) });
export const translationResultSchema = translationResponseSchema;

const productGroupSchema = z
  .object({ key: z.string(), selection: z.enum(GROUP_SELECTIONS) })
  .meta({ id: 'ProductGroup' });

export const catalogEntrySchema = z
  .object({
    key: z.string().meta({ example: PRODUCT_KEY_EXAMPLE }),
    kind: z.enum(PRODUCT_KINDS),
    group: productGroupSchema.nullable(),
    revision: z.number().int(),
    locale: z
      .string()
      .nullable()
      .meta({ description: 'Locale of the description returned; null without translation.' }),
    name: z.string(),
    shortDescription: z.string().nullable(),
    description: z.string().nullable(),
    highlights: z.array(z.string()),
    entitlements: revisionResponseSchema.shape.entitlements,
    allocations: revisionResponseSchema.shape.allocations,
    metadata: metadataResponseSchema,
    prices: z
      .array(priceResponseSchema)
      .meta({ description: 'One per cadence, resolved for the market.' }),
  })
  .meta({ id: 'Product' });

export const catalogListResponseSchema = z.object({
  items: z.array(catalogEntrySchema),
  pageInfo: pageInfoSchema,
});

export const catalogSettingsResponseSchema = z.object({
  primaryGroupKey: z.string().nullable(),
  defaultLocale: z.string(),
  supportedLocales: z.array(z.string()),
  upgradeTiming: z.enum(CHANGE_TIMINGS),
  downgradeTiming: z.enum(CHANGE_TIMINGS),
  updatedAt: z.iso.datetime().nullable(),
});

const productSummarySchema = z
  .object({
    key: z.string(),
    name: z.string(),
    kind: z.enum(PRODUCT_KINDS),
  })
  .meta({ id: 'ProductRef' });

const subscriptionPendingChangeSchema = z
  .object({
    product: productSummarySchema,
    revision: z.number().int(),
    price: priceResponseSchema,
    quantity: z.number().int(),
    effectiveAt: z.iso.datetime(),
  })
  .meta({ id: 'SubscriptionPendingChange' });

export const subscriptionResponseSchema = z.object({
  id: z.string().meta({ example: SUBSCRIPTION_ID_EXAMPLE }),
  organizationId: z.string().meta({ example: ORGANIZATION_ID_EXAMPLE }),
  product: productSummarySchema,
  revision: z.number().int(),
  price: priceResponseSchema,
  quantity: z.number().int(),
  status: z.enum(SUBSCRIPTION_STATUSES),
  management: z.enum(SUBSCRIPTION_MANAGEMENTS).meta({
    description:
      'AUTONOMOUS: renews by itself (admin, free); BILLING: a paid subscription, advanced and ended by billing only.',
  }),
  startedAt: z.iso.datetime(),
  currentPeriod: periodSchema,
  pendingChange: subscriptionPendingChangeSchema.nullable(),
  canceledAt: z.iso.datetime().nullable(),
  cancellation: cancellationResponseSchema,
  endsAt: z.iso.datetime().nullable(),
  trialEndsAt: z.iso.datetime().nullable().meta({
    description: 'End of the free trial it started with (its first period); null: none.',
  }),
});

export const purchaseResponseSchema = z.object({
  id: z.string().meta({ example: PURCHASE_ID_EXAMPLE }),
  organizationId: z.string(),
  product: productSummarySchema,
  revision: z.number().int(),
  price: priceResponseSchema,
  quantity: z.number().int(),
  status: z.enum(PURCHASE_STATUSES),
  management: z.enum(SUBSCRIPTION_MANAGEMENTS).meta({
    description:
      'BILLING: paid through the payment provider, whose refund ends it; AUTONOMOUS: granted by the console or the API, refunded with POST /v1/admin/purchases/{id}/refund.',
  }),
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

const primaryProductSchema = z
  .object({
    key: z.string(),
    name: z.string(),
    revision: z.number().int(),
    origin: z.enum(['subscription', 'purchase']),
  })
  .nullable()
  .meta({ description: "Active product of the instance's primary group." });

export const entitlementsResponseSchema = z.object({
  entitlements: z.record(z.string(), entitlementValueSchema).meta({
    example: { 'projects.max': 20, 'members.max': 5, custom_domain: true },
  }),
  primaryProduct: primaryProductSchema,
});

// What the runtime API names: the admin's own answers extend the schemas above.
const subscriptionSchema = subscriptionResponseSchema.meta({ id: 'Subscription' });
const purchaseSchema = purchaseResponseSchema
  .extend({
    management: z.enum(SUBSCRIPTION_MANAGEMENTS).meta({
      description:
        'BILLING: paid through the payment provider, whose refund ends it; AUTONOMOUS: granted by an admin, who refunds it from the console.',
    }),
  })
  .meta({ id: 'Purchase' });
const grantedAllocationSchema = allocationResponseSchema.meta({ id: 'Allocation' });

export const subscriptionListResponseSchema = z.object({
  items: z.array(subscriptionSchema),
  pageInfo: pageInfoSchema,
});
export const purchaseListResponseSchema = z.object({
  items: z.array(purchaseSchema),
  pageInfo: pageInfoSchema,
});
export const allocationListResponseSchema = z.object({
  items: z.array(grantedAllocationSchema).meta({ description: 'Allocations in force now.' }),
  pageInfo: pageInfoSchema,
});

const subscriptionDiscountSchema = z
  .object({
    discountId: z.string(),
    promotionCode: z.string().nullable().meta({ description: 'The code typed at checkout.' }),
    percentOff: z.int().nullable(),
    amountOff: z.int().nullable(),
    currency: z.string().nullable(),
    endsAt: z.iso.datetime().nullable().meta({
      description: 'Periods starting from this date are billed in full; null: forever.',
    }),
    active: z.boolean().meta({ description: 'Whether it applies to the current period.' }),
  })
  .nullable()
  .meta({ description: 'The discount a BILLING subscription started with (ADR-017).' });

export const adminSubscriptionResponseSchema = subscriptionResponseSchema.extend({
  mrr: z
    .object({ currency: z.string().meta({ example: 'EUR' }), amount: z.number().int() })
    .nullable()
    .meta({
      description:
        'BILLING and not ended: the price × quantity brought to a month (minor units), after its discount while it applies, as in the analytics; null otherwise.',
    }),
  provider: z
    .string()
    .nullable()
    .meta({ example: 'stripe', description: 'The payment provider of a BILLING subscription.' }),
  discount: subscriptionDiscountSchema,
});

export const commerceResponseSchema = z.object({
  entitlements: entitlementsResponseSchema.shape.entitlements,
  primaryProduct: primaryProductSchema,
  subscriptions: z.array(adminSubscriptionResponseSchema),
  purchases: z.array(purchaseResponseSchema),
  allocations: z.array(allocationResponseSchema),
});

const salesSubscriptionQueryObject = z.strictObject({
  status: z.enum(SALES_SUBSCRIPTION_STATUSES).optional(),
  product: z.string().min(1).max(64).optional().meta({ example: PRODUCT_KEY_EXAMPLE }),
  from: dateQueryParam('Created at or after this date or instant.').optional(),
  to: dateQueryParam(
    'Created before this date or instant (2026-12-01: up to November 30 included).',
  ).optional(),
  q: z.string().trim().min(1).max(254).optional().meta({
    description:
      'Organizations: an organization id or an owner’s email address (both exact), or part of a name.',
    example: 'acme',
  }),
  cursor: z
    .string()
    .refine(
      (value) => value.startsWith(`${SUBSCRIPTION_ID_PREFIX}_`) && ID_PATTERN.test(value),
      'Expected a subscription id.',
    )
    .optional()
    .meta({ description: '`pageInfo.nextCursor` of the previous page.' }),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(SALES_LIST_LIMITS.max)
    .optional()
    .meta({ description: `Default ${SALES_LIST_LIMITS.default}.` }),
});

export const salesSubscriptionQuerySchema = salesSubscriptionQueryObject.refine(isOrderedRange, {
  message: 'from must be before to',
  path: ['to'],
});

export const salesPurchaseQuerySchema = salesSubscriptionQueryObject
  .extend({
    status: z.enum(PURCHASE_STATUSES).optional(),
    cursor: z
      .string()
      .refine(
        (value) => value.startsWith(`${PURCHASE_ID_PREFIX}_`) && ID_PATTERN.test(value),
        'Expected a purchase id.',
      )
      .optional()
      .meta({ description: '`pageInfo.nextCursor` of the previous page.' }),
  })
  .refine(isOrderedRange, { message: 'from must be before to', path: ['to'] });

// The same filters, without paging: an export holds every row they keep (#217).
export const salesSubscriptionExportQuerySchema = salesSubscriptionQueryObject
  .omit({ cursor: true, limit: true })
  .refine(isOrderedRange, { message: 'from must be before to', path: ['to'] });
export const salesPurchaseExportQuerySchema = salesSubscriptionQueryObject
  .omit({ cursor: true, limit: true })
  .extend({ status: z.enum(PURCHASE_STATUSES).optional() })
  .refine(isOrderedRange, { message: 'from must be before to', path: ['to'] });

export const salesOrganizationSchema = z.object({
  id: z.string().meta({ example: ORGANIZATION_ID_EXAMPLE }),
  name: z.string().nullable().meta({ description: 'null for a PERSONAL organization.' }),
  ownerEmail: z.string().nullable().meta({ description: 'null when the owner’s account is gone.' }),
  logoUrl: z.string().nullable().meta({
    description:
      "The organization's logo: a path of this API (`/v1/organization-logos/…`) serving an uploaded image, or the application's own https address; null without a logo.",
  }),
});

export const salesSubscriptionResponseSchema = subscriptionResponseSchema
  .omit({ organizationId: true, status: true })
  .extend({
    organization: salesOrganizationSchema,
    status: z.enum(SALES_SUBSCRIPTION_STATUSES).meta({
      description:
        'ending: cancelled at the end of its period; past_due: a renewal payment failed, in its grace.',
    }),
    renewsAt: z.iso.datetime().nullable().meta({ description: 'Active or past due only.' }),
    graceEndsAt: z.iso
      .datetime()
      .nullable()
      .meta({ description: 'Past due only: when the grace after the failed payment ends.' }),
    discount: subscriptionDiscountSchema,
  });

export const salesSubscriptionListResponseSchema = z.object({
  items: z.array(salesSubscriptionResponseSchema),
  pageInfo: z.object({
    nextCursor: z
      .string()
      .nullable()
      .meta({ description: 'Pass as `cursor` for the next page; null on the last page.' }),
  }),
  counts: z
    .object({
      trialing: z.number().int().meta({ description: 'In a free trial.' }),
      active: z.number().int(),
      past_due: z.number().int(),
      ending: z.number().int(),
      ended: z.number().int(),
      endedRecently: z.number().int().meta({ description: 'Ended in the last 30 days.' }),
    })
    .meta({ description: 'For the same product and search, whatever the status filter.' }),
});

export const salesPurchaseResponseSchema = purchaseResponseSchema
  .omit({ organizationId: true })
  .extend({ organization: salesOrganizationSchema });

export const salesPurchaseListResponseSchema = z.object({
  items: z.array(salesPurchaseResponseSchema),
  pageInfo: z.object({
    nextCursor: z
      .string()
      .nullable()
      .meta({ description: 'Pass as `cursor` for the next page; null on the last page.' }),
  }),
  counts: z
    .object({
      completed: z.number().int(),
      refunded: z.number().int(),
      purchasedRecently: z
        .number()
        .int()
        .meta({ description: 'Purchased in the last 30 days, refunded or not.' }),
    })
    .meta({ description: 'For the same product and search, whatever the status filter.' }),
});

export const CREATE_PRODUCT_OPENAPI = toOpenApiSchema(createProductSchema, 'input');
export const UPDATE_PRODUCT_OPENAPI = toOpenApiSchema(updateProductSchema, 'input');
export const PUBLISH_REVISION_OPENAPI = toOpenApiSchema(publishRevisionSchema, 'input');
export const MIGRATE_REVISION_OPENAPI = toOpenApiSchema(migrateRevisionSchema, 'input');
export const ADD_PRICE_OPENAPI = toOpenApiSchema(addPriceSchema, 'input');
export const UPDATE_PRICE_OPENAPI = toOpenApiSchema(updatePriceSchema, 'input');
export const CATALOG_SETTINGS_OPENAPI = toOpenApiSchema(catalogSettingsSchema, 'input');
export const SUBSCRIBE_OPENAPI = toOpenApiSchema(subscribeSchema, 'input');
export const CHANGE_SUBSCRIPTION_OPENAPI = toOpenApiSchema(changeSubscriptionSchema, 'input');
export const CANCEL_SUBSCRIPTION_OPENAPI = toOpenApiSchema(cancelSubscriptionSchema, 'input');
export const PRODUCT_RESPONSE_OPENAPI = toOpenApiSchema(productResponseSchema);
export const PRODUCT_LIST_RESPONSE_OPENAPI = toOpenApiSchema(productListResponseSchema);
export const REVISION_RESPONSE_OPENAPI = toOpenApiSchema(revisionResultSchema);
export const PRICE_RESPONSE_OPENAPI = toOpenApiSchema(priceResultSchema);
// A revision migration as it would run now, written nowhere (#218).
export const migrationPreviewResponseSchema = z.object({
  toRevision: z.number().int(),
  effective: z.enum(CHANGE_TIMINGS),
  subscriptions: z.number().int().meta({ description: 'Subscriptions that would move.' }),
  purchases: z.number().int().meta({ description: 'Purchases that would move (IMMEDIATE only).' }),
  differences: z
    .array(
      z.object({
        fromRevision: z.number().int(),
        entitlements: z.array(
          z.object({
            key: z.string(),
            from: entitlementGrantResponseSchema.nullable(),
            to: entitlementGrantResponseSchema.nullable(),
          }),
        ),
        allocations: z.array(
          z.object({
            unit: z.string(),
            cadence: z.enum(ALLOCATION_CADENCES),
            from: allocationDefinitionResponseSchema.nullable(),
            to: allocationDefinitionResponseSchema.nullable(),
          }),
        ),
      }),
    )
    .meta({
      description:
        'Per source revision, the entitlements and allocations that differ from the target; null on the side without them.',
    }),
  moves: z
    .array(
      z.object({
        kind: z.enum(['subscription', 'purchase']),
        id: z.string(),
        organization: salesOrganizationSchema,
        fromRevision: z.number().int(),
        priceId: z.string(),
        quantity: z.number().int(),
        effectiveAt: z.iso.datetime(),
        replacesScheduledChange: z.boolean().meta({
          description:
            'The subscription already has a change scheduled (a plan change, an earlier migration) that this migration replaces.',
        }),
      }),
    )
    .meta({ description: 'Who moves, oldest first, at most 1 000.' }),
  truncated: z.boolean().meta({ description: 'More moves than listed; the counts stay exact.' }),
});

export const MIGRATION_PREVIEW_RESPONSE_OPENAPI = toOpenApiSchema(migrationPreviewResponseSchema);
export const MIGRATION_RESPONSE_OPENAPI = toOpenApiSchema(migrationResultSchema);
export const PRODUCT_CUSTOMERS_RESPONSE_OPENAPI = toOpenApiSchema(productCustomersResponseSchema);
export const CATALOG_SETTINGS_RESPONSE_OPENAPI = toOpenApiSchema(catalogSettingsResponseSchema);
export const SUBSCRIPTION_RESPONSE_OPENAPI = toOpenApiSchema(subscriptionResponseSchema);
export const SALES_SUBSCRIPTION_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  salesSubscriptionListResponseSchema,
);
export const SALES_PURCHASE_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  salesPurchaseListResponseSchema,
);
export const PURCHASE_RESPONSE_OPENAPI = toOpenApiSchema(purchaseResponseSchema);
export const ENTITLEMENTS_RESPONSE_OPENAPI = toOpenApiSchema(entitlementsResponseSchema);
export const SUBSCRIPTION_LIST_RESPONSE_OPENAPI = toOpenApiSchema(subscriptionListResponseSchema);
export const PURCHASE_LIST_RESPONSE_OPENAPI = toOpenApiSchema(purchaseListResponseSchema);
export const ALLOCATION_LIST_RESPONSE_OPENAPI = toOpenApiSchema(allocationListResponseSchema);
export const COMMERCE_RESPONSE_OPENAPI = toOpenApiSchema(commerceResponseSchema);
export const CREATE_GROUP_OPENAPI = toOpenApiSchema(createGroupSchema, 'input');
export const UPDATE_GROUP_OPENAPI = toOpenApiSchema(updateGroupSchema, 'input');
export const GROUP_RESPONSE_OPENAPI = toOpenApiSchema(groupResponseSchema);
export const GROUP_LIST_RESPONSE_OPENAPI = toOpenApiSchema(groupListResponseSchema);
export const CREATE_MARKET_OPENAPI = toOpenApiSchema(createMarketSchema, 'input');
export const UPDATE_MARKET_OPENAPI = toOpenApiSchema(updateMarketSchema, 'input');
export const MARKET_RESPONSE_OPENAPI = toOpenApiSchema(marketResponseSchema);
export const MARKET_LIST_RESPONSE_OPENAPI = toOpenApiSchema(marketListResponseSchema);
export const TRANSLATION_OPENAPI = toOpenApiSchema(translationSchema, 'input');
export const TRANSLATION_RESPONSE_OPENAPI = toOpenApiSchema(translationResultSchema);
export const CATALOG_ENTRY_OPENAPI = toOpenApiSchema(catalogEntrySchema);
export const CATALOG_LIST_OPENAPI = toOpenApiSchema(catalogListResponseSchema);
