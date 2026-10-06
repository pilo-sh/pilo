import { z } from 'zod';
import {
  CANCELLATION_TIMINGS,
  CAPABILITIES,
  CHECKOUT_MODES,
  CHECKOUT_PAYMENT_STATUSES,
  CHECKOUT_STATUSES,
  PLAN_CHANGE_TIMINGS,
  PRICE_INTERVALS,
  PRICE_TYPES,
  PROTOCOL_ERROR_CODES,
  PROTOCOL_NAME,
  PROTOCOL_VERSION,
  SUBSCRIPTION_STATUSES,
  WEBHOOK_EVENT_KINDS,
} from './billing-provider-protocol.constants.js';

// The protocol's source of truth: request and response of each operation, as JSON. Dates are ISO
// 8601 strings, binary data is base64, amounts are minor units.

// The provider configuration's credentials, sent with each call and never kept by the adapter
// (ADR-010 § 5, first level).
export const credentialsSchema = z.strictObject({
  apiSecret: z.string().min(1),
  webhookSecret: z.string().min(1),
});

const withCredentials = <T extends z.ZodRawShape>(shape: T) =>
  z.strictObject({ credentials: credentialsSchema, ...shape });

export const comparablePriceSchema = z.strictObject({
  type: z.enum(PRICE_TYPES),
  amount: z.number().int(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  interval: z.enum(PRICE_INTERVALS).nullable(),
  intervalCount: z.number().int().min(1),
  active: z.boolean(),
});

export const checkoutPresentationSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('REDIRECT'), url: z.url() }),
]);

export const providerCheckoutSchema = z.strictObject({
  externalCheckoutId: z.string(),
  reference: z.string().nullable(),
  status: z.enum(CHECKOUT_STATUSES),
  paymentStatus: z.enum(CHECKOUT_PAYMENT_STATUSES),
  externalPaymentId: z.string().nullable(),
  externalSubscriptionId: z.string().nullable(),
  amountTotal: z.number().int().nullable(),
  currency: z.string().nullable(),
});

export const providerSubscriptionSchema = z.strictObject({
  externalSubscriptionId: z.string(),
  status: z.enum(SUBSCRIPTION_STATUSES),
  currentPeriodStart: z.iso.datetime(),
  currentPeriodEnd: z.iso.datetime(),
  cancelAtPeriodEnd: z.boolean(),
  externalPriceId: z.string(),
  quantity: z.number().int().min(1),
  // Whether the current period is paid. A provider may open the next period before collecting
  // its payment (Stripe: invoice created, then finalized, then charged): Platform advances only
  // on a paid period. Optional in v1 for compatibility; adapters send it.
  currentPeriodPaid: z.boolean().optional(),
});

export const providerEventSchema = z.strictObject({
  id: z.string(),
  type: z.string(),
  kind: z.enum(WEBHOOK_EVENT_KINDS).nullable(),
  externalObjectId: z.string().nullable(),
});

export const describeResponseSchema = z.strictObject({
  protocol: z.literal(PROTOCOL_NAME),
  protocolVersion: z.literal(PROTOCOL_VERSION),
  provider: z.string(),
  capabilities: z.array(z.enum(CAPABILITIES)),
});

export const protocolErrorSchema = z.strictObject({
  error: z.strictObject({
    code: z.enum(PROTOCOL_ERROR_CODES),
    // The provider's error kind for PROVIDER_UNAVAILABLE; never a provider message (it may echo
    // part of a key).
    providerErrorType: z.string().optional(),
  }),
});

// Each operation: its request, and the `result` of a successful response.
export const operationSchemas = {
  verifyCredentials: {
    request: withCredentials({}),
    result: z.strictObject({ externalAccountId: z.string() }),
  },
  retrievePrice: {
    request: withCredentials({ externalPriceId: z.string().min(1) }),
    result: z.strictObject({ price: comparablePriceSchema.nullable() }),
  },
  createCustomer: {
    request: withCredentials({ organizationId: z.string().min(1), email: z.string().nullable() }),
    result: z.strictObject({ externalCustomerId: z.string() }),
  },
  createCheckout: {
    request: withCredentials({
      mode: z.enum(CHECKOUT_MODES),
      externalCustomerId: z.string().min(1),
      externalPriceId: z.string().min(1),
      quantity: z.number().int().min(1),
      reference: z.string().min(1),
      successUrl: z.url(),
      cancelUrl: z.url(),
    }),
    result: z.strictObject({
      externalCheckoutId: z.string(),
      presentation: checkoutPresentationSchema,
    }),
  },
  retrieveCheckout: {
    request: withCredentials({ externalCheckoutId: z.string().min(1) }),
    result: providerCheckoutSchema,
  },
  retrieveSubscription: {
    request: withCredentials({ externalSubscriptionId: z.string().min(1) }),
    result: providerSubscriptionSchema,
  },
  changeSubscription: {
    request: withCredentials({
      externalSubscriptionId: z.string().min(1),
      externalPriceId: z.string().min(1),
      quantity: z.number().int().min(1),
      timing: z.enum(PLAN_CHANGE_TIMINGS),
    }),
    result: z.strictObject({}),
  },
  cancelSubscription: {
    request: withCredentials({
      externalSubscriptionId: z.string().min(1),
      atPeriodEnd: z.boolean(),
    }),
    result: providerSubscriptionSchema,
  },
  createPortalSession: {
    request: withCredentials({
      externalCustomerId: z.string().min(1),
      returnUrl: z.url(),
      cancellation: z.enum(CANCELLATION_TIMINGS),
    }),
    result: z.strictObject({ url: z.url() }),
  },
  verifyWebhook: {
    request: withCredentials({
      rawBody: z.base64(),
      headers: z.record(z.string(), z.union([z.string(), z.array(z.string())])),
    }),
    result: providerEventSchema,
  },
} as const;
