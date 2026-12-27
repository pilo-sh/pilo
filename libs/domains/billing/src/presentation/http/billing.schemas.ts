import {
  dateQueryParam,
  isOrderedRange,
  pageInfoSchema,
  pageQueryShape,
  toOpenApiSchema,
} from '@pilo/http';
import { ID_PATTERN } from '@pilo/ids';
import { z } from 'zod';
import {
  CHECKOUT_LINK_NAME_MAX_LENGTH,
  CHECKOUT_LINK_REFUSALS,
  DISCOUNT_DURATIONS,
  DISCOUNT_STATUSES,
  PROMOTION_CODE_REFUSALS,
  DISCOUNT_NAME_MAX_LENGTH,
  DISCOUNT_PRODUCTS_MAX,
  PROMOTION_CODE_PATTERN,
  BILLING_PROVIDERS,
  CANCELLATION_TIMINGS,
  CONFIGURATION_KEY_PATTERN,
  EXTERNAL_ID_MAX_LENGTH,
  PROVIDER_MODES,
  PUBLIC_BASE_URL_MAX_LENGTH,
  WEBHOOK_SOURCES,
  PROVIDER_CONFIGURATION_STATUSES,
  REFUND_POLICIES,
  SECRET_MAX_LENGTH,
  URL_TEMPLATE_MAX_LENGTH,
  INVOICE_ISSUER_MAX_LENGTHS,
  WEBHOOK_EVENT_KINDS,
  BILLING_SUBSCRIPTION_STATUSES,
  PLAN_CHANGE_TIMINGS,
  SUBSCRIPTION_END_REASONS,
  WEBHOOK_EVENT_STATUSES,
  CHECKOUT_ID_PREFIX,
  CHECKOUT_MODES,
  CHECKOUT_STATUSES,
  MAX_CHECKOUT_QUANTITY,
  PRICE_MAPPING_ORIGINS,
  IMPORT_OUTCOMES,
  IMPORT_SELECTION_MAX,
  IMPORTED_PRODUCT_KEY_MAX_LENGTH,
  PRICE_IMPORT_REFUSALS,
  PROVIDER_INTERVALS,
  PROVIDER_PRICE_STATUSES,
  PRICE_NOT_PUBLISHABLE_REASONS,
  PRICE_TAX_BEHAVIORS,
  PRODUCT_TAX_CODE_MAX_LENGTH,
  PROVIDER_PRICE_TAX_BEHAVIORS,
  PROVIDER_TAX_STATES,
  PUBLICATION_OUTCOMES,
  TAX_HANDLINGS,
  CANCELLATION_COMMENT_MAX_LENGTH,
  CANCELLATION_REASONS,
} from '../../domain/billing.constants.js';
import {
  SUBSCRIPTION_ID_EXAMPLE,
  CHECKOUT_ID_EXAMPLE,
  CONFIGURATION_KEY_EXAMPLE,
  EXTERNAL_PRICE_ID_EXAMPLE,
  EXTERNAL_PRODUCT_ID_EXAMPLE,
  ORGANIZATION_ID_EXAMPLE,
  PROVIDER_EXAMPLE,
  PRODUCT_ID_EXAMPLE,
  PROMOTION_CODE_INPUT_MAX_LENGTH,
  CATALOG_PRICE_ID_EXAMPLE,
  CHECKOUT_LINK_TOKEN_EXAMPLE,
  CHECKOUT_LINK_TOKEN_MAX_LENGTH,
  PROMOTION_CODE_ID_EXAMPLE,
  PRODUCT_TAX_CODE_EXAMPLE,
  WEBHOOK_URL_DESCRIPTION,
  WEBHOOK_URL_EXAMPLE,
} from './billing.constants.js';
import {
  ANALYTICS_DAY_INTERVAL_MAX_DAYS,
  ANALYTICS_INTERVALS,
  ANALYTICS_MAX_PRODUCTS,
  ANALYTICS_PERIODS,
  PROVIDER_CATALOG_LIST_LIMITS,
  SALES_CHECKOUT_LIST_LIMITS,
} from '../../application/billing.constants.js';

export const configureProviderSchema = z.strictObject({
  key: z.string().regex(CONFIGURATION_KEY_PATTERN).optional().meta({
    description:
      'Names the configuration in its webhook endpoint, `/v1/billing/webhooks/{provider}/{key}` on the instance. Pilo chooses one when absent.',
    example: CONFIGURATION_KEY_EXAMPLE,
  }),
  provider: z.enum(BILLING_PROVIDERS).meta({ example: PROVIDER_EXAMPLE }),
  apiSecret: z.string().min(1).max(SECRET_MAX_LENGTH).meta({
    description:
      "The SaaS's own key at its provider: a restricted key holding the permissions Pilo uses is recommended. Write only.",
  }),
  publicBaseUrl: z.string().min(1).max(PUBLIC_BASE_URL_MAX_LENGTH).optional().meta({
    description:
      "Where the provider reaches this instance's runtime API (`https://api.example.com`): Pilo creates the webhook endpoint under it and keeps its signing secret. Give this or `webhookSecret`.",
    example: 'https://api.example.com',
  }),
  webhookSecret: z.string().min(1).max(SECRET_MAX_LENGTH).optional().meta({
    description:
      'The signing secret of an endpoint registered by hand, for an instance the provider cannot reach (e.g. `stripe listen`): Pilo then creates none. Give this or `publicBaseUrl`. Write only.',
  }),
});

const urlTemplate = (description: string) =>
  z.string().max(URL_TEMPLATE_MAX_LENGTH).nullable().optional().meta({ description });

const ONE_TIME_PURCHASE_INVOICES_DESCRIPTION =
  'Whether a paid one-time checkout gets an invoice from the provider, which the customer portal then lists. Needs `invoiceIssuer`. Never with `merchant_of_record`: the provider is the seller and issues its own. Stripe bills these invoices at its Invoicing rates.';

const invoiceIssuerSchema = z
  .strictObject({
    legalName: z.string().max(INVOICE_ISSUER_MAX_LENGTHS.legalName).meta({
      example: 'Example SAS',
    }),
    address: z.string().max(INVOICE_ISSUER_MAX_LENGTHS.address).meta({
      description: 'Several lines allowed.',
      example: '1 rue de la Paix\n75002 Paris, France',
    }),
    taxId: z.string().max(INVOICE_ISSUER_MAX_LENGTHS.taxId).nullable().default(null).meta({
      description: 'Printed as written, for example with its label.',
      example: 'VAT FR12345678901',
    }),
    legalNotice: z
      .string()
      .max(INVOICE_ISSUER_MAX_LENGTHS.legalNotice)
      .nullable()
      .default(null)
      .meta({
        description: 'Free text: registration number, share capital, legal mentions.',
        example: 'SAS au capital de 1 000 €, RCS Paris 123 456 789',
      }),
  })
  .meta({
    id: 'InvoiceIssuer',
    description:
      'The seller, printed in this order at the foot of the invoices of one-time purchases. The provider prints its account’s own name and address as well.',
  });

