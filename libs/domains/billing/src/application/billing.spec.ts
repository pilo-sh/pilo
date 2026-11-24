import { describe, expect, it } from 'vitest';
import {
  BillingAdapterUnavailableError,
  BillingInvalidError,
  BillingNotConfiguredError,
  CatalogPriceNotFoundError,
  ConfigurationKeyTakenError,
  ConfigurationNotFoundError,
  PriceMismatchError,
  ProviderCredentialsRejectedError,
  ProviderPriceNotFoundError,
  UnknownProviderError,
  WebhookSignatureError,
} from '../domain/errors.js';
import type { WebhookEvent } from '../domain/webhook-event.js';
import { ConfigureBillingProvider } from './configure-billing-provider.js';
import { DeletePriceMapping } from './delete-price-mapping.js';
import { GetBillingProvider } from './get-billing-provider.js';
import { ListPriceMappings } from './list-price-mappings.js';
import { ProviderUnavailableError } from '../domain/errors.js';
import { ProcessWebhookEvent } from './process-webhook-event.js';
import { ProviderAccess } from './provider-access.js';
import { PutPriceMapping } from './put-price-mapping.js';
import { ReceiveWebhook } from './receive-webhook.js';
import {
  FakeCipher,
  FakeProviderWorld,
  InMemoryBillingSettings,
  InMemoryCatalogPrices,
  InMemoryPriceMappings,
  InMemoryProviderConfigurations,
  InMemoryWebhookEvents,
  RecordingQueue,
} from './testing.js';
import { UpdateBillingSettings } from './update-billing-settings.js';

const now = new Date('2026-10-05T10:00:00Z');
const clock = () => now;
const PRO_MONTHLY = {
  type: 'recurring' as const,
  amount: 2900,
  currency: 'EUR',
  interval: 'month' as const,
  intervalCount: 1,
  active: true,
};

function setup() {
  const configurations = new InMemoryProviderConfigurations();
  const world = new FakeProviderWorld();
  world.accounts.set('sk_acme_a', 'acct_A').set('sk_acme_b', 'acct_B');
  const cipher = new FakeCipher();
  const access = new ProviderAccess(configurations, world, cipher);
  const mappings = new InMemoryPriceMappings();
  const catalog = new InMemoryCatalogPrices();
  const events = new InMemoryWebhookEvents();
  const queue = new RecordingQueue();
  return {
    configurations,
    world,
    mappings,
    catalog,
    events,
    queue,
    configure: new ConfigureBillingProvider(configurations, world, cipher, clock),
    provider: new GetBillingProvider(configurations),
    putMapping: new PutPriceMapping(access, mappings, catalog, clock),
    deleteMapping: new DeletePriceMapping(configurations, mappings),
    listMappings: new ListPriceMappings(configurations, mappings),
    receive: new ReceiveWebhook({ configurations, registry: world, cipher, events, queue, clock }),
    settings: new UpdateBillingSettings(new InMemoryBillingSettings(), clock),
  };
}

const webhook = (
  id: string,
  type = 'checkout.session.completed',
  secret = 'whsec_a',
  configurationKey = 'stripe-a',
) => ({
  provider: 'stripe',
  configurationKey,
  rawBody: Buffer.from(JSON.stringify({ id, type, objectId: 'cs_1' })),
  headers: { 'x-fake-signature': `signed:${secret}` },
});

describe('billing configuration', () => {
  it("plugs the SaaS's own account in, encrypted, keeping the previous one", async () => {
    const context = setup();
    await expect(context.provider.execute()).resolves.toMatchObject({ configured: false });
    const first = await context.configure.execute({
      key: 'stripe-a',
      provider: 'stripe',
      apiSecret: 'sk_acme_a',
      webhookSecret: 'whsec_a',
    });
    expect(first).toMatchObject({
      configured: true,
      provider: 'stripe',
      mode: 'PAYMENT_PROCESSOR',
      externalAccountId: 'acct_A',
    });
    expect(JSON.stringify(first)).not.toContain('sk_acme_a');
    expect(context.configurations.rows[0]?.apiSecret).toBe('enc(sk_acme_a)');
    // Moving to another account keeps the history.
    await context.configure.execute({
      key: 'stripe-b',
      provider: 'stripe',
      apiSecret: 'sk_acme_b',
      webhookSecret: 'whsec_b',
    });
    expect(context.configurations.rows.map((row) => [row.externalAccountId, row.active])).toEqual([
      ['acct_A', false],
      ['acct_B', true],
    ]);
  });

  it('refuses a provider whose adapter component is not available', async () => {
    const context = setup();
    context.world.adapterAvailable = false;
    await expect(
      context.configure.execute({
        key: 'stripe-a',
        provider: 'stripe',
        apiSecret: 'sk_acme_a',
        webhookSecret: 'whsec_a',
      }),
    ).rejects.toThrow(new BillingAdapterUnavailableError('stripe'));
    expect(context.configurations.rows).toEqual([]);
  });

  it('refuses unknown providers and secrets the provider rejects', async () => {
    const context = setup();
    await expect(
      context.configure.execute({
        key: 'pp',
        provider: 'paypal',
        apiSecret: 'x',
        webhookSecret: 'y',
      }),
    ).rejects.toThrow(UnknownProviderError);
    await expect(
      context.configure.execute({
        key: 'stripe-x',
        provider: 'stripe',
        apiSecret: 'sk_wrong',
        webhookSecret: 'y',
      }),
    ).rejects.toThrow(ProviderCredentialsRejectedError);
    await expect(
      context.configure.execute({
        key: 'stripe-a',
        provider: 'stripe',
        apiSecret: 'sk_acme_a',
        webhookSecret: ' ',
      }),
    ).rejects.toThrow(BillingInvalidError);
    expect(context.configurations.rows).toEqual([]);
  });

  it('validates the instance policies; return URLs are absolute', async () => {
    const context = setup();
    const settings = await context.settings.execute({
      successUrlTemplate: 'https://app.example.com/billing/done?checkout={checkoutId}',
      gracePeriodDays: 3,
    });
    expect(settings.toState()).toMatchObject({
      refundPolicy: 'FULL_REFUND_REFUNDS_PURCHASE',
      cancellationTiming: 'END_OF_PERIOD',
    });
    await expect(context.settings.execute({ successUrlTemplate: '/relative' })).rejects.toThrow(
      BillingInvalidError,
    );
    await expect(context.settings.execute({ gracePeriodDays: 90 })).rejects.toThrow(
      BillingInvalidError,
    );
  });
});

