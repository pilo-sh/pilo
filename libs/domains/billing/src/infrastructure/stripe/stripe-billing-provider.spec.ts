import { Stripe } from 'stripe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ProviderCredentialsInsufficientError,
  ProviderCredentialsRejectedError,
  ProviderUnavailableError,
  WebhookSignatureError,
  WebhookUrlRejectedError,
} from '../../domain/errors.js';
import type { DiscountState } from '../../domain/billing.types.js';
import { StripeBillingProvider } from './stripe-billing-provider.js';
import { STRIPE_API_VERSION } from './stripe.constants.js';

const credentials = { apiSecret: 'sk_test_adapter', webhookSecret: 'whsec_adapter' };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => vi.restoreAllMocks());

const DISCOUNT: DiscountState = {
  id: 'dsc_1',
  name: 'A launch offer for the first partners, valid three months',
  percentOff: 20,
  amountOff: null,
  currency: null,
  duration: 'REPEATING',
  durationMonths: 3,
  productIds: [],
  maxRedemptions: null,
  expiresAt: null,
  archivedAt: null,
  createdAt: new Date('2026-12-01T10:00:00Z'),
  updatedAt: new Date('2026-12-01T10:00:00Z'),
};

// A Stripe subscription whose latest invoice is `invoice`.
const subscription = (invoice: unknown) => ({
  id: 'sub_1',
  object: 'subscription',
  status: 'active',
  cancel_at_period_end: false,
  start_date: 1_790_000_000,
  latest_invoice: invoice,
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
});
const read = () => new StripeBillingProvider(credentials).retrieveSubscription('sub_1');

// A Stripe account answering every read, but the paths `forbidden` names (a restricted key).
const account = (forbidden: string[] = []) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const path = new URL(String(input)).pathname;
    if (forbidden.some((prefix) => path.startsWith(prefix))) {
      return json({ error: { type: 'invalid_request_error', message: 'rk_test_ lacks' } }, 403);
    }
    if (path === '/v1/account') {
      return json({
        id: 'acct_1',
        object: 'account',
        settings: { dashboard: { display_name: 'Acme' } },
      });
    }
    return json({ object: 'list', data: [], has_more: false });
  });