export const billingSettingsSchema = z.strictObject({
  successUrlTemplate: urlTemplate(
    'Where the customer returns after paying; `{checkoutId}` is replaced.',
  ),
  cancelUrlTemplate: urlTemplate('Where the customer returns after giving up the payment.'),
  portalReturnUrlTemplate: urlTemplate(
    "Where the provider's customer portal sends back; `{organizationId}` is replaced. The portal is refused (BILLING_PORTAL_NOT_CONFIGURED) until it is set.",
  ),
  checkoutLinkUrlTemplate: urlTemplate(
    "Where a checkout link points in the SaaS's app; must contain `{token}`, which is replaced. Without it, the console shows a link's token only.",
  ),
  gracePeriodDays: z.number().int().optional().meta({
    description:
      'After a failed renewal, how long the paid subscription keeps its rights while the provider retries; then it ends and the catalog applies its group rules.',
    example: 7,
  }),
  refundPolicy: z.enum(REFUND_POLICIES).optional(),
  cancellationTiming: z.enum(CANCELLATION_TIMINGS).optional(),
  oneTimePurchaseInvoices: z.boolean().optional().meta({
    description: ONE_TIME_PURCHASE_INVOICES_DESCRIPTION,
  }),
  invoiceIssuer: invoiceIssuerSchema.nullable().optional(),
});

export const putPriceMappingSchema = z.strictObject({
  externalPriceId: z
    .string()
    .min(1)
    .max(EXTERNAL_ID_MAX_LENGTH)
    .meta({ description: 'The price at the provider.', example: EXTERNAL_PRICE_ID_EXAMPLE }),
});

export const webhookEventsQuerySchema = z.strictObject({
  status: z.enum(WEBHOOK_EVENT_STATUSES).optional(),
});

export const providerResponseSchema = z.object({
  configured: z.boolean(),
  id: z.string().nullable(),
  key: z.string().nullable(),
  webhookPath: z
    .string()
    .nullable()
    .meta({ description: "To register at the provider, on the instance's own host." }),
  webhookUrl: z.string().nullable().meta({
    description: WEBHOOK_URL_DESCRIPTION,
    example: WEBHOOK_URL_EXAMPLE,
  }),
  provider: z.enum(BILLING_PROVIDERS).nullable(),
  mode: z.enum(PROVIDER_MODES).nullable(),
  externalAccountId: z
    .string()
    .nullable()
    .meta({ description: "The SaaS's account at the provider (not secret)." }),
  accountName: z
    .string()
    .nullable()
    .meta({ description: "The account's display name at the provider, when it has one." }),
  livemode: z
    .boolean()
    .nullable()
    .meta({ description: "Live payments, or the provider's test mode." }),
  webhookSource: z.enum(WEBHOOK_SOURCES).nullable().meta({
    description:
      'CREATED: Pilo registered the webhook endpoint at the provider. MANUAL: the admin gave its signing secret.',
  }),
  taxHandling: z.enum(TAX_HANDLINGS).nullable().meta({
    description:
      'How its new checkouts handle tax: `none`, `provider_tax` (the provider computes tax, the SaaS stays the seller) or `merchant_of_record` (the provider is the seller). Changed with `PUT /v1/admin/billing/tax`.',
  }),
  priceTaxBehavior: z.enum(PRICE_TAX_BEHAVIORS).nullable().meta({
    description:
      'Whether tax is added to the catalog prices (`exclusive`) or included in them (`inclusive`); null with `none`.',
  }),
});

export const providerConfigurationResponseSchema = z.object({
  id: z.string(),
  key: z.string(),
  status: z.enum(PROVIDER_CONFIGURATION_STATUSES).meta({
    description:
      'ACTIVE: takes new payments. DISCONNECTED: keeps serving the relations it holds (renewals, changes, portal, webhooks). RETIRED: no relation left, secrets erased, webhook address answers 404.',
  }),
  webhookPath: z.string(),
  webhookUrl: z.string().nullable().meta({
    description: WEBHOOK_URL_DESCRIPTION,
    example: WEBHOOK_URL_EXAMPLE,
  }),
  provider: z.enum(BILLING_PROVIDERS),
  mode: z.enum(PROVIDER_MODES),
  externalAccountId: z.string(),
  accountName: z.string().nullable(),
  livemode: z.boolean(),
  webhookSource: z.enum(WEBHOOK_SOURCES),
  taxHandling: z.enum(TAX_HANDLINGS),
  priceTaxBehavior: z.enum(PRICE_TAX_BEHAVIORS).nullable(),
  usage: z
    .object({
      subscriptions: z.number().int().meta({ description: 'Subscriptions not ended.' }),
      checkouts: z.number().int().meta({ description: 'Checkouts still payable (PENDING).' }),
    })
    .meta({ description: 'Relations still using the configuration: it retires at zero.' }),
  createdAt: z.iso.datetime(),
  deactivatedAt: z.iso.datetime().nullable(),
  retiredAt: z.iso.datetime().nullable(),
});

export const retiredConfigurationResponseSchema = providerConfigurationResponseSchema.extend({
  webhookEndpointLeft: z.boolean().meta({
    description:
      'The provider refused the revoked key: the endpoint Pilo created is left at the provider, to delete there.',
  }),
});

export const billingSettingsResponseSchema = z.object({
  successUrlTemplate: z.string().nullable(),
  cancelUrlTemplate: z.string().nullable(),
  portalReturnUrlTemplate: z.string().nullable(),
  checkoutLinkUrlTemplate: z.string().nullable(),
  gracePeriodDays: z.number().int(),
  refundPolicy: z.enum(REFUND_POLICIES),
  cancellationTiming: z.enum(CANCELLATION_TIMINGS),
  oneTimePurchaseInvoices: z
    .boolean()
    .meta({ description: ONE_TIME_PURCHASE_INVOICES_DESCRIPTION }),
  invoiceIssuer: z
    .object({
      legalName: z.string(),
      address: z.string(),
      taxId: z.string().nullable(),
      legalNotice: z.string().nullable(),
    })
    .nullable(),
  updatedAt: z.iso.datetime().nullable(),
});

export const priceMappingResponseSchema = z.object({
  catalogPriceId: z.string(),
  providerConfigurationId: z.string(),
  externalPriceId: z.string(),
  origin: z.enum(PRICE_MAPPING_ORIGINS).meta({
    description:
      "CREATED: Pilo created the provider's product and price by publishing the catalog price. MANUAL: the price existed at the provider and the admin linked it, by hand or by importing it; Pilo never changes it.",
  }),
  taxBehavior: z.enum(PROVIDER_PRICE_TAX_BEHAVIORS).nullable().meta({
    description:
      "What the provider's price says about tax; null for a mapping made before Pilo read it.",
  }),
  createdAt: z.iso.datetime(),
});

export const publishPricesSchema = z.strictObject({
  productId: z.string().regex(ID_PATTERN).optional().meta({
    description: "Publish this catalog product's prices only; every product's when absent.",
    example: PRODUCT_ID_EXAMPLE,
  }),
});