describe('price mappings', () => {
  it('maps a catalog price only to an identical provider price', async () => {
    const context = setup();
    context.catalog.prices.set('prc_pro', PRO_MONTHLY);
    context.world.prices
      .set('price_pro', PRO_MONTHLY)
      .set('price_wrong', { ...PRO_MONTHLY, amount: 3900, currency: 'USD', interval: 'year' });
    await expect(
      context.putMapping.execute({ catalogPriceId: 'prc_pro', externalPriceId: 'price_pro' }),
    ).rejects.toThrow(BillingNotConfiguredError);
    await context.configure.execute({
      key: 'stripe-a',
      provider: 'stripe',
      apiSecret: 'sk_acme_a',
      webhookSecret: 'whsec_a',
    });
    await expect(
      context.putMapping.execute({ catalogPriceId: 'prc_pro', externalPriceId: 'price_wrong' }),
    ).rejects.toThrow(new PriceMismatchError(['currency', 'amount', 'interval']));
    await expect(
      context.putMapping.execute({ catalogPriceId: 'prc_pro', externalPriceId: 'price_none' }),
    ).rejects.toThrow(ProviderPriceNotFoundError);
    await expect(
      context.putMapping.execute({ catalogPriceId: 'prc_none', externalPriceId: 'price_pro' }),
    ).rejects.toThrow(CatalogPriceNotFoundError);
    const mapping = await context.putMapping.execute({
      catalogPriceId: 'prc_pro',
      externalPriceId: 'price_pro',
    });
    expect(mapping.toState()).toMatchObject({
      providerConfigurationId: context.configurations.rows[0]?.id,
    });
    expect(await context.listMappings.execute()).toHaveLength(1);
    // Another account starts without mappings; the previous ones are kept.
    await context.configure.execute({
      key: 'stripe-b',
      provider: 'stripe',
      apiSecret: 'sk_acme_b',
      webhookSecret: 'whsec_b',
    });
    expect(await context.listMappings.execute()).toEqual([]);
    expect(context.mappings.rows).toHaveLength(1);
    await expect(context.deleteMapping.execute({ catalogPriceId: 'prc_pro' })).rejects.toThrow(
      'Price mapping not found',
    );
  });
});

