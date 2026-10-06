import { Stripe } from 'stripe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdapterError } from '../adapter-error.js';
import { StripeAdapter } from './stripe-adapter.js';

const credentials = { apiSecret: 'sk_test_adapter', webhookSecret: 'whsec_adapter' };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => vi.restoreAllMocks());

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
const read = () =>
  new StripeAdapter(credentials).retrieveSubscription({
    credentials,
    externalSubscriptionId: 'sub_1',
  });

describe('Stripe behind the protocol', () => {
  it('translates a Checkout Session into Platform states', async () => {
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
    await expect(
      new StripeAdapter(credentials).retrieveCheckout({ credentials, externalCheckoutId: 'cs_1' }),
    ).resolves.toEqual({
      externalCheckoutId: 'cs_1',
      reference: 'chk_1',
      status: 'COMPLETE',
      paymentStatus: 'PAID',
      externalPaymentId: 'pi_1',
      externalSubscriptionId: null,
      amountTotal: 2000,
      currency: 'eur',
    });
  });

  it('reports a period as paid only once its latest invoice is', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    fetch.mockResolvedValueOnce(
      json(subscription({ id: 'in_1', status: 'open', amount_due: 2900 })),
    );
    await expect(read()).resolves.toMatchObject({ status: 'active', currentPeriodPaid: false });
    expect(String(fetch.mock.calls[0]?.[0])).toContain('expand');
    fetch.mockResolvedValueOnce(
      json(subscription({ id: 'in_1', status: 'paid', amount_due: 2900 })),
    );
    await expect(read()).resolves.toMatchObject({ currentPeriodPaid: true });
  });

  it('keeps Stripe messages inside: only the error kind leaves', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(
        { error: { type: 'invalid_request_error', message: 'No such key sk_test_adapter' } },
        400,
      ),
    );
    const error = await new StripeAdapter(credentials)
      .retrieveCheckout({ credentials, externalCheckoutId: 'cs_x' })
      .catch((caught: unknown) => caught);
    expect(error).toEqual(new AdapterError('PROVIDER_UNAVAILABLE', 'StripeInvalidRequestError'));
    expect(JSON.stringify(error)).not.toContain('sk_test');
  });

  it('verifies webhook signatures with the configuration secret and names the subject', () => {
    const adapter = new StripeAdapter(credentials);
    const payload = JSON.stringify({
      id: 'evt_1',
      object: 'event',
      type: 'invoice.payment_failed',
      data: { object: { id: 'in_1', parent: { subscription_details: { subscription: 'sub_1' } } } },
    });
    const signed = (secret: string) => ({
      'stripe-signature': Stripe.webhooks.generateTestHeaderString({ payload, secret }),
    });
    const rawBody = Buffer.from(payload).toString('base64');
    expect(
      adapter.verifyWebhook({ credentials, rawBody, headers: signed('whsec_adapter') }),
    ).toEqual({
      id: 'evt_1',
      type: 'invoice.payment_failed',
      kind: 'SUBSCRIPTION_UPDATED',
      externalObjectId: 'sub_1',
    });
    expect(() =>
      adapter.verifyWebhook({ credentials, rawBody, headers: signed('whsec_other') }),
    ).toThrow(new AdapterError('WEBHOOK_SIGNATURE_INVALID'));
    expect(() => adapter.verifyWebhook({ credentials, rawBody, headers: {} })).toThrow(
      new AdapterError('WEBHOOK_SIGNATURE_INVALID'),
    );
  });
});