export const pricePublicationResponseSchema = z.object({
  catalogPriceId: z.string().meta({ example: CATALOG_PRICE_ID_EXAMPLE }),
  productId: z.string().meta({ example: PRODUCT_ID_EXAMPLE }),
  outcome: z.enum(PUBLICATION_OUTCOMES).meta({
    description:
      'PUBLISHED: the provider objects were created or found again and the mapping recorded. UNCHANGED: Pilo had published it already. SKIPPED: left as it is (`reason`). FAILED: `error` says why; the other prices went on.',
  }),
  reason: z.enum(PRICE_NOT_PUBLISHABLE_REASONS).nullable(),
  mapping: priceMappingResponseSchema.nullable(),
  error: z
    .object({
      code: z.string().meta({ example: 'PRODUCT_TAX_CODE_REQUIRED' }),
      message: z.string(),
      details: z.record(z.string(), z.unknown()).optional(),
    })
    .nullable()
    .meta({ description: 'The error publishing this price alone would have answered.' }),
});

export const publicationReportResponseSchema = z.object({
  items: z.array(pricePublicationResponseSchema),
  counts: z.object({
    published: z.number().int(),
    unchanged: z.number().int(),
    skipped: z.number().int(),
    failed: z.number().int(),
  }),
});

// Importing what the provider already sells (#437, ADR-023 § 6).
export const providerCatalogQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(PROVIDER_CATALOG_LIST_LIMITS.max)
    .optional()
    .meta({
      description: `Provider products per page, from 1 to ${PROVIDER_CATALOG_LIST_LIMITS.max}. Default ${PROVIDER_CATALOG_LIST_LIMITS.default}. Each costs one call to the provider.`,
      example: PROVIDER_CATALOG_LIST_LIMITS.default,
    }),
  cursor: pageQueryShape.cursor,
});

const priceImportRefusalSchema = z.enum(PRICE_IMPORT_REFUSALS).meta({
  description:
    'Why the price cannot be imported. `ALREADY_LINKED`: a catalog price is mapped to it. `CREATED_BY_PILO`: Pilo created it for a catalog price; publish that price again instead. `PRODUCT_INACTIVE`, `PRICE_INACTIVE`: no longer offered at the provider. The catalog has no price that says the same thing: `USAGE_BASED` (billed on reported usage), `TIERED`, `QUANTITY_TRANSFORMED` (billed per package of units), `CUSTOMER_CHOSEN_AMOUNT`, `FRACTIONAL_AMOUNT` (not a whole number of minor units), `MULTI_CURRENCY` (it holds amounts in other currencies than its own), `INTERVAL_UNSUPPORTED` (billed by the day or the week), `INTERVAL_COUNT_UNSUPPORTED`, `AMOUNT_UNSUPPORTED`, `CURRENCY_UNSUPPORTED`. `TAX_BEHAVIOR_MISMATCH`: the tax handling of the configuration requires another tax behaviour of its prices.',
});

export const providerCatalogPriceResponseSchema = z.object({
  externalPriceId: z.string().meta({ example: EXTERNAL_PRICE_ID_EXAMPLE }),
  type: z.enum(['recurring', 'one_time']),
  amount: z.number().int().nullable().meta({
    description:
      'Minor units for one unit (2900 = 29.00); null when the price has no such amount (tiers, a fraction of a minor unit, an amount the buyer chooses).',
    example: 2900,
  }),
  currency: z.string().meta({ example: 'EUR' }),
  interval: z.enum(PROVIDER_INTERVALS).nullable().meta({
    description: 'null for a one-time price. The catalog holds months and years only.',
  }),
  intervalCount: z.number().int().meta({ example: 1 }),
  active: z.boolean(),
  taxBehavior: z.enum(PROVIDER_PRICE_TAX_BEHAVIORS),
  status: z.enum(PROVIDER_PRICE_STATUSES).meta({
    description:
      'LINKED: mapped to the catalog prices of `linkedTo`, by an import, by hand or by a publication. CREATED_BY_PILO: Pilo created it for a catalog price and no mapping points to it any more. NEW: Pilo knows nothing of it.',
  }),
  linkedTo: z.array(
    z.object({
      catalogPriceId: z.string().meta({ example: CATALOG_PRICE_ID_EXAMPLE }),
      productId: z.string().nullable().meta({ example: PRODUCT_ID_EXAMPLE }),
    }),
  ),
  importable: z.boolean(),
  reason: priceImportRefusalSchema.nullable(),
});

export const providerCatalogProductResponseSchema = z.object({
  externalProductId: z.string().meta({ example: EXTERNAL_PRODUCT_ID_EXAMPLE }),
  name: z.string().meta({ example: 'Pro' }),
  description: z.string().nullable(),
  active: z.boolean(),
  taxCode: z.string().nullable().meta({
    description: "The provider's product tax code; null: the account's default.",
    example: PRODUCT_TAX_CODE_EXAMPLE,
  }),
  merchantOfRecordEligible: z.boolean().meta({
    description:
      'Whether its tax code is one the provider accepts when it sells as merchant of record. The code is the admin’s at the provider: Pilo reports it and never changes it.',
  }),
  createdByPilo: z.boolean().meta({
    description: 'Pilo created this product by publishing a catalog product.',
  }),
  productId: z.string().nullable().meta({
    description:
      'The catalog product it was imported into, or that Pilo published it for: an import adds its prices to that product. null: an import creates one.',
    example: PRODUCT_ID_EXAMPLE,
  }),
  prices: z.array(providerCatalogPriceResponseSchema),
});

export const providerCatalogResponseSchema = z.object({
  items: z.array(providerCatalogProductResponseSchema),
  pageInfo: pageInfoSchema,
});

const externalIdSchema = z.string().min(1).max(EXTERNAL_ID_MAX_LENGTH);

export const importProviderCatalogSchema = z
  .strictObject({
    products: z
      .array(
        z.strictObject({
          externalProductId: externalIdSchema.meta({ example: EXTERNAL_PRODUCT_ID_EXAMPLE }),
          productKey: z.string().min(1).max(IMPORTED_PRODUCT_KEY_MAX_LENGTH).optional().meta({
            description:
              'The key of the catalog product to create, which never changes afterwards. Absent: derived from the provider’s product name (`Pro plan` → `pro-plan`), numbered when taken. Ignored when the provider product has a catalog product already.',
            example: 'pro',
          }),
          kind: z.string().min(1).max(IMPORTED_PRODUCT_KEY_MAX_LENGTH).optional().meta({
            description:
              'The catalog kind of the product to create, which never changes afterwards; `plan` when absent. Ignored when the provider product has a catalog product already.',
            example: 'plan',
          }),
          prices: z
            .array(
              z.strictObject({
                externalPriceId: externalIdSchema.meta({ example: EXTERNAL_PRICE_ID_EXAMPLE }),
                marketKey: z.string().min(1).nullable().optional().meta({
                  description:
                    'The catalog market of the price to create; absent or null: the product’s default price. A product holds one active price per market and cadence.',
                }),
              }),
            )
            .min(1)
            .max(IMPORT_SELECTION_MAX),
        }),
      )
      .min(1)
      .max(IMPORT_SELECTION_MAX),
  })
  .refine(
    (body) =>
      body.products.reduce((count, product) => count + product.prices.length, 0) <=
      IMPORT_SELECTION_MAX,
    { message: `At most ${IMPORT_SELECTION_MAX} prices are imported at once`, path: ['products'] },
  );