describe('webhook inbox', () => {
  it('stores each signed event once and enqueues its processing', async () => {
    const context = setup();
    await expect(context.receive.execute(webhook('evt_1'))).rejects.toThrow(
      ConfigurationNotFoundError,
    );
    await context.configure.execute({
      key: 'stripe-a',
      provider: 'stripe',
      apiSecret: 'sk_acme_a',
      webhookSecret: 'whsec_a',
    });
    await expect(context.receive.execute(webhook('evt_1'))).resolves.toEqual({ duplicate: false });
    await expect(context.receive.execute(webhook('evt_1'))).resolves.toEqual({ duplicate: true });
    await expect(context.receive.execute(webhook('evt_2', 'x', 'whsec_other'))).rejects.toThrow(
      WebhookSignatureError,
    );
    await expect(
      context.receive.execute({ ...webhook('evt_3'), provider: 'paddle' }),
    ).rejects.toThrow(UnknownProviderError);
    expect(context.events.rows.map((row) => [row.externalEventId, row.externalObjectId])).toEqual([
      ['evt_1', 'cs_1'],
    ]);
    expect(context.queue.jobs).toEqual([
      {
        name: 'billing.process-webhook-event',
        data: { webhookEventId: context.events.rows[0]?.id },
      },
    ]);
  });

  it('keeps receiving the events of a configuration the SaaS moved away from', async () => {
    const context = setup();
    await context.configure.execute({
      key: 'stripe-a',
      provider: 'stripe',
      apiSecret: 'sk_acme_a',
      webhookSecret: 'whsec_a',
    });
    await context.configure.execute({
      key: 'stripe-b',
      provider: 'stripe',
      apiSecret: 'sk_acme_b',
      webhookSecret: 'whsec_b',
    });
    // Account A still renews, fails, refunds and retries for its customers.
    await expect(context.receive.execute(webhook('evt_1'))).resolves.toEqual({ duplicate: false });
    // The same provider event id under another configuration is another event.
    await expect(
      context.receive.execute(webhook('evt_1', undefined, 'whsec_b', 'stripe-b')),
    ).resolves.toEqual({ duplicate: false });
    // Each configuration verifies with its own secret only.
    await expect(
      context.receive.execute(webhook('evt_2', undefined, 'whsec_b', 'stripe-a')),
    ).rejects.toThrow(WebhookSignatureError);
    expect(
      context.events.rows.map((row) => [row.providerConfigurationId, row.externalEventId]),
    ).toEqual([
      [context.configurations.rows[0]?.id, 'evt_1'],
      [context.configurations.rows[1]?.id, 'evt_1'],
    ]);
    await expect(
      context.configure.execute({
        key: 'stripe-a',
        provider: 'stripe',
        apiSecret: 'sk_acme_a',
        webhookSecret: 'whsec_a',
      }),
    ).rejects.toThrow(ConfigurationKeyTakenError);
  });

  it('ignores events without handler, and records failures for the retry', async () => {
    const context = setup();
    await context.configure.execute({
      key: 'stripe-a',
      provider: 'stripe',
      apiSecret: 'sk_acme_a',
      webhookSecret: 'whsec_a',
    });
    await context.receive.execute(webhook('evt_1', 'customer.created'));
    await context.receive.execute({
      ...webhook('evt_2'),
      rawBody: Buffer.from(JSON.stringify({ id: 'evt_2', type: 'x', kind: 'CHECKOUT_UPDATED' })),
    });
    const [ignored, failing] = context.events.rows.map((row) => row.id);
    const handled: WebhookEvent[] = [];
    const process = new ProcessWebhookEvent(context.events, {
      CHECKOUT_UPDATED: async (event) => {
        handled.push(event);
        throw new Error('provider unreachable');
      },
    });
    await process.execute({ webhookEventId: ignored! });
    await expect(process.execute({ webhookEventId: failing! })).rejects.toThrow(
      'provider unreachable',
    );
    expect(context.events.rows.map((row) => [row.status, row.attempts, row.lastError])).toEqual([
      ['IGNORED', 1, null],
      // An arbitrary error's message is not kept: it may carry a value (#70).
      ['FAILED', 1, 'Error: details withheld'],
    ]);
    // Done events are never processed again.
    await process.execute({ webhookEventId: ignored! });
    expect(context.events.rows[0]?.attempts).toBe(1);
    expect(handled).toHaveLength(1);
  });
  it('stores a safe diagnostic only, before the event is saved (#70)', async () => {
    const context = setup();
    await context.configure.execute({
      key: 'stripe-a',
      provider: 'stripe',
      apiSecret: 'sk_acme_a',
      webhookSecret: 'whsec_a',
    });
    await context.receive.execute({
      ...webhook('evt_9'),
      rawBody: Buffer.from(JSON.stringify({ id: 'evt_9', type: 'x', kind: 'CHECKOUT_UPDATED' })),
    });
    const [id] = context.events.rows.map((row) => row.id);
    const SENTINEL = 'sentinel-secret-7f3a';
    // What a database driver throws: the query and its parameters in the message and properties.
    const queryError = Object.assign(
      new Error(
        `Failed query: update checkouts set url = $1\nparams: https://pay.example/${SENTINEL}`,
      ),
      {
        name: 'DrizzleQueryError',
        params: [SENTINEL],
        cause: Object.assign(new Error(`duplicate key ${SENTINEL}`), {
          code: '23505',
          constraint: 'checkouts_pkey',
          detail: `Key (url)=(${SENTINEL}) already exists.`,
        }),
      },
    );
    const failing = (error: Error) =>
      new ProcessWebhookEvent(context.events, {
        CHECKOUT_UPDATED: async () => {
          throw error;
        },
      });
    await expect(failing(queryError).execute({ webhookEventId: id! })).rejects.toBe(queryError);
    const stored = context.events.rows[0]?.lastError ?? '';
    expect(stored).not.toContain(SENTINEL);
    expect(stored).toBe(
      'DrizzleQueryError: details withheld ← Error: details withheld (23505, checkouts_pkey)',
    );
    // A billing error with a message fixed by the code stays readable.
    await expect(
      failing(new ProviderUnavailableError('rate_limit')).execute({ webhookEventId: id! }),
    ).rejects.toThrow();
    expect(context.events.rows[0]?.lastError).toBe(
      'Error: The payment provider failed (rate_limit) (rate_limit)',
    );
  });
});
