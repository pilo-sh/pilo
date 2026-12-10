import { afterEach, describe, expect, it, vi } from 'vitest';
import { comparableOf } from '../../application/provider-catalog.js';
import {
  BillingInvalidError,
  ProviderCredentialsInsufficientError,
  ProviderCredentialsRejectedError,
  ProviderUnavailableError,
} from '../../domain/errors.js';
import { StripeBillingProvider } from './stripe-billing-provider.js';

const credentials = { apiSecret: 'sk_test_adapter', webhookSecret: 'whsec_adapter' };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const provider = () => new StripeBillingProvider(credentials);
const list = (data: unknown[], hasMore = false) => ({ object: 'list', data, has_more: hasMore });
const forbidden = () =>
  json({ error: { type: 'invalid_request_error', message: 'No permission for rk_test_x' } }, 403);

afterEach(() => vi.restoreAllMocks());

// What Stripe was asked: the method and the path with its query, in the order sent.
function requests(fetch: { mock: { calls: unknown[][] } }) {
  return fetch.mock.calls.map((call) => {
    const init = call[1] as RequestInit | undefined;
    const url = new URL(String(call[0]));
    return `${init?.method ?? 'GET'} ${url.pathname}${decodeURIComponent(url.search)}`;
  });
}

// Stripe objects as its API returns them (docs.stripe.com/api/products/object and
// /api/prices/object).
const stripeProduct = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  object: 'product',
  active: true,
  name: 'Pro',
  description: null,
  tax_code: null,
  default_price: null,
  metadata: {},
  ...overrides,
});
const stripePrice = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  object: 'price',
  active: true,
  billing_scheme: 'per_unit',
  currency: 'eur',
  custom_unit_amount: null,
  metadata: {},
  product: 'prod_pro',
  recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' },
  tax_behavior: 'unspecified',
  tiers_mode: null,
  transform_quantity: null,
  type: 'recurring',
  unit_amount: 2900,
  unit_amount_decimal: '2900',
  ...overrides,
});
const monthly = (overrides: Record<string, unknown>) => ({
  recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed', ...overrides },
});
const oneTime = { type: 'one_time', recurring: null };

// An account answering its products page by page, and each product's prices.
function account(pages: Record<string, unknown>, prices: Record<string, unknown[]>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(String(input));
    if (url.pathname === '/v1/products') {
      return json(pages[url.searchParams.get('starting_after') ?? ''] ?? list([]));
    }
    if (url.pathname === '/v1/prices') {
      return json(list(prices[url.searchParams.get('product') ?? ''] ?? []));
    }
    return json({ error: { type: 'invalid_request_error', message: 'Not mocked' } }, 404);
  });
}