export const priceImportResponseSchema = z.object({
  externalProductId: z.string().meta({ example: EXTERNAL_PRODUCT_ID_EXAMPLE }),
  externalPriceId: z.string().meta({ example: EXTERNAL_PRICE_ID_EXAMPLE }),
  outcome: z.enum(IMPORT_OUTCOMES).meta({
    description:
      'IMPORTED: the catalog price was created, in its product, and mapped. UNCHANGED: a catalog price was mapped to it already; nothing was created. SKIPPED: not importable (`reason`); nothing was created. FAILED: `error` says why; nothing of this price is left in the catalog, and the other prices went on.',
  }),
  reason: priceImportRefusalSchema.nullable(),
  productId: z.string().nullable().meta({ example: PRODUCT_ID_EXAMPLE }),
  catalogPriceId: z.string().nullable().meta({ example: CATALOG_PRICE_ID_EXAMPLE }),
  mapping: priceMappingResponseSchema.nullable(),
  error: z
    .object({
      code: z.string().meta({ example: 'CATALOG_ENTRY_REFUSED' }),
      message: z.string(),
      details: z.record(z.string(), z.unknown()).optional(),
    })
    .nullable(),
});

export const importReportResponseSchema = z.object({
  items: z.array(priceImportResponseSchema),
  products: z
    .array(
      z.object({
        externalProductId: z.string().meta({ example: EXTERNAL_PRODUCT_ID_EXAMPLE }),
        productId: z.string().meta({ example: PRODUCT_ID_EXAMPLE }),
        productKey: z.string().meta({ example: 'pro' }),
        created: z.boolean().meta({
          description:
            'Created by this request: not offered, without entitlements, for the admin to complete and activate.',
        }),
        taxCode: z.string().nullable().meta({ example: PRODUCT_TAX_CODE_EXAMPLE }),
        taxCodeRecorded: z.boolean().meta({
          description:
            "Whether the provider product's tax code is now the catalog product's own product tax code.",
        }),
        merchantOfRecordEligible: z.boolean(),
      }),
    )
    .meta({
      description: 'The catalog product of each provider product a price was imported from.',
    }),
  counts: z.object({
    imported: z.number().int(),
    unchanged: z.number().int(),
    skipped: z.number().int(),
    failed: z.number().int(),
  }),
});

export const setTaxHandlingSchema = z.strictObject({
  taxHandling: z.enum(TAX_HANDLINGS).meta({
    description:
      '`none`: nothing is asked of the provider. `provider_tax`: the provider computes tax from the buyer address and collects a business tax id; the SaaS stays the seller. `merchant_of_record`: the provider is the seller and handles tax itself.',
  }),
  priceTaxBehavior: z.enum(PRICE_TAX_BEHAVIORS).nullable().optional().meta({
    description:
      'Required with `provider_tax` and `merchant_of_record`, absent with `none`: tax is added to the catalog prices (`exclusive`) or included in them (`inclusive`).',
  }),
  republish: z.boolean().optional().meta({
    description:
      'Publish again the mapped prices that carry another tax behaviour: each gets a provider price Pilo creates, a hand-linked one included (it is left untouched at the provider). Without it, such prices refuse the change (`TAX_BEHAVIOR_CONFLICT`).',
  }),
});

export const taxHandlingResponseSchema = z.object({
  providerConfigurationId: z.string(),
  taxHandling: z.enum(TAX_HANDLINGS),
  priceTaxBehavior: z.enum(PRICE_TAX_BEHAVIORS).nullable(),
  provider: z
    .object({
      state: z.enum(PROVIDER_TAX_STATES).meta({
        description:
          'READY: the account can compute tax. NOT_CONFIGURED: it lacks `missing`. UNKNOWN: the provider cannot tell, is out of reach, or the key may not read it.',
      }),
      missing: z.array(z.string()).meta({
        description: "What the account lacks, in the provider's terms.",
        example: ['head_office'],
      }),
    })
    .meta({ description: 'What the provider says about tax on the account, asked now.' }),
  conflictingPriceIds: z.array(z.string()).meta({
    description:
      'Mapped catalog prices that say something else about tax than the setting requires: they are refused at checkout (`PRICE_TAX_BEHAVIOR_MISMATCH`) until published again.',
  }),
});

const taxCode = z.string().min(1).max(PRODUCT_TAX_CODE_MAX_LENGTH);

export const setProductTaxCodeSchema = z.strictObject({
  taxCode: taxCode.nullable().meta({
    description: "The provider's product tax code; null removes it.",
    example: PRODUCT_TAX_CODE_EXAMPLE,
  }),
});

export const productTaxCodesResponseSchema = z.object({
  provider: z.enum(BILLING_PROVIDERS),
  defaultTaxCode: z.string().nullable().meta({
    description: 'Given to every published product without a code of its own.',
    example: PRODUCT_TAX_CODE_EXAMPLE,
  }),
  products: z.array(
    z.object({
      productId: z.string().meta({ example: PRODUCT_ID_EXAMPLE }),
      taxCode: z.string().meta({ example: PRODUCT_TAX_CODE_EXAMPLE }),
    }),
  ),
  known: z
    .array(
      z.object({
        code: z.string().meta({ example: PRODUCT_TAX_CODE_EXAMPLE }),
        name: z.string(),
        merchantOfRecordEligible: z.boolean(),
      }),
    )
    .meta({
      description:
        'The codes Pilo knows for this provider, to choose from. Another code of the provider is accepted without a merchant of record.',
    }),
});

export const webhookEventResponseSchema = z.object({
  id: z.string(),
  providerConfigurationId: z.string(),
  externalEventId: z.string(),
  type: z.string().meta({ description: "The provider's event name." }),
  kind: z.enum(WEBHOOK_EVENT_KINDS).nullable().meta({
    description: "Pilo's meaning of the event; null when Pilo has nothing to do.",
  }),
  externalObjectId: z.string().nullable(),
  status: z.enum(WEBHOOK_EVENT_STATUSES),
  attempts: z.number().int(),
  lastError: z.string().nullable(),
  receivedAt: z.iso.datetime(),
  processedAt: z.iso.datetime().nullable(),
});

export const checkoutLinkTokenSchema = z
  .string()
  .min(1)
  .max(CHECKOUT_LINK_TOKEN_MAX_LENGTH)
  .regex(/^[A-Za-z0-9_-]+$/);

