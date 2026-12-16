import { STUB_BILLING_CONFIGURATION, STUB_BILLING_NOW, STUB_TAX_CODES } from './backends.constants';
import type { StubAnswer, StubBilling, StubPriceMapping } from './backends.types';
import { importCatalog, providerCatalog } from './billing-import';

// The stub's payments with a connected provider (docs/BILLING.md § 5.12, § 5.13): publishing the
// catalog, the tax setting and the product tax codes, with the API's refusals the screens word.

function answer(status: number, body?: unknown): StubAnswer {
  return body === undefined ? { status } : { status, body };
}

function refusal(status: number, code: string, details?: Record<string, unknown>): StubAnswer {
  return answer(status, { code, message: code, ...(details ? { details } : {}) });
}

function taxView(billing: StubBilling) {
  const expected = billing.taxHandling === 'none' ? null : billing.priceTaxBehavior;
  return {
    providerConfigurationId: STUB_BILLING_CONFIGURATION,
    taxHandling: billing.taxHandling,
    priceTaxBehavior: billing.priceTaxBehavior,
    provider: { state: billing.providerTax, missing: billing.missing },
    conflictingPriceIds: expected
      ? billing.mappings
          .filter((one) => one.taxBehavior !== expected)
          .map((one) => one.catalogPriceId)
      : [],
  };
}

function codesView(billing: StubBilling) {
  return {
    provider: 'stripe',
    defaultTaxCode: billing.defaultTaxCode,
    products: Object.entries(billing.taxCodes).map(([productId, taxCode]) => ({
      productId,
      taxCode,
    })),
    known: STUB_TAX_CODES,
  };
}

// Publishes one price: an error code, or the mapping Pilo records.
function publishOne(billing: StubBilling, priceId: string): StubPriceMapping | string {
  const product = billing.products.find((one) => one.prices.some((price) => price.id === priceId));
  const price = product?.prices.find((one) => one.id === priceId);
  if (!product || !price) return 'PRICE_NOT_FOUND';
  const failure = billing.publishFailures[priceId];
  if (failure) return failure;
  const existing = billing.mappings.find((one) => one.catalogPriceId === priceId);
  if (existing) return existing.origin === 'MANUAL' ? 'PRICE_NOT_PUBLISHABLE' : existing;
  if (!product.active || !price.active) return 'PRICE_NOT_PUBLISHABLE';
  const mapping: StubPriceMapping = {
    catalogPriceId: priceId,
    providerConfigurationId: STUB_BILLING_CONFIGURATION,
    externalPriceId: `price_pilo_${priceId}`,
    origin: 'CREATED',
    taxBehavior: billing.taxHandling === 'none' ? 'unspecified' : billing.priceTaxBehavior,
    createdAt: STUB_BILLING_NOW,
  };
  billing.mappings.push(mapping);
  return mapping;
}

// A failed event queued again: answered at once, still FAILED (#469).
function retryWebhookEvent(billing: StubBilling, id: string): StubAnswer {
  const event = billing.webhookEvents?.find((one) => one.id === id);
  if (!event) return refusal(404, 'WEBHOOK_EVENT_NOT_FOUND');
  if (event.status !== 'FAILED') return refusal(409, 'WEBHOOK_EVENT_NOT_FAILED');
  return answer(202, event);
}

