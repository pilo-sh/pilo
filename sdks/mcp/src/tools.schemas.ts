import { z } from 'zod';

// Bounded inputs of the tools: every identifier is a short token (no path separator), every list
// a page of at most 100 items, every free text short. Pilo validates again on its side.
const identifier = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_.:-]+$/, 'an identifier: letters, digits, _ . : -');
const productKey = z
  .string()
  .min(1)
  .max(50)
  .regex(/^[A-Za-z0-9_.:-]+$/, 'a product key: letters, digits, _ . : -')
  .describe('The product key (e.g. "pro")');
const limit = z
  .number()
  .int()
  .min(1)
  .max(100)
  .default(25)
  .describe('Items per page, 1 to 100 (default 25)');
const cursor = z
  .string()
  .min(1)
  .max(512)
  .optional()
  .describe('nextCursor of the previous page; absent for the first page');
const search = z.string().min(1).max(254);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/, 'a date (YYYY-MM-DD) or an ISO instant in UTC')
  .optional();
const metadata = z
  .record(z.string().min(1).max(40), z.string().max(500))
  .refine((value) => Object.keys(value).length <= 20, 'at most 20 metadata keys')
  .optional()
  .describe('Replaces the metadata (string values, at most 20 keys)');

export const EMPTY_INPUT = z.object({});

export const LIST_CATALOG_PRODUCTS_INPUT = z.object({
  includeInactive: z.boolean().default(false).describe('Also list the products no longer offered'),
  limit,
});

export const GET_CATALOG_PRODUCT_INPUT = z.object({ key: productKey });

export const SEARCH_ORGANIZATIONS_INPUT = z.object({
  q: search
    .optional()
    .describe("An organization id, an owner's exact email address, or part of a name"),
  commerce: z
    .enum(['SUBSCRIBED', 'AT_RISK', 'FREE'])
    .optional()
    .describe('Keep one commercial status'),
  limit,
  cursor,
});

export const ORGANIZATION_INPUT = z.object({
  organizationId: identifier.describe('The organization id (org_…)'),
});

export const LIST_ORGANIZATION_MEMBERS_INPUT = z.object({
  organizationId: identifier.describe('The organization id (org_…)'),
  limit,
  cursor,
});

export const SEARCH_ACCOUNTS_INPUT = z.object({
  q: search.optional().describe('The start of an email address'),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  access: z.enum(['GRANTED', 'WAITLIST']).optional(),
  limit,
  cursor,
});

export const LIST_SUBSCRIPTIONS_INPUT = z.object({
  q: search.optional().describe('Finds organizations like pilo_search_organizations'),
  status: z.enum(['trialing', 'active', 'past_due', 'ending', 'ended']).optional(),
  product: z.string().min(1).max(64).optional().describe('A product key'),
  from: date.describe('Started from this date'),
  to: date.describe('Started until this date'),
  limit,
  cursor,
});

export const LIST_PURCHASES_INPUT = z.object({
  q: search.optional().describe('Finds organizations like pilo_search_organizations'),
  status: z.enum(['completed', 'refunded']).optional(),
  product: z.string().min(1).max(64).optional().describe('A product key'),
  from: date.describe('Purchased from this date'),
  to: date.describe('Purchased until this date'),
  limit,
  cursor,
});

export const REVENUE_SUMMARY_INPUT = z.object({
  period: z
    .enum(['today', '7d', '30d', '3m', '12m'])
    .default('30d')
    .describe('The period, compared with the previous one of the same length'),
});

export const LIST_WEBHOOK_DELIVERIES_INPUT = z.object({
  endpointId: identifier.describe('The webhook endpoint id'),
  status: z.enum(['PENDING', 'SUCCEEDED', 'FAILED']).optional(),
  limit,
  cursor,
});

export const WEBHOOK_DELIVERY_INPUT = z.object({
  deliveryId: identifier.describe('The delivery id'),
});

export const LIMIT_INPUT = z.object({ limit });