export const createCheckoutSchema = z
  .strictObject({
    priceId: z.string().min(1).optional().meta({
      description:
        'A catalog price: Pilo resolves the product, its revision, the provider price and the amount. Or checkoutLink.',
    }),
    checkoutLink: checkoutLinkTokenSchema.optional().meta({
      description:
        "A checkout link's token, in place of priceId: its price, its quantity, its promotion code and its return addresses apply. 404 CHECKOUT_LINK_NOT_FOUND; 422 CHECKOUT_LINK_UNUSABLE with details.reason ARCHIVED or EXPIRED.",
      example: CHECKOUT_LINK_TOKEN_EXAMPLE,
    }),
    quantity: z.number().int().min(1).max(MAX_CHECKOUT_QUANTITY).optional().meta({
      description: "Replaces a link's quantity; 1 when left out without a link.",
    }),
    promotionCode: z.string().trim().min(1).max(PROMOTION_CODE_INPUT_MAX_LENGTH).optional().meta({
      description:
        "A code the buyer typed, compared without case; it replaces a link's code. Refused with 422 PROMOTION_CODE_INVALID and the reason in details.reason.",
    }),
    skipTrial: z.boolean().optional().meta({
      description:
        'true: the subscription starts paid, even when the price has trial days. For an application that grants trials its own way, e.g. once per person rather than once per organization and product. Charged at the checkout, and a promotion code applies as without a trial. Ignored for a one-time price.',
    }),
  })
  .refine((body) => (body.priceId === undefined) !== (body.checkoutLink === undefined), {
    message: 'Give priceId or checkoutLink, not both',
  });

export const checkoutResponseSchema = z
  .object({
    id: z.string().meta({ example: CHECKOUT_ID_EXAMPLE }),
    organizationId: z.string(),
    mode: z.enum(CHECKOUT_MODES).meta({
      description: 'payment: a one-time price (a purchase); subscription: a recurring one.',
    }),
    status: z.enum(CHECKOUT_STATUSES).meta({
      description:
        'PAID only once the provider confirmed the payment; the return page grants nothing.',
    }),
    url: z.string().nullable().meta({ description: "The provider's payment page." }),
    productName: z.string(),
    catalogPriceId: z.string(),
    quantity: z.number().int(),
    interval: z.enum(['month', 'year']).nullable().meta({
      description: 'How often the subscription is billed; null for a one-time payment.',
    }),
    intervalCount: z.number().int().nullable().meta({
      description:
        'Every this many months or years (3 + month: quarterly); null for a one-time payment.',
    }),
    amount: z.number().int().meta({
      description: 'Minor units, for the whole quantity, after the discount: what is charged.',
    }),
    currency: z.string(),
    promotionCode: z.string().nullable().meta({
      description: 'The promotion code applied, as the admin wrote it; null without one.',
    }),
    discountAmount: z.number().int().meta({
      description: 'Minor units the discount took off this payment; 0 without one.',
    }),
    trialDays: z.number().int().nullable().meta({
      description:
        'Days of free trial the subscription starts with; null: none. Nothing is charged at the checkout then (amount 0): the card pays the first period when the trial ends.',
    }),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'Checkout' });

export const cancelSubscriptionSchema = z.strictObject({
  atPeriodEnd: z.boolean().optional().meta({
    description:
      'true: rights stay until the end of the paid period; false: ends as soon as the provider confirms. Defaults to the instance cancellation timing.',
  }),
  reason: z.enum(CANCELLATION_REASONS).optional().meta({
    description: 'Why (#533), passed on to the payment provider.',
  }),
  comment: z.string().trim().min(1).max(CANCELLATION_COMMENT_MAX_LENGTH).optional().meta({
    description: 'Free text about why.',
  }),
});

export const changeSubscriptionSchema = z.strictObject({
  priceId: z.string().min(1).meta({
    description:
      'A recurring catalog price of the same product, or of a product of the same SINGLE group.',
  }),
  quantity: z.number().int().min(1).optional().meta({ description: 'Unchanged when left out.' }),
  effective: z.enum(PLAN_CHANGE_TIMINGS).optional().meta({
    description:
      'IMMEDIATE: prorated and invoiced now, applied once that invoice is paid. NEXT_PERIOD: at the renewal. Defaults to the catalog policy (upgradeTiming / downgradeTiming).',
  }),
});

export const billingSubscriptionResponseSchema = z
  .object({
    id: z.string().meta({ example: SUBSCRIPTION_ID_EXAMPLE }),
    priceId: z.string().nullable().meta({ description: 'The catalog price billed now.' }),
    quantity: z.number().int().nullable(),
    pendingChange: z
      .object({
        priceId: z.string(),
        quantity: z.number().int(),
        effective: z.enum(PLAN_CHANGE_TIMINGS),
        requestedAt: z.iso.datetime(),
      })
      .nullable()
      .meta({ description: 'A change asked to the provider, until the provider applies it.' }),
    status: z.enum(BILLING_SUBSCRIPTION_STATUSES).meta({
      description:
        'TRIALING: in its free trial, rights granted, until the first period is paid. PAST_DUE: a renewal (or the first payment after a trial) failed, the provider retries and rights stay during grace.',
    }),
    currentPeriodStart: z.iso.datetime(),
    currentPeriodEnd: z.iso.datetime().meta({ description: 'End of the last period paid.' }),
    cancelAtPeriodEnd: z.boolean(),
    cancellation: z
      .object({
        reason: z.enum(CANCELLATION_REASONS).nullable(),
        comment: z.string().nullable(),
      })
      .nullable()
      .meta({
        description:
          'Why it is canceled, said here or in the customer portal; null otherwise or once it renews again.',
      }),
    endReason: z.enum(SUBSCRIPTION_END_REASONS).nullable(),
    endedAt: z.iso.datetime().nullable(),
    trialEndsAt: z.iso.datetime().nullable().meta({
      description: 'End of the free trial it started with; null: none.',
    }),
    discount: z
      .object({
        discountId: z.string(),
        percentOff: z.number().int().nullable(),
        amountOff: z.number().int().nullable(),
        currency: z.string().nullable(),
        endsAt: z.iso.datetime().nullable().meta({
          description: 'Periods starting from this date are billed in full; null: FOREVER.',
        }),
        active: z.boolean().meta({ description: 'Whether it applies to the current period.' }),
      })
      .nullable()
      .meta({
        description:
          'The discount the subscription started with, kept through plan changes until it ends.',
      }),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'BillingSubscription' });

export const billingPortalResponseSchema = z.object({
  url: z.string().meta({
    description:
      "A short-lived session of the provider's customer portal: payment methods, invoices, billing details, cancellation. Plan changes go through Pilo.",
  }),
});
export const BILLING_PORTAL_OPENAPI = toOpenApiSchema(billingPortalResponseSchema);

export const CANCEL_SUBSCRIPTION_OPENAPI = toOpenApiSchema(cancelSubscriptionSchema, 'input');
export const CHANGE_SUBSCRIPTION_OPENAPI = toOpenApiSchema(changeSubscriptionSchema, 'input');
export const BILLING_SUBSCRIPTION_OPENAPI = toOpenApiSchema(billingSubscriptionResponseSchema);
export const BILLING_SUBSCRIPTION_LIST_OPENAPI = toOpenApiSchema(
  z.object({ items: z.array(billingSubscriptionResponseSchema), pageInfo: pageInfoSchema }),
);
const salesCheckoutQueryObject = z.strictObject({
  status: z.enum(CHECKOUT_STATUSES).optional(),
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
      (value) => value.startsWith(`${CHECKOUT_ID_PREFIX}_`) && ID_PATTERN.test(value),
      'Expected a checkout id.',
    )
    .optional()
    .meta({ description: '`pageInfo.nextCursor` of the previous page.' }),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(SALES_CHECKOUT_LIST_LIMITS.max)
    .optional()
    .meta({ description: `Default ${SALES_CHECKOUT_LIST_LIMITS.default}.` }),
});

