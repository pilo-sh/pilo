import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ProviderCheckoutRequest,
  ProviderPublication,
} from '../../application/billing.types.js';
import {
  PriceNotRepresentableError,
  ProductTaxCodeInvalidError,
  ProviderCredentialsInsufficientError,
  ProviderObjectConflictError,
  ProviderUnavailableError,
} from '../../domain/errors.js';
import { StripeBillingProvider } from './stripe-billing-provider.js';
import {
  STRIPE_MANAGED_PAYMENTS_FORBIDDEN_PARAMS,
  STRIPE_MANAGED_PAYMENTS_TAX_CODES,
} from './stripe.constants.js';

const credentials = { apiSecret: 'sk_test_adapter', webhookSecret: 'whsec_adapter' };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const provider = () => new StripeBillingProvider(credentials);

afterEach(() => vi.restoreAllMocks());

// What Stripe was asked: method, path and the request's parameters, in the order sent.
function requests(fetch: { mock: { calls: unknown[][] } }) {
  return fetch.mock.calls.map((call) => {
    const init = call[1] as RequestInit | undefined;
    const url = new URL(String(call[0]));
    return {
      method: init?.method ?? 'GET',
      path: `${url.pathname}${url.search}`,
      params: [...new URLSearchParams(String(init?.body ?? ''))],
      idempotencyKey: new Headers(init?.headers).get('idempotency-key'),
    };
  });
}

const session = () =>
  vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () =>
      json({ id: 'cs_1', object: 'checkout.session', url: 'https://pay.test/cs_1' }),
    );

const sale: Omit<ProviderCheckoutRequest, 'mode' | 'tax' | 'trialDays' | 'externalCouponId'> = {
  externalCustomerId: 'cus_1',
  externalPriceId: 'price_1',
  quantity: 2,
  reference: 'chk_1',
  successUrl: 'https://app.test/done',
  cancelUrl: 'https://app.test/cancel',
  invoice: null,
};
const payment = { ...sale, mode: 'payment' as const, trialDays: null, externalCouponId: null };
const subscribing = {
  ...sale,
  mode: 'subscription' as const,
  trialDays: null,
  externalCouponId: null,
};

// The parameters of a session, exactly, per kind of sale: what was sent before tax handling
// existed (compared with the previous adapter, request for request, when this was written).
const SALE = {
  payment: [
    ['mode', 'payment'],
    ['customer', 'cus_1'],
    ['line_items[0][price]', 'price_1'],
    ['line_items[0][quantity]', '2'],
    ['client_reference_id', 'chk_1'],
    ['metadata[checkoutId]', 'chk_1'],
    ['success_url', 'https://app.test/done'],
    ['cancel_url', 'https://app.test/cancel'],
  ],
  paymentWithCoupon: [
    ['mode', 'payment'],
    ['customer', 'cus_1'],
    ['line_items[0][price]', 'price_1'],
    ['line_items[0][quantity]', '2'],
    ['discounts[0][coupon]', 'platform_dsc_1'],
    ['client_reference_id', 'chk_1'],
    ['metadata[checkoutId]', 'chk_1'],
    ['success_url', 'https://app.test/done'],
    ['cancel_url', 'https://app.test/cancel'],
  ],
  subscription: [
    ['mode', 'subscription'],
    ['customer', 'cus_1'],
    ['line_items[0][price]', 'price_1'],
    ['line_items[0][quantity]', '2'],
    ['client_reference_id', 'chk_1'],
    ['metadata[checkoutId]', 'chk_1'],
    ['subscription_data[metadata][checkoutId]', 'chk_1'],
    ['success_url', 'https://app.test/done'],
    ['cancel_url', 'https://app.test/cancel'],
  ],
  subscriptionWithTrialAndCoupon: [
    ['mode', 'subscription'],
    ['customer', 'cus_1'],
    ['line_items[0][price]', 'price_1'],
    ['line_items[0][quantity]', '2'],
    ['discounts[0][coupon]', 'platform_dsc_1'],
    ['client_reference_id', 'chk_1'],
    ['metadata[checkoutId]', 'chk_1'],
    ['subscription_data[metadata][checkoutId]', 'chk_1'],
    ['subscription_data[trial_period_days]', '14'],
    ['payment_method_collection', 'always'],
    ['success_url', 'https://app.test/done'],
    ['cancel_url', 'https://app.test/cancel'],
  ],
};
const CASES = [
  ['a payment', payment, SALE.payment],
  [
    'a payment with a coupon',
    { ...payment, externalCouponId: 'platform_dsc_1' },
    SALE.paymentWithCoupon,
  ],
  ['a subscription', subscribing, SALE.subscription],
  [
    'a subscription with a trial and a coupon',
    { ...subscribing, trialDays: 14, externalCouponId: 'platform_dsc_1' },
    SALE.subscriptionWithTrialAndCoupon,
  ],
] as const;
const PROVIDER_TAX = [
  ['automatic_tax[enabled]', 'true'],
  ['tax_id_collection[enabled]', 'true'],
  ['billing_address_collection', 'required'],
  ['customer_update[address]', 'auto'],
  ['customer_update[name]', 'auto'],
];
const MERCHANT_OF_RECORD = [['managed_payments[enabled]', 'true']];