describe('listing what a Stripe account already sells (#437)', () => {
  it('reads products page by page, then the prices of each, one call after the other', async () => {
    const fetch = account(
      {
        '': list(
          [
            stripeProduct('prod_pro', {
              description: 'Everything in Pro',
              tax_code: 'txcd_10103001',
            }),
            stripeProduct('prod_pack', { name: '5000 credits', tax_code: { id: 'txcd_10000000' } }),
          ],
          true,
        ),
        prod_pack: list([stripeProduct('prod_old', { name: 'Old', active: false })]),
      },
      {
        prod_pro: [
          stripePrice('price_monthly'),
          stripePrice('price_yearly', {
            unit_amount: 29_000,
            recurring: { interval: 'year', interval_count: 1, usage_type: 'licensed' },
            tax_behavior: 'exclusive',
          }),
        ],
        prod_pack: [stripePrice('price_pack', { ...oneTime, unit_amount: 2000, currency: 'usd' })],
      },
    );
    const first = await provider().listCatalog({ limit: 2, after: null });
    expect(first).toEqual({
      products: [
        {
          externalProductId: 'prod_pro',
          name: 'Pro',
          description: 'Everything in Pro',
          active: true,
          taxCode: 'txcd_10103001',
          createdByPilo: false,
          prices: [
            {
              externalPriceId: 'price_monthly',
              type: 'recurring',
              amount: 2900,
              currency: 'EUR',
              interval: 'month',
              intervalCount: 1,
              active: true,
              taxBehavior: 'unspecified',
              createdByPilo: false,
              shape: null,
            },
            {
              externalPriceId: 'price_yearly',
              type: 'recurring',
              amount: 29_000,
              currency: 'EUR',
              interval: 'year',
              intervalCount: 1,
              active: true,
              taxBehavior: 'exclusive',
              createdByPilo: false,
              shape: null,
            },
          ],
        },
        {
          externalProductId: 'prod_pack',
          name: '5000 credits',
          description: null,
          active: true,
          // An expanded tax code is read like its id.
          taxCode: 'txcd_10000000',
          createdByPilo: false,
          prices: [
            {
              externalPriceId: 'price_pack',
              type: 'one_time',
              amount: 2000,
              currency: 'USD',
              interval: null,
              intervalCount: 1,
              active: true,
              taxBehavior: 'unspecified',
              createdByPilo: false,
              shape: null,
            },
          ],
        },
      ],
      // More exist: the next page starts after the last product of this one.
      next: 'prod_pack',
    });
    const second = await provider().listCatalog({ limit: 2, after: first.next });
    expect(second).toEqual({
      products: [expect.objectContaining({ externalProductId: 'prod_old', active: false })],
      next: null,
    });
    expect(requests(fetch)).toEqual([
      'GET /v1/products?limit=2',
      'GET /v1/prices?product=prod_pro&limit=100&expand[0]=data.currency_options',
      'GET /v1/prices?product=prod_pack&limit=100&expand[0]=data.currency_options',
      'GET /v1/products?limit=2&starting_after=prod_pack',
      'GET /v1/prices?product=prod_old&limit=100&expand[0]=data.currency_options',
    ]);
    // Read only: nothing but GET.
    expect(requests(fetch).every((request) => request.startsWith('GET '))).toBe(true);
  });

  it('recognises what Pilo created by the mark it put on it', async () => {
    account(
      { '': list([stripeProduct('pilo_prd_1', { metadata: { pilo_product: 'prd_1' } })]) },
      {
        pilo_prd_1: [
          stripePrice('price_ours', { metadata: { pilo_price: 'prc_1', pilo_product: 'prd_1' } }),
          // Added by hand under Pilo's product.
          stripePrice('price_theirs', { metadata: { team: 'growth' } }),
        ],
      },
    );
    const { products } = await provider().listCatalog({ limit: 10, after: null });
    expect(products[0]).toMatchObject({ createdByPilo: true });
    expect(products[0]!.prices.map((price) => price.createdByPilo)).toEqual([true, false]);
  });

  it('says what makes a price more than an amount per unit, once or per period', async () => {
    account(
      { '': list([stripeProduct('prod_pro')]) },
      {
        prod_pro: [
          stripePrice('price_metered', monthly({ usage_type: 'metered' })),
          stripePrice('price_tiered', {
            billing_scheme: 'tiered',
            tiers_mode: 'graduated',
            unit_amount: null,
            unit_amount_decimal: null,
          }),
          stripePrice('price_packaged', {
            transform_quantity: { divide_by: 10, round: 'up' },
          }),
          stripePrice('price_donation', {
            ...oneTime,
            custom_unit_amount: { minimum: 100, maximum: null, preset: 500 },
            unit_amount: null,
            unit_amount_decimal: null,
          }),
          stripePrice('price_fraction', { unit_amount: null, unit_amount_decimal: '0.5' }),
          stripePrice('price_currencies', {
            currency_options: {
              eur: { unit_amount: 2900, tax_behavior: 'unspecified' },
              usd: { unit_amount: 3200, tax_behavior: 'unspecified' },
            },
          }),
          // Its own currency alone among the options: a plain price.
          stripePrice('price_one_currency', {
            currency_options: { eur: { unit_amount: 2900, tax_behavior: 'unspecified' } },
          }),
          stripePrice('price_weekly', monthly({ interval: 'week' })),
          stripePrice('price_daily', monthly({ interval: 'day', interval_count: 30 })),
          // Stripe's enums are open.
          stripePrice('price_fortnight', monthly({ interval: 'fortnight' })),
          stripePrice('price_archived', { active: false, tax_behavior: 'inclusive' }),
        ],
      },
    );
    const { products } = await provider().listCatalog({ limit: 10, after: null });
    expect(
      products[0]!.prices.map((price) => [
        price.externalPriceId,
        price.shape,
        price.amount,
        price.interval,
        price.intervalCount,
      ]),
    ).toEqual([
      ['price_metered', 'USAGE_BASED', 2900, 'month', 1],
      ['price_tiered', 'TIERED', null, 'month', 1],
      ['price_packaged', 'QUANTITY_TRANSFORMED', 2900, 'month', 1],
      ['price_donation', 'CUSTOMER_CHOSEN_AMOUNT', null, null, 1],
      ['price_fraction', 'FRACTIONAL_AMOUNT', null, 'month', 1],
      ['price_currencies', 'MULTI_CURRENCY', 2900, 'month', 1],
      ['price_one_currency', null, 2900, 'month', 1],
      ['price_weekly', null, 2900, 'week', 1],
      ['price_daily', null, 2900, 'day', 30],
      ['price_fortnight', null, 2900, null, 1],
      ['price_archived', null, 2900, 'month', 1],
    ]);
    expect(products[0]!.prices.at(-1)).toMatchObject({ active: false, taxBehavior: 'inclusive' });
    // None of the shaped prices, nor those billed by the day or the week, has a catalog price
    // that says the same thing.
    expect(products[0]!.prices.map((price) => comparableOf(price) !== null)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      true,
      false,
      false,
      false,
      true,
    ]);
  });

  it('names the right a restricted key lacks, and never echoes Stripe', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(forbidden());
    await expect(provider().listCatalog({ limit: 10, after: null })).rejects.toEqual(
      new ProviderCredentialsInsufficientError(['products']),
    );
    fetch
      .mockResolvedValueOnce(json(list([stripeProduct('prod_pro')])))
      .mockResolvedValueOnce(forbidden());
    const refused = await provider()
      .listCatalog({ limit: 10, after: null })
      .catch((error: unknown) => error);
    expect(refused).toEqual(new ProviderCredentialsInsufficientError(['prices']));
    expect(String((refused as Error).message)).not.toContain('rk_test_x');
    // A revoked key.
    fetch.mockResolvedValueOnce(
      json({ error: { type: 'invalid_request_error', message: 'Invalid API Key: sk_x' } }, 401),
    );
    await expect(provider().listCatalog({ limit: 10, after: null })).rejects.toBeInstanceOf(
      ProviderCredentialsRejectedError,
    );
    // Stripe failing.
    fetch.mockResolvedValue(json({ error: { type: 'api_error', message: 'Oops sk_x' } }, 500));
    const failed = await provider()
      .listCatalog({ limit: 10, after: null })
      .catch((error: unknown) => error);
    expect(failed).toBeInstanceOf(ProviderUnavailableError);
    expect((failed as Error).message).not.toContain('sk_x');
  });

  it('answers a place that is not one of the list as an invalid request', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(
        {
          error: {
            type: 'invalid_request_error',
            param: 'starting_after',
            message: 'No such product: prod_forged',
          },
        },
        400,
      ),
    );
    await expect(
      provider().listCatalog({ limit: 10, after: 'prod_forged' }),
    ).rejects.toBeInstanceOf(BillingInvalidError);
  });
});