export const salesCheckoutQuerySchema = salesCheckoutQueryObject.refine(isOrderedRange, {
  message: 'from must be before to',
  path: ['to'],
});

// The same filters, without paging: an export holds every row they keep (#217).
export const salesCheckoutExportQuerySchema = salesCheckoutQueryObject
  .omit({ cursor: true, limit: true })
  .refine(isOrderedRange, { message: 'from must be before to', path: ['to'] });

export const salesCheckoutResponseSchema = checkoutResponseSchema
  .omit({ organizationId: true, url: true })
  .extend({
    organization: z.object({
      id: z.string().meta({ example: ORGANIZATION_ID_EXAMPLE }),
      name: z.string().nullable().meta({ description: 'null for a PERSONAL organization.' }),
      ownerEmail: z
        .string()
        .nullable()
        .meta({ description: 'null when the owner’s account is gone.' }),
      logoUrl: z.string().nullable().meta({
        description:
          "The organization's logo: a path of this API (`/v1/organization-logos/…`) serving an uploaded image, or the application's own https address; null without a logo.",
      }),
    }),
    externalSessionId: z
      .string()
      .nullable()
      .meta({ description: "The provider's session; null when it could not be opened." }),
    externalPaymentId: z
      .string()
      .nullable()
      .meta({ description: "The provider's payment, once a one-time price is paid." }),
    taxHandling: z.enum(TAX_HANDLINGS).meta({
      description: "The configuration's tax handling when the checkout was created.",
    }),
    priceTaxBehavior: z.enum(PRICE_TAX_BEHAVIORS).nullable(),
    taxAmount: z.number().int().meta({
      description:
        'The tax the provider computed, known once paid. With `exclusive` prices it was charged on top of `amount`; with `inclusive` ones it is inside `amount`.',
    }),
  });

export const salesCheckoutListResponseSchema = z.object({
  items: z.array(salesCheckoutResponseSchema),
  pageInfo: z.object({
    nextCursor: z
      .string()
      .nullable()
      .meta({ description: 'Pass as `cursor` for the next page; null on the last page.' }),
  }),
  counts: z
    .object({
      pending: z.number().int(),
      paid: z.number().int(),
      failed: z.number().int(),
      expired: z.number().int(),
    })
    .meta({ description: 'For the same search, whatever the status filter.' }),
});

export const analyticsQuerySchema = z.strictObject({
  period: z.enum(ANALYTICS_PERIODS).optional().meta({
    description:
      'Up to now, in whole UTC days (today, 7, 30 or 90 days) or 12 whole UTC months; default 30d. Not with from and to.',
  }),
  from: z.iso.date().optional().meta({
    description: 'First UTC day of a custom range, included; given with `to`.',
    example: '2026-10-01',
  }),
  to: z.iso.date().optional().meta({
    description: 'Last UTC day of a custom range, included, today at the latest.',
    example: '2026-12-31',
  }),
  interval: z
    .enum(ANALYTICS_INTERVALS)
    .optional()
    .meta({
      description: `Buckets of a custom range: UTC days, ISO weeks (from Monday) or calendar months; the first and last may be partial. Default: day up to ${ANALYTICS_DAY_INTERVAL_MAX_DAYS} days, month beyond.`,
    }),
  productIds: z
    .string()
    .regex(/^[^,]+(,[^,]+)*$/, 'Expected product ids separated by commas.')
    .transform((value) => [...new Set(value.split(','))])
    .refine((ids) => ids.length <= ANALYTICS_MAX_PRODUCTS, {
      message: `At most ${ANALYTICS_MAX_PRODUCTS} products.`,
    })
    .optional()
    .meta({
      description:
        'Catalog product ids separated by commas: only their sales count. A subscription counts for its current product.',
    }),
});

const moneyListSchema = z
  .array(
    z.object({
      currency: z.string().meta({ example: 'EUR' }),
      amount: z.number().int().meta({ description: 'Minor units.' }),
    }),
  )
  .meta({ description: 'One amount per currency, never converted.' });

const comparison = <T extends z.ZodType>(schema: T) =>
  z.object({ current: schema, previous: schema });

export const analyticsResponseSchema = z.object({
  period: z.enum(ANALYTICS_PERIODS).nullable().meta({ description: 'null for a custom range.' }),
  productIds: z
    .array(z.string())
    .meta({ description: 'The products it is limited to; empty: every sale.' }),
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  previousFrom: z.iso
    .datetime()
    .meta({ description: 'Start of the previous period, which ends at `from`.' }),
  bucket: z.enum(ANALYTICS_INTERVALS),
  currencies: z.array(z.string()).meta({ description: 'Every currency the instance sold in.' }),
  mrr: comparison(moneyListSchema).meta({
    description: 'Monthly recurring revenue at the end of the period, and at its start.',
  }),
  committedMrr: moneyListSchema.meta({
    description: 'Now: MRR without the subscriptions set to end at their period end.',
  }),
  arpu: moneyListSchema.meta({
    description: 'Now: MRR per organization with a paid subscription, per currency.',
  }),
  revenue: comparison(moneyListSchema).meta({
    description: 'Collected: paid purchases, first periods and paid subscription invoices.',
  }),
  mrrMovement: z
    .object({
      new: moneyListSchema,
      expansion: moneyListSchema,
      contraction: moneyListSchema,
      churned: moneyListSchema,
      net: moneyListSchema,
    })
    .meta({ description: 'During the period: net = new + expansion − contraction − churned.' }),
  activeSubscriptions: comparison(z.number().int()).meta({
    description: 'Paid subscriptions started and not ended, at the end of each period.',
  }),
  newSubscriptions: comparison(z.number().int()),
  canceledSubscriptions: comparison(z.number().int()).meta({
    description: 'Cancellations asked: the subscription may run until its period ends.',
  }),
  churnedSubscriptions: comparison(z.number().int()).meta({
    description: 'Ended during the period, whatever the reason.',
  }),
  churnRate: comparison(z.number().nullable()).meta({
    description: 'Churned ÷ active at the start of the period; null without any.',
  }),
  trialsStarted: comparison(z.number().int()).meta({
    description: 'Free trials started during the period.',
  }),
  trialConversions: comparison(z.number().int()).meta({
    description: 'Free trials whose first period was paid during the period.',
  }),
  trialConversionRate: comparison(z.number().nullable()).meta({
    description:
      'Converted ÷ settled (converted, or ended unpaid) during the period; null without any.',
  }),
  checkoutsStarted: comparison(z.number().int()),
  checkoutsPaid: comparison(z.number().int()),
  checkoutConversion: comparison(z.number().nullable()).meta({
    description: 'Paid ÷ started, for checkouts started in the period; null without any.',
  }),
  notCollected: comparison(moneyListSchema).meta({
    description: 'The frozen amounts of the period’s expired checkouts.',
  }),
  series: z.array(
    z.object({
      start: z.iso.datetime().meta({ description: 'The UTC day or month.' }),
      mrr: moneyListSchema.meta({ description: 'At the end of the bucket.' }),
      activeSubscriptions: z.number().int(),
      revenue: moneyListSchema,
      newSubscriptions: z.number().int(),
      churnedSubscriptions: z.number().int(),
    }),
  ),
});