describe('Stripe behind the BillingProvider port', () => {
  it('names the account behind a key, its mode, and refuses a key Stripe refuses', async () => {
    account();
    await expect(new StripeBillingProvider(credentials).verifyCredentials()).resolves.toEqual({
      externalAccountId: 'acct_1',
      accountName: 'Acme',
      livemode: false,
    });
    await expect(
      new StripeBillingProvider({ ...credentials, apiSecret: 'rk_live_x' }).verifyCredentials(),
    ).resolves.toMatchObject({ livemode: true });
    // Not a key Stripe issues: refused before any call.
    await expect(
      new StripeBillingProvider({ ...credentials, apiSecret: 'pk_test_x' }).verifyCredentials(),
    ).rejects.toThrow(ProviderCredentialsRejectedError);
    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json({ error: { type: 'invalid_request_error', message: 'Invalid API Key provided' } }, 401),
    );
    await expect(new StripeBillingProvider(credentials).verifyCredentials()).rejects.toThrow(
      ProviderCredentialsRejectedError,
    );
  });

  it('lists every permission a restricted key lacks, at once', async () => {
    account([
      '/v1/account',
      '/v1/subscription_schedules',
      '/v1/billing_portal',
      '/v1/coupons',
      '/v1/invoices',
    ]);
    const error = await new StripeBillingProvider(credentials)
      .verifyCredentials()
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ProviderCredentialsInsufficientError);
    expect((error as ProviderCredentialsInsufficientError).permissions).toEqual([
      'account',
      'subscription_schedules',
      'customer_portal',
      'coupons',
      // A subscription is read with its latest invoice (#466).
      'invoices',
    ]);
    expect((error as Error).message).not.toContain('rk_test_');
  });

  it("creates a discount's coupon once, finds it again, and never uses another's", async () => {
    const coupon = (metadata: Record<string, string>) =>
      json({ id: 'platform_dsc_1', object: 'coupon', metadata });
    const exists = () =>
      json(
        {
          error: {
            type: 'invalid_request_error',
            code: 'resource_already_exists',
            message: 'Coupon already exists.',
          },
        },
        400,
      );
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(coupon({}));
    const provider = new StripeBillingProvider(credentials);
    await expect(provider.ensureCoupon(DISCOUNT)).resolves.toEqual({
      externalCouponId: 'platform_dsc_1',
    });
    const body = new URLSearchParams(String(fetch.mock.calls[0]?.[1]?.body));
    expect(Object.fromEntries(body.entries())).toEqual({
      id: 'platform_dsc_1',
      // Stripe keeps 40 characters of a name.
      name: 'A launch offer for the first partners, v',
      percent_off: '20',
      duration: 'repeating',
      duration_in_months: '3',
      'metadata[platform_discount]': 'dsc_1',
    });
    // Already created (a retry): the coupon found under the same id, when it is this discount's.
    fetch
      .mockResolvedValueOnce(exists())
      .mockResolvedValueOnce(coupon({ platform_discount: 'dsc_1' }));
    await expect(provider.ensureCoupon(DISCOUNT)).resolves.toEqual({
      externalCouponId: 'platform_dsc_1',
    });
    fetch.mockResolvedValueOnce(exists()).mockResolvedValueOnce(coupon({}));
    await expect(provider.ensureCoupon(DISCOUNT)).rejects.toThrow(ProviderUnavailableError);
    fetch.mockResolvedValueOnce(
      json({ error: { type: 'invalid_request_error', message: 'forbidden' } }, 403),
    );
    const refused = await provider.ensureCoupon(DISCOUNT).catch((caught: unknown) => caught);
    expect((refused as ProviderCredentialsInsufficientError).permissions).toEqual(['coupons']);
  });

  it("opens a session with Pilo's coupon only", async () => {
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () =>
        json({ id: 'cs_1', object: 'checkout.session', url: 'https://pay.test/cs_1' }),
      );
    const session = {
      mode: 'payment' as const,
      externalCustomerId: 'cus_1',
      externalPriceId: 'price_1',
      quantity: 1,
      trialDays: null,
      tax: 'none' as const,
      invoice: null,
      reference: 'chk_1',
      successUrl: 'https://app.test/done',
      cancelUrl: 'https://app.test/cancel',
    };
    const provider = new StripeBillingProvider(credentials);
    await provider.createCheckout({ ...session, externalCouponId: 'platform_dsc_1' });
    await provider.createCheckout({ ...session, externalCouponId: null });
    const [discounted, plain] = fetch.mock.calls.map(
      (call) => new URLSearchParams(String(call[1]?.body)),
    );
    expect(discounted?.get('discounts[0][coupon]')).toBe('platform_dsc_1');
    expect(discounted?.has('allow_promotion_codes')).toBe(false);
    expect([...(plain?.keys() ?? [])].some((name) => name.startsWith('discounts'))).toBe(false);
  });

  it('starts a free trial with a card, and reads its end while it lasts (#240)', async () => {
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        json({ id: 'cs_1', object: 'checkout.session', url: 'https://pay.test/cs_1' }),
      )
      .mockResolvedValueOnce(
        json({ ...subscription(null), status: 'trialing', trial_end: 1_794_600_000 }),
      )
      .mockResolvedValueOnce(json({ ...subscription(null), trial_end: 1_794_600_000 }));
    await new StripeBillingProvider(credentials).createCheckout({
      mode: 'subscription',
      externalCustomerId: 'cus_1',
      externalPriceId: 'price_pro',
      externalCouponId: null,
      quantity: 1,
      trialDays: 14,
      tax: 'none',
      invoice: null,
      reference: 'chk_1',
      successUrl: 'https://app.test/done',
      cancelUrl: 'https://app.test/cancel',
    });
    const body = new URLSearchParams(String(fetch.mock.calls[0]?.[1]?.body));
    expect(body.get('subscription_data[trial_period_days]')).toBe('14');
    expect(body.get('payment_method_collection')).toBe('always');
    await expect(read()).resolves.toMatchObject({
      status: 'active',
      trialEndsAt: new Date(1_794_600_000 * 1000),
    });
    // Once the trial is over, Stripe keeps trial_end: only a trialing subscription is in one.
    await expect(read()).resolves.toMatchObject({ status: 'active', trialEndsAt: null });
  });

  it('creates its webhook endpoint for the events it translates, and keeps the secret', async () => {
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(json({ id: 'we_1', object: 'webhook_endpoint', secret: 'whsec_created' }));
    await expect(
      new StripeBillingProvider(credentials).createWebhookEndpoint(
        'https://api.acme.test/v1/billing/webhooks/stripe/stripe-a',
        'stripe-a',
      ),
    ).resolves.toEqual({ externalEndpointId: 'we_1', secret: 'whsec_created' });
    const body = new URLSearchParams(String(fetch.mock.calls[0]?.[1]?.body));
    expect(body.get('url')).toBe('https://api.acme.test/v1/billing/webhooks/stripe/stripe-a');
    expect([...body.entries()].filter(([name]) => name.startsWith('enabled_events'))).toHaveLength(
      8,
    );
    expect(body.get('api_version')).toBe(STRIPE_API_VERSION);
    expect(body.get('metadata[platform_configuration]')).toBe('stripe-a');
    fetch.mockResolvedValueOnce(
      json({ error: { type: 'invalid_request_error', param: 'url', message: 'Invalid URL' } }, 400),
    );
    await expect(
      new StripeBillingProvider(credentials).createWebhookEndpoint('http://localhost/x', 'k'),
    ).rejects.toThrow(WebhookUrlRejectedError);
    fetch.mockResolvedValueOnce(
      json({ error: { type: 'invalid_request_error', message: 'forbidden' } }, 403),
    );
    const refused = await new StripeBillingProvider(credentials)
      .createWebhookEndpoint('https://api.acme.test/x', 'k')
      .catch((caught: unknown) => caught);
    expect((refused as ProviderCredentialsInsufficientError).permissions).toEqual([
      'webhook_endpoints',
    ]);
  });

  it('deletes an endpoint, an endpoint already gone included', async () => {
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(json({ id: 'we_1', object: 'webhook_endpoint', deleted: true }));
    await new StripeBillingProvider(credentials).deleteWebhookEndpoint('we_1');
    expect(fetch.mock.calls[0]?.[1]?.method).toBe('DELETE');
    fetch.mockResolvedValueOnce(
      json({ error: { type: 'invalid_request_error', message: 'No such webhook endpoint' } }, 404),
    );
    await expect(
      new StripeBillingProvider(credentials).deleteWebhookEndpoint('we_gone'),
    ).resolves.toBeUndefined();
  });

  it('translates a Checkout Session into Pilo states', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json({
        id: 'cs_1',
        object: 'checkout.session',
        client_reference_id: 'chk_1',
        status: 'complete',
        payment_status: 'paid',
        payment_intent: 'pi_1',
        subscription: null,
        amount_total: 2000,
        currency: 'eur',
      }),
    );
    await expect(new StripeBillingProvider(credentials).retrieveCheckout('cs_1')).resolves.toEqual({
      externalSessionId: 'cs_1',
      reference: 'chk_1',
      status: 'COMPLETE',
      paymentStatus: 'PAID',
      externalPaymentId: 'pi_1',
      externalSubscriptionId: null,
      amountTotal: 2000,
      amountTax: 0,
      currency: 'eur',
    });
  });

  it('passes why a subscription is canceled to Stripe, and reads it back (#533)', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    fetch.mockResolvedValueOnce(
      json({
        ...subscription(null),
        cancel_at_period_end: true,
        cancellation_details: { feedback: 'too_expensive', comment: 'cheaper elsewhere' },
      }),
    );
    await expect(
      new StripeBillingProvider(credentials).cancelSubscription(
        'sub_1',
        { atPeriodEnd: true },
        { reason: 'TOO_EXPENSIVE', comment: 'cheaper elsewhere' },
      ),
    ).resolves.toMatchObject({
      cancelAtPeriodEnd: true,
      cancellation: { reason: 'TOO_EXPENSIVE', comment: 'cheaper elsewhere' },
    });
    const body = new URLSearchParams(String(fetch.mock.calls[0]?.[1]?.body));
    expect(body.get('cancellation_details[feedback]')).toBe('too_expensive');
    expect(body.get('cancellation_details[comment]')).toBe('cheaper elsewhere');
    // Nothing said in the portal: no cancellation.
    fetch.mockResolvedValueOnce(
      json({ ...subscription(null), cancellation_details: { feedback: null, comment: null } }),
    );
    await expect(read()).resolves.toMatchObject({ cancellation: null });
  });

  it('reports a period as paid only once its latest invoice is', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    fetch.mockResolvedValueOnce(
      json(subscription({ id: 'in_1', status: 'open', amount_due: 2900 })),
    );
    await expect(read()).resolves.toMatchObject({ status: 'active', currentPeriodPaid: false });
    expect(String(fetch.mock.calls[0]?.[0])).toContain('expand');
    fetch.mockResolvedValueOnce(
      json(
        subscription({
          id: 'in_1',
          status: 'paid',
          amount_due: 2900,
          amount_paid: 2900,
          currency: 'eur',
        }),
      ),
    );
    // What was collected, for the revenue journal.
    await expect(read()).resolves.toMatchObject({
      currentPeriodPaid: true,
      latestInvoice: { externalInvoiceId: 'in_1', paid: true, amountPaid: 2900, currency: 'EUR' },
    });
    fetch.mockResolvedValueOnce(json(subscription(null)));
    await expect(read()).resolves.toMatchObject({ latestInvoice: null });
  });

  it('keeps Stripe messages inside: only the error kind leaves', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(
        { error: { type: 'invalid_request_error', message: 'No such key sk_test_adapter' } },
        400,
      ),
    );
    const error = await new StripeBillingProvider(credentials)
      .retrieveCheckout('cs_x')
      .catch((caught: unknown) => caught);
    expect(error).toEqual(new ProviderUnavailableError('StripeInvalidRequestError'));
    expect((error as Error).message).not.toContain('sk_test');
    expect(JSON.stringify(error)).not.toContain('sk_test');
  });

  it('verifies webhook signatures with the configuration secret and names the subject', async () => {
    const provider = new StripeBillingProvider(credentials);
    const payload = JSON.stringify({
      id: 'evt_1',
      object: 'event',
      type: 'invoice.payment_failed',
      data: { object: { id: 'in_1', parent: { subscription_details: { subscription: 'sub_1' } } } },
    });
    const signed = (secret: string) => ({
      'stripe-signature': Stripe.webhooks.generateTestHeaderString({ payload, secret }),
    });
    const rawBody = Buffer.from(payload);
    await expect(provider.verifyWebhook(rawBody, signed('whsec_adapter'))).resolves.toEqual({
      id: 'evt_1',
      type: 'invoice.payment_failed',
      kind: 'SUBSCRIPTION_UPDATED',
      externalObjectId: 'sub_1',
    });
    await expect(provider.verifyWebhook(rawBody, signed('whsec_other'))).rejects.toThrow(
      WebhookSignatureError,
    );
    await expect(provider.verifyWebhook(rawBody, {})).rejects.toThrow(WebhookSignatureError);
  });
});