// A Stripe subscription about to change at its renewal, and the account answering for it.
const scheduledSubscription = (automaticTax: boolean, managed = false) => ({
  id: 'sub_1',
  object: 'subscription',
  schedule: null,
  automatic_tax: { enabled: automaticTax },
  managed_payments: managed ? { enabled: true } : null,
  items: {
    object: 'list',
    data: [{ id: 'si_1', price: { id: 'price_a' }, quantity: 1, current_period_end: 200 }],
  },
});
const accountOf = (current: unknown) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const path = new URL(String(url)).pathname;
    if (path === '/v1/subscriptions/sub_1') {
      return json(current);
    }
    if (path.startsWith('/v1/prices/')) {
      return json({ id: 'price_b', recurring: { interval: 'month', interval_count: 1 } });
    }
    return json({ id: 'sub_sched_1', current_phase: { start_date: 100 }, phases: [] });
  });
const phases = (fetch: { mock: { calls: unknown[][] } }) =>
  requests(fetch)
    .at(-1)!
    .params.filter(([name]) => name.includes('automatic_tax'));
const lacksRights = () =>
  json({ error: { type: 'invalid_request_error', message: 'rk_test_secret lacks' } }, 403);
const refuse = (param: string) => () =>
  json({ error: { type: 'invalid_request_error', param, message: 'Invalid' } }, 400);