export const CREATE_CHECKOUT_OPENAPI = toOpenApiSchema(createCheckoutSchema, 'input');
export const CHECKOUT_RESPONSE_OPENAPI = toOpenApiSchema(checkoutResponseSchema);
export const CONFIGURE_PROVIDER_OPENAPI = toOpenApiSchema(configureProviderSchema, 'input');
export const BILLING_SETTINGS_OPENAPI = toOpenApiSchema(billingSettingsSchema, 'input');
export const PUT_PRICE_MAPPING_OPENAPI = toOpenApiSchema(putPriceMappingSchema, 'input');
export const PROVIDER_RESPONSE_OPENAPI = toOpenApiSchema(providerResponseSchema);
export const PROVIDER_CONFIGURATION_LIST_OPENAPI = toOpenApiSchema(
  z.object({ items: z.array(providerConfigurationResponseSchema) }),
);
export const RETIRED_CONFIGURATION_OPENAPI = toOpenApiSchema(retiredConfigurationResponseSchema);

export const BILLING_SETTINGS_RESPONSE_OPENAPI = toOpenApiSchema(billingSettingsResponseSchema);
export const PRICE_MAPPING_RESPONSE_OPENAPI = toOpenApiSchema(priceMappingResponseSchema);
export const PRICE_MAPPING_LIST_OPENAPI = toOpenApiSchema(
  z.object({ items: z.array(priceMappingResponseSchema) }),
);
export const PUBLISH_PRICES_OPENAPI = toOpenApiSchema(publishPricesSchema, 'input');
export const PUBLICATION_REPORT_OPENAPI = toOpenApiSchema(publicationReportResponseSchema);
export const PROVIDER_CATALOG_OPENAPI = toOpenApiSchema(providerCatalogResponseSchema);
export const IMPORT_PROVIDER_CATALOG_OPENAPI = toOpenApiSchema(
  importProviderCatalogSchema,
  'input',
);
export const IMPORT_REPORT_OPENAPI = toOpenApiSchema(importReportResponseSchema);
export const SET_TAX_HANDLING_OPENAPI = toOpenApiSchema(setTaxHandlingSchema, 'input');
export const TAX_HANDLING_RESPONSE_OPENAPI = toOpenApiSchema(taxHandlingResponseSchema);
export const SET_PRODUCT_TAX_CODE_OPENAPI = toOpenApiSchema(setProductTaxCodeSchema, 'input');
export const PRODUCT_TAX_CODES_OPENAPI = toOpenApiSchema(productTaxCodesResponseSchema);
export const WEBHOOK_EVENT_RESPONSE_OPENAPI = toOpenApiSchema(webhookEventResponseSchema);
export const WEBHOOK_EVENT_LIST_OPENAPI = toOpenApiSchema(
  z.object({ items: z.array(webhookEventResponseSchema) }),
);
export const SALES_CHECKOUT_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  salesCheckoutListResponseSchema,
);
export const ANALYTICS_RESPONSE_OPENAPI = toOpenApiSchema(analyticsResponseSchema);

// Discounts and promotion codes (ADR-017 § 1).
const discountNameSchema = z
  .string()
  .min(1)
  .max(DISCOUNT_NAME_MAX_LENGTH)
  .meta({ description: 'Shown to the admin.', example: 'Launch offer' });
const productIdsSchema = z
  .array(z.string().regex(ID_PATTERN))
  .max(DISCOUNT_PRODUCTS_MAX)
  .meta({
    description: 'Catalog products it applies to; empty or absent: every product.',
    example: [PRODUCT_ID_EXAMPLE],
  });
const redemptionLimitSchema = z
  .int()
  .positive()
  .meta({ description: 'Paid checkouts it may be used for, at most.', example: 100 });
const expirySchema = z.iso.datetime({ offset: true }).meta({
  description: 'No new checkout uses it from this instant.',
  example: '2027-01-01T00:00:00Z',
});

export const createDiscountSchema = z.strictObject({
  name: discountNameSchema,
  percentOff: z.int().optional().meta({ description: '1 to 100. Or amountOff.', example: 20 }),
  amountOff: z
    .int()
    .optional()
    .meta({ description: 'Minor units, with currency. Or percentOff.', example: 500 }),
  currency: z.string().optional().meta({ description: 'With amountOff.', example: 'EUR' }),
  duration: z.enum(DISCOUNT_DURATIONS).meta({
    description:
      'ONCE: the first payment; REPEATING: durationMonths months; FOREVER: as long as the subscription.',
  }),
  durationMonths: z.int().optional().meta({ description: 'REPEATING only.', example: 3 }),
  productIds: productIdsSchema.optional(),
  maxRedemptions: redemptionLimitSchema.optional(),
  expiresAt: expirySchema.optional(),
});

export const updateDiscountSchema = z.strictObject({
  name: discountNameSchema.optional(),
  productIds: productIdsSchema.optional(),
  maxRedemptions: redemptionLimitSchema.nullable().optional(),
  expiresAt: expirySchema.nullable().optional(),
});

export const createPromotionCodeSchema = z.strictObject({
  code: z.string().regex(PROMOTION_CODE_PATTERN).meta({
    description: 'What a buyer types: 3 to 40 letters, digits, - or _; unique without case.',
    example: 'SPRING25',
  }),
  maxRedemptions: redemptionLimitSchema.optional(),
  expiresAt: expirySchema.optional(),
});

export const updatePromotionCodeSchema = z.strictObject({
  maxRedemptions: redemptionLimitSchema.nullable().optional(),
  expiresAt: expirySchema.nullable().optional(),
});

const redemptionCountsSchema = z.object({
  redeemed: z.int().meta({ description: 'Paid checkouts that used it.' }),
  reserved: z.int().meta({
    description: 'Pending checkouts holding a place; freed if they fail or expire.',
  }),
});

export const promotionCodeResponseSchema = z.object({
  id: z.string(),
  discountId: z.string(),
  code: z.string(),
  maxRedemptions: z.int().nullable(),
  expiresAt: z.iso.datetime().nullable(),
  status: z.enum(DISCOUNT_STATUSES),
  archivedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  redemptions: redemptionCountsSchema,
});

export const discountResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  percentOff: z.int().nullable(),
  amountOff: z.int().nullable(),
  currency: z.string().nullable(),
  duration: z.enum(DISCOUNT_DURATIONS),
  durationMonths: z.int().nullable(),
  productIds: z.array(z.string()),
  maxRedemptions: z.int().nullable(),
  expiresAt: z.iso.datetime().nullable(),
  status: z.enum(DISCOUNT_STATUSES),
  archivedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  redemptions: redemptionCountsSchema.meta({
    description: 'Across its codes; limits count both.',
  }),
  codes: z.array(promotionCodeResponseSchema),
});