const entitlement = z.object({
  key: z.string().min(1).max(64).describe('e.g. "projects.max"'),
  type: z.enum(['boolean', 'limit']),
  mode: z.enum(['SET', 'INCREMENT']).optional().describe('SET (default) or INCREMENT a limit'),
  value: z.union([z.boolean(), z.number().int(), z.literal('unlimited')]),
});

export const CREATE_CATALOG_PRODUCT_INPUT = z.object({
  key: productKey.describe('The new product key, unique in the application'),
  kind: z.enum(['plan', 'add_on', 'service']).describe('A plan, an add-on or a service'),
  name: z.string().min(1).max(100),
  groupKey: z.string().min(1).max(64).nullable().optional().describe('A product group key'),
  visibility: z.enum(['PUBLIC', 'PRIVATE']).optional(),
  metadata,
  entitlements: z
    .array(entitlement)
    .max(100)
    .optional()
    .describe('The rights of its first revision'),
});

export const UPDATE_CATALOG_PRODUCT_INPUT = z.object({
  key: productKey,
  name: z.string().min(1).max(100).optional(),
  active: z.boolean().optional().describe('false stops offering it; existing customers keep it'),
  groupKey: z.string().min(1).max(64).nullable().optional(),
  visibility: z.enum(['PUBLIC', 'PRIVATE']).optional(),
  metadata,
});

export const ADD_CATALOG_PRICE_INPUT = z.object({
  key: productKey,
  type: z.enum(['recurring', 'one_time']),
  amount: z
    .number()
    .int()
    .min(0)
    .max(100_000_000)
    .describe('In minor units of the currency (1900 = 19.00)'),
  currency: z
    .string()
    .regex(/^[a-zA-Z]{3}$/, 'an ISO 4217 code')
    .describe('ISO 4217, e.g. "eur"'),
  interval: z.enum(['month', 'year']).nullable().optional().describe('Recurring prices only'),
  intervalCount: z.number().int().min(1).max(36).optional(),
  trialDays: z.number().int().min(1).max(365).nullable().optional(),
  marketKey: z.string().min(1).max(64).nullable().optional().describe('A market key'),
});

export const SET_CATALOG_PRICE_ACTIVE_INPUT = z.object({
  priceId: identifier.describe('The catalog price id'),
  active: z.boolean().describe('false withdraws it from sale; subscriptions keep it'),
});

export const PUBLISH_PRICES_INPUT = z.object({
  target: z
    .enum(['price', 'product', 'catalog'])
    .describe('One price, the active prices of one product, or every active price'),
  catalogPriceId: identifier.optional().describe('With target "price"'),
  productId: identifier.optional().describe('With target "product": the product id (not its key)'),
});

export const SET_TAX_HANDLING_INPUT = z.object({
  taxHandling: z.enum(['none', 'provider_tax', 'merchant_of_record']),
  priceTaxBehavior: z
    .enum(['exclusive', 'inclusive'])
    .nullable()
    .optional()
    .describe('Required with provider_tax and merchant_of_record, absent with none'),
  republish: z
    .boolean()
    .optional()
    .describe('Replace the mapped prices whose tax behaviour conflicts (TAX_BEHAVIOR_CONFLICT)'),
});

export const CREATE_WEBHOOK_ENDPOINT_INPUT = z.object({
  url: z
    .string()
    .url()
    .max(2048)
    .refine((value) => value.startsWith('https://'), 'an HTTPS URL')
    .describe("Your backend's HTTPS endpoint"),
  eventTypes: z
    .array(
      z.enum([
        'subscription.started',
        'subscription.renewed',
        'subscription.past_due',
        'subscription.canceled',
        'subscription.resumed',
        'subscription.ended',
        'subscription.changed',
        'purchase.completed',
        'purchase.refunded',
        'checkout.expired',
        'member.joined',
        'member.role_changed',
        'member.removed',
        'organization.deleted',
        'session.revoked',
      ]),
    )
    .min(1)
    .max(15)
    .describe('The event types sent to it; no wildcard'),
  description: z.string().max(200).optional(),
});