describe('the Checkout Session of each tax handling (#437)', () => {
  it.each(CASES)('none sends %s exactly as before tax handling existed', async (_, input, sent) => {
    const fetch = session();
    await provider().createCheckout({ ...input, tax: 'none' });
    expect(requests(fetch)).toEqual([
      {
        method: 'POST',
        path: '/v1/checkout/sessions',
        params: sent,
        idempotencyKey: 'checkout-chk_1',
      },
    ]);
  });

  it.each(CASES)(
    'provider_tax adds automatic tax, the tax id and the address to %s',
    async (_, input, sent) => {
      const fetch = session();
      await provider().createCheckout({ ...input, tax: 'provider_tax' });
      expect(requests(fetch)[0]?.params).toEqual([...sent, ...PROVIDER_TAX]);
    },
  );

  it.each(CASES)(
    'merchant_of_record turns Managed Payments on for %s, and sends nothing it forbids',
    async (_, input, sent) => {
      const fetch = session();
      await provider().createCheckout({ ...input, tax: 'merchant_of_record' });
      const { params } = requests(fetch)[0]!;
      expect(params).toEqual([...sent, ...MERCHANT_OF_RECORD]);
      // `a.b` of the documented list is `a[b]` in the request, with anything nested under it.
      const names = params.map(([name]) => name);
      for (const forbidden of STRIPE_MANAGED_PAYMENTS_FORBIDDEN_PARAMS[input.mode]) {
        const [head, ...rest] = forbidden.split('.');
        const prefix = `${head}${rest.map((part) => `[${part}]`).join('')}`;
        expect(names.filter((name) => name === prefix || name.startsWith(`${prefix}[`))).toEqual(
          [],
        );
      }
    },
  );

  it('asks an invoice of a paid one-time sale, with the seller in its footer (#509)', async () => {
    const issuer = {
      legalName: 'Example SAS',
      address: '1 rue de la Paix\n75002 Paris',
      taxId: 'TVA FR12345678901',
      legalNotice: null,
    };
    for (const tax of ['none', 'provider_tax'] as const) {
      const fetch = session();
      await provider().createCheckout({ ...payment, tax, invoice: issuer });
      const params = new Map(requests(fetch)[0]?.params as [string, string][]);
      expect(params.get('invoice_creation[enabled]')).toBe('true');
      expect(params.get('invoice_creation[invoice_data][footer]')).toBe(
        'Example SAS\n1 rue de la Paix\n75002 Paris\nTVA FR12345678901',
      );
      expect(params.get('invoice_creation[invoice_data][metadata][checkoutId]')).toBe('chk_1');
      fetch.mockRestore();
    }
    // A subscription is invoiced by Stripe already; a merchant of record is never asked one.
    const subscribed = session();
    await provider().createCheckout({ ...subscribing, tax: 'none', invoice: issuer });
    expect(
      requests(subscribed)[0]?.params.some(([name]) => name!.startsWith('invoice_creation')),
    ).toBe(false);
    subscribed.mockRestore();
    const refused = session();
    await expect(
      provider().createCheckout({ ...payment, tax: 'merchant_of_record', invoice: issuer }),
    ).rejects.toThrow();
    expect(refused).not.toHaveBeenCalled();
  });

  it('lists as forbidden what the documentation lists, per mode', () => {
    expect(STRIPE_MANAGED_PAYMENTS_FORBIDDEN_PARAMS.subscription).toEqual(
      expect.arrayContaining([
        'adaptive_pricing',
        'automatic_tax',
        'tax_id_collection',
        'subscription_data.default_tax_rates',
        'payment_method_configuration',
        'payment_method_types',
        'customer_update.name',
        'customer_update.address',
        'shipping_address_collection',
        'shipping_options',
        'subscription_data.invoice_settings',
        'invoice_creation',
        'custom_text.submit.message',
      ]),
    );
    expect(STRIPE_MANAGED_PAYMENTS_FORBIDDEN_PARAMS.payment).toEqual(
      expect.arrayContaining([
        'automatic_tax',
        'tax_id_collection',
        'customer_update.name',
        'customer_update.address',
        'payment_intent_data.statement_descriptor',
        'payment_intent_data.statement_descriptor_suffix',
        'payment_intent_data.receipt_email',
      ]),
    );
    // What provider_tax sends is exactly what merchant_of_record must never send.
    for (const [sent] of PROVIDER_TAX.filter(([name]) => name !== 'billing_address_collection')) {
      const path = sent!
        .replaceAll('[', '.')
        .replaceAll(']', '')
        .replace(/\.enabled$/, '');
      expect(STRIPE_MANAGED_PAYMENTS_FORBIDDEN_PARAMS.subscription).toContain(path);
      expect(STRIPE_MANAGED_PAYMENTS_FORBIDDEN_PARAMS.payment).toContain(path);
    }
  });

  it('reads the tax of a session, and of an invoice', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      json({
        id: 'cs_1',
        object: 'checkout.session',
        client_reference_id: 'chk_1',
        status: 'complete',
        payment_status: 'paid',
        payment_intent: 'pi_1',
        amount_subtotal: 3900,
        amount_total: 4680,
        total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 780 },
        currency: 'eur',
      }),
    );
    await expect(provider().retrieveCheckout('cs_1')).resolves.toMatchObject({
      amountTotal: 4680,
      amountTax: 780,
    });
    fetch.mockResolvedValueOnce(
      json({
        id: 'sub_1',
        object: 'subscription',
        status: 'active',
        cancel_at_period_end: false,
        start_date: 1_790_000_000,
        latest_invoice: {
          id: 'in_1',
          status: 'paid',
          amount_due: 4680,
          amount_paid: 4680,
          total: 4680,
          total_excluding_tax: 3900,
          currency: 'eur',
        },
        items: {
          object: 'list',
          data: [
            {
              id: 'si_1',
              price: { id: 'price_pro' },
              quantity: 1,
              current_period_start: 1_792_000_000,
              current_period_end: 1_794_600_000,
            },
          ],
        },
      }),
    );
    await expect(provider().retrieveSubscription('sub_1')).resolves.toMatchObject({
      latestInvoice: { amountPaid: 4680, taxAmount: 780, paid: true },
    });
  });

  it('keeps automatic tax on the phases of a change planned for the renewal', async () => {
    const change = { externalPriceId: 'price_b', quantity: 1, timing: 'NEXT_PERIOD' as const };

    let fetch = accountOf(scheduledSubscription(true));
    await provider().changeSubscription('sub_1', change);
    expect(phases(fetch)).toEqual([
      ['phases[0][automatic_tax][enabled]', 'true'],
      ['phases[1][automatic_tax][enabled]', 'true'],
    ]);
    vi.restoreAllMocks();
    // Without automatic tax nothing is sent: the request is the one of before.
    fetch = accountOf(scheduledSubscription(false));
    await provider().changeSubscription('sub_1', change);
    expect(phases(fetch)).toEqual([]);
    vi.restoreAllMocks();
    // Stripe controls the tax of a Managed Payments subscription.
    fetch = accountOf(scheduledSubscription(true, true));
    await provider().changeSubscription('sub_1', change);
    expect(phases(fetch)).toEqual([]);
  });

  it('says whether Stripe Tax is set up, and what is missing', async () => {
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ object: 'tax.settings', status: 'active' }))
      .mockResolvedValueOnce(
        json({
          object: 'tax.settings',
          status: 'pending',
          status_details: { pending: { missing_fields: ['head_office'] } },
        }),
      )
      .mockResolvedValueOnce(
        json({ error: { type: 'invalid_request_error', message: 'No permission' } }, 403),
      );
    await expect(provider().taxStatus()).resolves.toEqual({ state: 'READY', missing: [] });
    await expect(provider().taxStatus()).resolves.toEqual({
      state: 'NOT_CONFIGURED',
      missing: ['head_office'],
    });
    await expect(provider().taxStatus()).rejects.toEqual(
      new ProviderCredentialsInsufficientError(['tax_settings']),
    );
    expect(requests(fetch)[0]).toMatchObject({ method: 'GET', path: '/v1/tax/settings' });
  });

  it('knows the product tax codes eligible with Stripe as merchant of record', () => {
    const adapter = provider();
    expect(adapter.taxCodes()).toHaveLength(STRIPE_MANAGED_PAYMENTS_TAX_CODES.length);
    expect(adapter.taxCodes()).toContainEqual({
      code: 'txcd_10103001',
      name: 'Software as a service (SaaS) - business use',
      merchantOfRecordEligible: true,
    });
    expect(new Set(adapter.taxCodes().map(({ code }) => code)).size).toBe(
      STRIPE_MANAGED_PAYMENTS_TAX_CODES.length,
    );
    expect(adapter.taxCodeSupport('txcd_10000000')).toEqual({
      valid: true,
      merchantOfRecordEligible: true,
    });
    // A physical good: a Stripe code, never sold through Managed Payments.
    expect(adapter.taxCodeSupport('txcd_99999999')).toEqual({
      valid: true,
      merchantOfRecordEligible: false,
    });
    expect(adapter.taxCodeSupport('saas')).toEqual({
      valid: false,
      merchantOfRecordEligible: false,
    });
  });
});