export const CREATE_DISCOUNT_OPENAPI = toOpenApiSchema(createDiscountSchema, 'input');
export const UPDATE_DISCOUNT_OPENAPI = toOpenApiSchema(updateDiscountSchema, 'input');
export const CREATE_PROMOTION_CODE_OPENAPI = toOpenApiSchema(createPromotionCodeSchema, 'input');
export const UPDATE_PROMOTION_CODE_OPENAPI = toOpenApiSchema(updatePromotionCodeSchema, 'input');
export const DISCOUNT_RESPONSE_OPENAPI = toOpenApiSchema(discountResponseSchema);
export const DISCOUNT_LIST_OPENAPI = toOpenApiSchema(
  z.object({ items: z.array(discountResponseSchema) }),
);
export const PROMOTION_CODE_RESPONSE_OPENAPI = toOpenApiSchema(promotionCodeResponseSchema);

// Checkout links (ADR-017 § 4).
const checkoutLinkNameSchema = z
  .string()
  .min(1)
  .max(CHECKOUT_LINK_NAME_MAX_LENGTH)
  .meta({ description: 'Shown to the admin.', example: 'Partner newsletter' });
const linkQuantitySchema = z
  .int()
  .min(1)
  .max(MAX_CHECKOUT_QUANTITY)
  .meta({ description: 'The quantity a checkout from the link starts with.', example: 1 });
const linkPromotionCodeSchema = z.string().regex(ID_PATTERN).meta({
  description:
    'A promotion code applied in advance: it must suit the price (`422 PROMOTION_CODE_INVALID`); its limits are checked at each checkout.',
  example: PROMOTION_CODE_ID_EXAMPLE,
});
const linkUrlTemplate = (description: string) =>
  z.string().max(URL_TEMPLATE_MAX_LENGTH).meta({ description });
const linkSuccessUrlSchema = linkUrlTemplate(
  "Replaces the instance's successUrlTemplate for checkouts from this link; `{checkoutId}` is replaced.",
);
const linkCancelUrlSchema = linkUrlTemplate(
  "Replaces the instance's cancelUrlTemplate for checkouts from this link.",
);

export const createCheckoutLinkSchema = z.strictObject({
  name: checkoutLinkNameSchema,
  priceId: z.string().regex(ID_PATTERN).meta({
    description: 'The catalog price it sells; it never changes.',
    example: CATALOG_PRICE_ID_EXAMPLE,
  }),
  quantity: linkQuantitySchema.optional(),
  promotionCodeId: linkPromotionCodeSchema.optional(),
  successUrlTemplate: linkSuccessUrlSchema.optional(),
  cancelUrlTemplate: linkCancelUrlSchema.optional(),
  expiresAt: expirySchema.optional(),
});

export const updateCheckoutLinkSchema = z.strictObject({
  name: checkoutLinkNameSchema.optional(),
  quantity: linkQuantitySchema.optional(),
  promotionCodeId: linkPromotionCodeSchema.nullable().optional(),
  successUrlTemplate: linkSuccessUrlSchema.nullable().optional(),
  cancelUrlTemplate: linkCancelUrlSchema.nullable().optional(),
  expiresAt: expirySchema.nullable().optional(),
});

export const checkoutLinkResponseSchema = z.object({
  id: z.string(),
  token: z.string().meta({
    description: 'Addresses the link; not a secret: whoever has it may see the offer.',
    example: CHECKOUT_LINK_TOKEN_EXAMPLE,
  }),
  url: z.string().nullable().meta({
    description: "The link in the SaaS's app, from checkoutLinkUrlTemplate; null without it.",
  }),
  name: z.string(),
  priceId: z.string(),
  quantity: z.int(),
  promotionCodeId: z.string().nullable(),
  promotionCode: z.string().nullable().meta({ description: 'The text of its promotion code.' }),
  successUrlTemplate: z.string().nullable(),
  cancelUrlTemplate: z.string().nullable(),
  expiresAt: z.iso.datetime().nullable(),
  status: z.enum(DISCOUNT_STATUSES),
  archivedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const resolvedCheckoutLinkResponseSchema = z.object({
  token: z.string().meta({ example: CHECKOUT_LINK_TOKEN_EXAMPLE }),
  usable: z.boolean().meta({ description: 'Whether a checkout may start from it now.' }),
  reason: z.enum(CHECKOUT_LINK_REFUSALS).nullable().meta({
    description:
      'Why it may not: ARCHIVED, EXPIRED, NOT_SELLABLE (the product or the price is inactive or gone) or PROMOTION_CODE_INVALID (see promotionCodeReason).',
  }),
  promotionCodeReason: z.enum(PROMOTION_CODE_REFUSALS).nullable(),
  product: z
    .object({
      id: z.string(),
      key: z.string().meta({
        description: 'Read GET /v1/catalog/products/{key} for its translated description.',
      }),
    })
    .nullable(),
  price: z
    .object({
      id: z.string(),
      type: z.enum(['recurring', 'one_time']),
      amount: z.int().meta({ description: 'Minor units, for one unit.' }),
      currency: z.string(),
      interval: z.enum(['month', 'year']).nullable(),
      intervalCount: z.int(),
      trialDays: z.int().nullable().meta({
        description:
          'Days of free trial; null: none. An organization that already had this product starts paid.',
      }),
      market: z
        .string()
        .nullable()
        .meta({ description: 'Its market key; null: the default price.' }),
    })
    .nullable(),
  quantity: z.int(),
  promotionCode: z.string().nullable().meta({ description: 'Applied in advance.' }),
  discount: z
    .object({
      percentOff: z.int().nullable(),
      amountOff: z.int().nullable(),
      currency: z.string().nullable(),
      duration: z.enum(DISCOUNT_DURATIONS),
      durationMonths: z.int().nullable(),
    })
    .nullable(),
  subtotal: z.int().nullable().meta({ description: 'Minor units, for the quantity.' }),
  discountAmount: z
    .int()
    .meta({ description: 'Off the first payment; 0 when the code is refused.' }),
  total: z.int().nullable().meta({ description: 'What the first payment would charge.' }),
});

export const CREATE_CHECKOUT_LINK_OPENAPI = toOpenApiSchema(createCheckoutLinkSchema, 'input');
export const UPDATE_CHECKOUT_LINK_OPENAPI = toOpenApiSchema(updateCheckoutLinkSchema, 'input');
export const CHECKOUT_LINK_RESPONSE_OPENAPI = toOpenApiSchema(checkoutLinkResponseSchema);
export const CHECKOUT_LINK_LIST_OPENAPI = toOpenApiSchema(
  z.object({ items: z.array(checkoutLinkResponseSchema) }),
);
export const RESOLVED_CHECKOUT_LINK_OPENAPI = toOpenApiSchema(resolvedCheckoutLinkResponseSchema);