// The payments routes; undefined for any other.
export function billingAnswer(
  billing: StubBilling,
  route: string,
  body: Record<string, unknown>,
  query: Record<string, string> = {},
): StubAnswer | undefined {
  const retried = /^POST \/v1\/admin\/billing\/webhook-events\/([^/]+)\/retry$/.exec(route);
  if (retried) return retryWebhookEvent(billing, decodeURIComponent(retried[1] ?? ''));
  switch (route) {
    case 'GET /v1/admin/billing/provider':
      return answer(200, {
        configured: true,
        id: STUB_BILLING_CONFIGURATION,
        key: 'stripe-main',
        webhookPath: '/v1/billing/webhooks/stripe-main',
        webhookUrl: billing.webhookUrl ?? null,
        provider: 'stripe',
        mode: 'PAYMENT_PROCESSOR',
        externalAccountId: 'acct_stub',
        accountName: 'Acme',
        livemode: false,
        webhookSource: 'CREATED',
      });
    case 'GET /v1/admin/catalog/products':
      return answer(200, { items: billing.products });
    case 'GET /v1/admin/catalog/markets':
      return answer(200, { items: [] });
    case 'GET /v1/admin/billing/prices':
      return answer(200, { items: billing.mappings });
    case 'GET /v1/admin/billing/webhook-events':
      return answer(200, {
        items: (billing.webhookEvents ?? []).filter(
          (event) => !query['status'] || event.status === query['status'],
        ),
      });
    case 'POST /v1/admin/billing/prices/publish': {
      const productId = typeof body['productId'] === 'string' ? body['productId'] : undefined;
      const counts = { published: 0, unchanged: 0, skipped: 0, failed: 0 };
      const items = billing.products
        .filter((product) => product.active && (!productId || product.id === productId))
        .flatMap((product) =>
          product.prices
            .filter((price) => price.active)
            .map((price) => {
              const before = billing.mappings.find((one) => one.catalogPriceId === price.id);
              const result = publishOne(billing, price.id);
              const outcome =
                before?.origin === 'MANUAL'
                  ? 'SKIPPED'
                  : before
                    ? 'UNCHANGED'
                    : typeof result === 'string'
                      ? 'FAILED'
                      : 'PUBLISHED';
              counts[
                outcome === 'PUBLISHED'
                  ? 'published'
                  : outcome === 'UNCHANGED'
                    ? 'unchanged'
                    : outcome === 'SKIPPED'
                      ? 'skipped'
                      : 'failed'
              ] += 1;
              return {
                catalogPriceId: price.id,
                productId: product.id,
                outcome,
                reason: outcome === 'SKIPPED' ? 'LINKED_MANUALLY' : null,
                mapping: typeof result === 'string' ? null : result,
                error:
                  outcome === 'FAILED' && typeof result === 'string'
                    ? { code: result, message: result }
                    : null,
              };
            }),
        );
      return answer(200, { items, counts });
    }
    case 'GET /v1/admin/billing/provider-catalog':
      return answer(200, providerCatalog(billing, query['cursor']));
    case 'POST /v1/admin/billing/provider-catalog/import': {
      const selection = Array.isArray(body['products']) ? body['products'] : [];
      const total = selection.reduce(
        (sum: number, one: { prices?: unknown[] }) => sum + (one.prices?.length ?? 0),
        0,
      );
      const report = total > 0 && total <= 50 ? importCatalog(billing, selection) : undefined;
      return report ? answer(200, report) : refusal(400, 'INVALID_REQUEST');
    }
    case 'GET /v1/admin/billing/tax':
      return answer(200, taxView(billing));
    case 'PUT /v1/admin/billing/tax': {
      const handling = body['taxHandling'];
      const behavior = body['priceTaxBehavior'];
      if (handling !== 'none' && handling !== 'provider_tax' && handling !== 'merchant_of_record') {
        return refusal(400, 'INVALID_REQUEST');
      }
      if (
        handling === 'none'
          ? behavior !== undefined
          : behavior !== 'exclusive' && behavior !== 'inclusive'
      ) {
        return refusal(400, 'INVALID_REQUEST');
      }
      if (handling === 'provider_tax' && billing.providerTax === 'NOT_CONFIGURED') {
        return refusal(422, 'TAX_NOT_CONFIGURED_AT_PROVIDER', { missing: billing.missing });
      }
      const expected = handling === 'none' ? null : (behavior as 'exclusive' | 'inclusive');
      const conflicting = expected
        ? billing.mappings.filter((one) => one.taxBehavior !== expected)
        : [];
      if (conflicting.length && body['republish'] !== true) {
        return refusal(409, 'TAX_BEHAVIOR_CONFLICT', {
          catalogPriceIds: conflicting.map((one) => one.catalogPriceId),
        });
      }
      for (const mapping of conflicting) {
        mapping.origin = 'CREATED';
        mapping.taxBehavior = expected;
        mapping.externalPriceId = `price_pilo_${mapping.catalogPriceId}_${expected}`;
      }
      billing.taxHandling = handling;
      billing.priceTaxBehavior = expected;
      return answer(200, taxView(billing));
    }
    case 'GET /v1/admin/billing/product-tax-codes':
      return answer(200, codesView(billing));
    case 'PUT /v1/admin/billing/product-tax-codes/default': {
      const code = body['taxCode'];
      billing.defaultTaxCode = typeof code === 'string' ? code : null;
      return answer(200, codesView(billing));
    }
    default: {
      const one = /^POST \/v1\/admin\/billing\/prices\/([^/]+)\/publish$/.exec(route);
      if (one) {
        const result = publishOne(billing, decodeURIComponent(one[1] ?? ''));
        return typeof result === 'string'
          ? refusal(result === 'PRICE_NOT_FOUND' ? 404 : 422, result)
          : answer(200, result);
      }
      const product = /^PUT \/v1\/admin\/billing\/product-tax-codes\/products\/([^/]+)$/.exec(
        route,
      );
      if (product) {
        const id = decodeURIComponent(product[1] ?? '');
        const code = body['taxCode'];
        if (typeof code === 'string') billing.taxCodes[id] = code;
        else delete billing.taxCodes[id];
        return answer(200, codesView(billing));
      }
      return undefined;
    }
  }
}