const publication: ProviderPublication = {
  catalogProductId: 'prd_1',
  catalogPriceId: 'prc_1',
  name: 'Pro',
  description: 'Everything in Pro',
  taxCode: 'txcd_10103001',
  price: {
    type: 'recurring',
    amount: 3900,
    currency: 'EUR',
    interval: 'month',
    intervalCount: 1,
    active: true,
  },
  taxBehavior: 'exclusive',
};
const stripeProduct = (overrides: Record<string, unknown> = {}) => ({
  id: 'pilo_prd_1',
  object: 'product',
  active: true,
  name: 'Pro',
  description: 'Everything in Pro',
  tax_code: 'txcd_10103001',
  metadata: { pilo_product: 'prd_1' },
  ...overrides,
});
const stripePrice = (overrides: Record<string, unknown> = {}) => ({
  id: 'price_1',
  object: 'price',
  active: true,
  type: 'recurring',
  unit_amount: 3900,
  currency: 'eur',
  recurring: { interval: 'month', interval_count: 1 },
  tax_behavior: 'exclusive',
  metadata: { pilo_price: 'prc_1', pilo_product: 'prd_1' },
  ...overrides,
});
const exists = () =>
  json(
    {
      error: {
        type: 'invalid_request_error',
        code: 'resource_already_exists',
        message: 'Product already exists.',
      },
    },
    400,
  );