describe('describing one Stripe price to import (#437)', () => {
  it('reads the price with its product, in one call', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(
        stripePrice('price_monthly', {
          product: stripeProduct('prod_pro', { tax_code: 'txcd_10103001' }),
          currency_options: { eur: { unit_amount: 2900 } },
        }),
      ),
    );
    await expect(provider().retrieveCatalogPrice('price_monthly')).resolves.toEqual({
      product: {
        externalProductId: 'prod_pro',
        name: 'Pro',
        description: null,
        active: true,
        taxCode: 'txcd_10103001',
        createdByPilo: false,
      },
      price: {
        externalPriceId: 'price_monthly',
        type: 'recurring',
        amount: 2900,
        currency: 'EUR',
        interval: 'month',
        intervalCount: 1,
        active: true,
        taxBehavior: 'unspecified',
        createdByPilo: false,
        shape: null,
      },
    });
    expect(requests(fetch)).toEqual([
      'GET /v1/prices/price_monthly?expand[0]=product&expand[1]=currency_options',
    ]);
  });

  it('describes a plain price exactly as the comparison of a mapping reads it', async () => {
    const plain = [
      stripePrice('price_a'),
      stripePrice('price_b', {
        unit_amount: 0,
        recurring: { interval: 'year', interval_count: 3, usage_type: 'licensed' },
        tax_behavior: 'inclusive',
      }),
      stripePrice('price_c', { ...oneTime, currency: 'jpy', unit_amount: 5000, active: false }),
    ];
    for (const stripe of plain) {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
        // The import's read expands the product; the manual link's does not.
        json(
          new URL(String(input)).search === ''
            ? stripe
            : { ...stripe, product: stripeProduct('prod_pro') },
        ),
      );
      // oxlint-disable-next-line no-await-in-loop
      const entry = await provider().retrieveCatalogPrice(stripe.id);
      // oxlint-disable-next-line no-await-in-loop
      const compared = await provider().retrievePrice(stripe.id);
      const { taxBehavior, ...fields } = compared!;
      expect(comparableOf(entry!.price)).toEqual(fields);
      expect(entry!.price.taxBehavior).toBe(taxBehavior);
      vi.restoreAllMocks();
    }
  });

  it('answers null for a price Stripe does not have, or whose product was deleted', async () => {
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        json({ error: { type: 'invalid_request_error', message: 'No such price' } }, 404),
      )
      .mockResolvedValueOnce(
        json(
          stripePrice('price_orphan', {
            product: { id: 'prod_gone', object: 'product', deleted: true },
          }),
        ),
      )
      .mockResolvedValueOnce(forbidden());
    await expect(provider().retrieveCatalogPrice('price_none')).resolves.toBeNull();
    await expect(provider().retrieveCatalogPrice('price_orphan')).resolves.toBeNull();
    await expect(provider().retrieveCatalogPrice('price_x')).rejects.toEqual(
      new ProviderCredentialsInsufficientError(['prices', 'products']),
    );
    expect(requests(fetch).every((request) => request.startsWith('GET '))).toBe(true);
  });
});