const list = (data: unknown[]) => json({ object: 'list', data, has_more: false });

// A Stripe account answering each call from `routes`, first match first.
function stripe(routes: [method: string, path: RegExp, answer: () => Response][]) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const path = new URL(String(url)).pathname;
    const route = routes.find(
      ([method, pattern]) => method === (init?.method ?? 'GET') && pattern.test(path),
    );
    if (!route) {
      throw new Error(`Unexpected call ${init?.method} ${path}`);
    }
    return route[2]();
  });
}

describe('publishing a catalog price to Stripe (#437)', () => {
  it('creates the product and the price, marked as Pilo’s with the catalog ids', async () => {
    const fetch = stripe([
      ['POST', /^\/v1\/products$/, () => json(stripeProduct())],
      ['GET', /^\/v1\/prices$/, () => list([])],
      ['POST', /^\/v1\/prices$/, () => json(stripePrice())],
    ]);
    await expect(provider().ensureProductAndPrice(publication)).resolves.toEqual({
      externalProductId: 'pilo_prd_1',
      externalPriceId: 'price_1',
    });
    expect(requests(fetch)).toEqual([
      {
        method: 'POST',
        path: '/v1/products',
        params: [
          ['id', 'pilo_prd_1'],
          ['name', 'Pro'],
          ['description', 'Everything in Pro'],
          ['tax_code', 'txcd_10103001'],
          ['metadata[pilo_product]', 'prd_1'],
        ],
        idempotencyKey: expect.any(String),
      },
      {
        method: 'GET',
        path: '/v1/prices?product=pilo_prd_1&limit=100',
        params: [],
        idempotencyKey: null,
      },
      {
        method: 'POST',
        path: '/v1/prices',
        params: [
          ['product', 'pilo_prd_1'],
          ['currency', 'eur'],
          ['unit_amount', '3900'],
          ['recurring[interval]', 'month'],
          ['recurring[interval_count]', '1'],
          ['tax_behavior', 'exclusive'],
          ['metadata[pilo_price]', 'prc_1'],
          ['metadata[pilo_product]', 'prd_1'],
        ],
        idempotencyKey: 'price-prc_1-exclusive',
      },
    ]);
  });

  it('says nothing of tax, of a description or of a tax code it was not given', async () => {
    const fetch = stripe([
      ['POST', /^\/v1\/products$/, () => json(stripeProduct())],
      ['GET', /^\/v1\/prices$/, () => list([])],
      ['POST', /^\/v1\/prices$/, () => json(stripePrice({ type: 'one_time', recurring: null }))],
    ]);
    await provider().ensureProductAndPrice({
      ...publication,
      description: null,
      taxCode: null,
      taxBehavior: 'unspecified',
      price: { ...publication.price, type: 'one_time', interval: null },
    });
    const [product, , price] = requests(fetch);
    expect(product?.params.map(([name]) => name)).toEqual(['id', 'name', 'metadata[pilo_product]']);
    expect(price?.params.map(([name]) => name)).toEqual([
      'product',
      'currency',
      'unit_amount',
      'metadata[pilo_price]',
      'metadata[pilo_product]',
    ]);
    expect(price?.idempotencyKey).toBe('price-prc_1-unspecified');
  });

  it('finds the product and the price again instead of creating others', async () => {
    const fetch = stripe([
      ['POST', /^\/v1\/products$/, exists],
      ['GET', /^\/v1\/products\/pilo_prd_1$/, () => json(stripeProduct())],
      [
        'GET',
        /^\/v1\/prices$/,
        () =>
          list([
            // Another catalog price, another tax behaviour, and a price that is not Pilo's.
            stripePrice({ id: 'price_other', metadata: { pilo_price: 'prc_2' } }),
            stripePrice({ id: 'price_inclusive', tax_behavior: 'inclusive' }),
            stripePrice({ id: 'price_by_hand', metadata: {} }),
            stripePrice({ id: 'price_found' }),
          ]),
      ],
    ]);
    await expect(provider().ensureProductAndPrice(publication)).resolves.toEqual({
      externalProductId: 'pilo_prd_1',
      externalPriceId: 'price_found',
    });
    // Nothing differs: neither the product nor a price is written.
    expect(requests(fetch).map(({ method, path }) => `${method} ${path}`)).toEqual([
      'POST /v1/products',
      'GET /v1/products/pilo_prd_1',
      'GET /v1/prices?product=pilo_prd_1&limit=100',
    ]);
  });

  it('brings a product found again to what the catalog says, and offers its price again', async () => {
    const fetch = stripe([
      ['POST', /^\/v1\/products$/, exists],
      [
        'GET',
        /^\/v1\/products\/pilo_prd_1$/,
        () =>
          json(stripeProduct({ name: 'Old', active: false, tax_code: { id: 'txcd_10000000' } })),
      ],
      ['POST', /^\/v1\/products\/pilo_prd_1$/, () => json(stripeProduct())],
      ['GET', /^\/v1\/prices$/, () => list([stripePrice({ active: false })])],
      ['POST', /^\/v1\/prices\/price_1$/, () => json(stripePrice())],
    ]);
    await provider().ensureProductAndPrice(publication);
    const sent = requests(fetch).filter(({ method }) => method === 'POST');
    expect(sent[1]).toMatchObject({
      path: '/v1/products/pilo_prd_1',
      params: [
        ['active', 'true'],
        ['name', 'Pro'],
        ['tax_code', 'txcd_10103001'],
      ],
    });
    expect(sent[2]).toMatchObject({ path: '/v1/prices/price_1', params: [['active', 'true']] });
  });

  it('never uses a product that is not Pilo’s under its id', async () => {
    const fetch = stripe([
      ['POST', /^\/v1\/products$/, exists],
      ['GET', /^\/v1\/products\/pilo_prd_1$/, () => json(stripeProduct({ metadata: {} }))],
    ]);
    await expect(provider().ensureProductAndPrice(publication)).rejects.toEqual(
      new ProviderObjectConflictError('product'),
    );
    expect(requests(fetch).some(({ path }) => path.startsWith('/v1/prices'))).toBe(false);
  });

  it('names the permission a restricted key lacks', async () => {
    stripe([['POST', /^\/v1\/products$/, lacksRights]]);
    await expect(provider().ensureProductAndPrice(publication)).rejects.toEqual(
      new ProviderCredentialsInsufficientError(['products']),
    );
    vi.restoreAllMocks();
    stripe([
      ['POST', /^\/v1\/products$/, () => json(stripeProduct())],
      ['GET', /^\/v1\/prices$/, lacksRights],
    ]);
    await expect(provider().ensureProductAndPrice(publication)).rejects.toEqual(
      new ProviderCredentialsInsufficientError(['prices']),
    );
  });

  it('refuses what Stripe cannot represent, before or after asking', async () => {
    const fetch = stripe([]);
    await expect(
      provider().ensureProductAndPrice({
        ...publication,
        price: { ...publication.price, interval: 'year', intervalCount: 4 },
      }),
    ).rejects.toEqual(new PriceNotRepresentableError('intervalCount'));
    expect(fetch).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    stripe([
      ['POST', /^\/v1\/products$/, () => json(stripeProduct())],
      ['GET', /^\/v1\/prices$/, () => list([])],
      ['POST', /^\/v1\/prices$/, refuse('currency')],
    ]);
    await expect(provider().ensureProductAndPrice(publication)).rejects.toEqual(
      new PriceNotRepresentableError('currency'),
    );
    vi.restoreAllMocks();
    stripe([['POST', /^\/v1\/products$/, refuse('tax_code')]]);
    await expect(provider().ensureProductAndPrice(publication)).rejects.toEqual(
      new ProductTaxCodeInvalidError('txcd_10103001'),
    );
    vi.restoreAllMocks();
    // Anything else keeps Stripe's message inside.
    stripe([
      [
        'POST',
        /^\/v1\/products$/,
        () => json({ error: { type: 'api_error', message: 'sk_test_adapter failed' } }, 500),
      ],
    ]);
    const failure = await provider()
      .ensureProductAndPrice(publication)
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ProviderUnavailableError);
    expect((failure as Error).message).not.toContain('sk_test_adapter');
  });

  it('follows the catalog on a product Pilo created, and only on such a product', async () => {
    const update = {
      externalProductId: 'pilo_prd_1',
      catalogProductId: 'prd_1',
      active: false,
      details: { name: 'Pro+', description: null, taxCode: null },
    };
    let fetch = stripe([
      ['GET', /^\/v1\/products\/pilo_prd_1$/, () => json(stripeProduct())],
      ['POST', /^\/v1\/products\/pilo_prd_1$/, () => json(stripeProduct())],
    ]);
    await provider().updateProduct(update);
    expect(requests(fetch)[1]).toMatchObject({
      method: 'POST',
      params: [
        ['active', 'false'],
        ['name', 'Pro+'],
        ['description', ''],
        ['tax_code', ''],
      ],
    });
    vi.restoreAllMocks();
    // A product the admin made, a deleted one and one that is gone are left alone.
    for (const answer of [
      () => json(stripeProduct({ metadata: { pilo_product: 'prd_other' } })),
      () => json({ id: 'pilo_prd_1', object: 'product', deleted: true }),
      () => json({ error: { type: 'invalid_request_error', message: 'No such product' } }, 404),
    ]) {
      fetch = stripe([['GET', /^\/v1\/products\/pilo_prd_1$/, answer]]);
      // oxlint-disable-next-line no-await-in-loop
      await provider().updateProduct(update);
      expect(requests(fetch)).toHaveLength(1);
      vi.restoreAllMocks();
    }
  });

  it('withdraws or offers a price Pilo created, never one linked by hand', async () => {
    let fetch = stripe([
      ['GET', /^\/v1\/prices\/price_1$/, () => json(stripePrice())],
      ['POST', /^\/v1\/prices\/price_1$/, () => json(stripePrice({ active: false }))],
    ]);
    const input = { externalPriceId: 'price_1', catalogPriceId: 'prc_1', active: false };
    await provider().setPriceActive(input);
    expect(requests(fetch)[1]).toMatchObject({ method: 'POST', params: [['active', 'false']] });
    vi.restoreAllMocks();
    for (const answer of [
      // Linked by hand: no metadata of Pilo's.
      () => json(stripePrice({ metadata: {} })),
      // Already as asked.
      () => json(stripePrice({ active: false })),
      () => json({ error: { type: 'invalid_request_error', message: 'No such price' } }, 404),
    ]) {
      fetch = stripe([['GET', /^\/v1\/prices\/price_1$/, answer]]);
      // oxlint-disable-next-line no-await-in-loop
      await provider().setPriceActive(input);
      expect(requests(fetch)).toHaveLength(1);
      vi.restoreAllMocks();
    }
  });

  it('reads what a price says about tax', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    for (const [stripeValue, read] of [
      ['exclusive', 'exclusive'],
      ['inclusive', 'inclusive'],
      ['unspecified', 'unspecified'],
      [null, 'unspecified'],
    ] as const) {
      fetch.mockResolvedValueOnce(json(stripePrice({ tax_behavior: stripeValue })));
      // oxlint-disable-next-line no-await-in-loop
      await expect(provider().retrievePrice('price_1')).resolves.toEqual({
        type: 'recurring',
        amount: 3900,
        currency: 'EUR',
        interval: 'month',
        intervalCount: 1,
        active: true,
        taxBehavior: read,
      });
    }
  });
});
