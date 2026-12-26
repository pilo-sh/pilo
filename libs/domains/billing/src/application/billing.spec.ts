import { describe, expect, it } from 'vitest';
import {
  BillingInvalidError,
  BillingNotConfiguredError,
  CatalogPriceNotFoundError,
  ConfigurationKeyTakenError,
  ConfigurationNotFoundError,
  PriceMismatchError,
  ProviderCredentialsInsufficientError,
  ProviderCredentialsRejectedError,
  ProviderPriceNotFoundError,
  UnknownProviderError,
  WebhookEventNotFailedError,
  WebhookEventNotFoundError,
  WebhookSignatureError,
  WebhookUrlRejectedError,
} from '../domain/errors.js';
import type { WebhookEvent } from '../domain/webhook-event.js';
import { ConfigureBillingProvider } from './configure-billing-provider.js';
import { DeletePriceMapping } from './delete-price-mapping.js';
import { DisconnectBillingProvider } from './disconnect-billing-provider.js';
import { ListProviderConfigurations } from './list-provider-configurations.js';
import { RetireProviderConfiguration } from './retire-provider-configuration.js';
import { GetBillingProvider } from './get-billing-provider.js';
import { ListPriceMappings } from './list-price-mappings.js';
import {
  ConfigurationActiveError,
  ConfigurationInUseError,
  ProviderUnavailableError,
} from '../domain/errors.js';
import { ProcessWebhookEvent } from './process-webhook-event.js';
import { ProviderAccess } from './provider-access.js';
import { PutPriceMapping } from './put-price-mapping.js';
import { ReceiveWebhook } from './receive-webhook.js';
import { RetryWebhookEvent } from './retry-webhook-event.js';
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
    disconnect: new DisconnectBillingProvider(configurations, clock),
    listConfigurations: new ListProviderConfigurations(configurations),
    retire: new RetireProviderConfiguration(configurations, world, cipher, clock),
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

  it('connects with one key: Pilo creates the webhook endpoint and keeps its secret', async () => {
    const context = setup();
    const connected = await context.configure.execute({
      provider: 'stripe',
      apiSecret: 'sk_acme_a',
      publicBaseUrl: 'https://api.acme.test/',
    });
    expect(connected).toMatchObject({
      configured: true,
      externalAccountId: 'acct_A',
      accountName: 'Account acct_A',
      livemode: false,
      webhookSource: 'CREATED',
    });
    // A key Pilo chose, in the endpoint it registered under the instance's public address.
    expect(connected.key).toMatch(/^stripe-[0-9a-f]{8}$/);
    expect(context.world.webhookEndpoints).toEqual([
      {
        id: 'we_1',
        url: `https://api.acme.test/v1/billing/webhooks/stripe/${connected.key}`,
        key: connected.key,
        deleted: false,
      },
    ]);
    expect(context.configurations.rows[0]).toMatchObject({
      webhookSecret: 'enc(whsec_we_1)',
      webhookEndpointId: 'we_1',
    });
    // The address it registered is kept and returned whole, beside its path (#459).
    expect(connected).toMatchObject({
      webhookPath: `/v1/billing/webhooks/stripe/${connected.key}`,
      webhookUrl: `https://api.acme.test/v1/billing/webhooks/stripe/${connected.key}`,
    });
    expect(context.configurations.rows[0]?.webhookUrl).toBe(connected.webhookUrl);
    // A secret given by hand: no endpoint is created.
    const manual = await context.configure.execute({
      key: 'stripe-local',
      provider: 'stripe',
      apiSecret: 'sk_acme_b',
      webhookSecret: 'whsec_local',
    });
    expect(manual).toMatchObject({
      webhookSource: 'MANUAL',
      key: 'stripe-local',
      webhookPath: '/v1/billing/webhooks/stripe/stripe-local',
      // Registered by hand: Pilo does not know the address.
      webhookUrl: null,
    });
    expect(context.configurations.rows[1]).toMatchObject({ key: 'stripe-local', webhookUrl: null });
    expect(context.world.webhookEndpoints).toHaveLength(1);
  });

  it('names the permissions a key lacks, and creates nothing for a refused one', async () => {
    const context = setup();
    context.world.accounts.set('rk_narrow', 'acct_N');
    context.world.missingPermissions.set('rk_narrow', ['subscriptions', 'customer_portal']);
    const refused = await context.configure
      .execute({
        provider: 'stripe',
        apiSecret: 'rk_narrow',
        publicBaseUrl: 'https://api.acme.test',
      })
      .catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(ProviderCredentialsInsufficientError);
    expect((refused as ProviderCredentialsInsufficientError).permissions).toEqual([
      'subscriptions',
      'customer_portal',
    ]);
    await expect(
      context.configure.execute({
        provider: 'stripe',
        apiSecret: 'sk_wrong',
        publicBaseUrl: 'https://api.acme.test',
      }),
    ).rejects.toThrow(ProviderCredentialsRejectedError);
    context.world.rejectedWebhookUrls.push('http://localhost');
    await expect(
      context.configure.execute({
        provider: 'stripe',
        apiSecret: 'sk_acme_a',
        publicBaseUrl: 'http://localhost:3000',
      }),
    ).rejects.toThrow(WebhookUrlRejectedError);
    expect(context.world.webhookEndpoints).toEqual([]);
    expect(context.configurations.rows).toEqual([]);
  });

  it('needs exactly one way to receive webhooks, at an absolute address', async () => {
    const context = setup();
    for (const input of [
      { provider: 'stripe', apiSecret: 'sk_acme_a' },
      {
        provider: 'stripe',
        apiSecret: 'sk_acme_a',
        webhookSecret: 'whsec_a',
        publicBaseUrl: 'https://api.acme.test',
      },
      { provider: 'stripe', apiSecret: 'sk_acme_a', publicBaseUrl: '/relative' },
      { provider: 'stripe', apiSecret: 'sk_acme_a', publicBaseUrl: 'ftp://api.acme.test' },
      { provider: 'stripe', apiSecret: 'sk_acme_a', publicBaseUrl: 'https://api.acme.test/?a=1' },
    ]) {
      await expect(context.configure.execute(input)).rejects.toThrow(BillingInvalidError);
    }
    expect(context.world.webhookEndpoints).toEqual([]);
  });

  it('refuses a taken key before creating anything at the provider', async () => {
    const context = setup();
    await context.configure.execute({
      key: 'stripe-a',
      provider: 'stripe',
      apiSecret: 'sk_acme_a',
      webhookSecret: 'whsec_a',
    });
    await expect(
      context.configure.execute({
        key: 'stripe-a',
        provider: 'stripe',
        apiSecret: 'sk_acme_b',
        publicBaseUrl: 'https://api.acme.test',
      }),
    ).rejects.toThrow(ConfigurationKeyTakenError);
    expect(context.world.webhookEndpoints).toEqual([]);
  });

  it('removes the endpoint it created when the configuration is not saved', async () => {
    const context = setup();
    const activate = context.configurations.activate.bind(context.configurations);
    context.configurations.activate = async () => 'key_taken' as const;
    await expect(
      context.configure.execute({
        provider: 'stripe',
        apiSecret: 'sk_acme_a',
        publicBaseUrl: 'https://api.acme.test',
      }),
    ).rejects.toThrow(ConfigurationKeyTakenError);
    expect(context.world.webhookEndpoints).toMatchObject([{ id: 'we_1', deleted: true }]);
    context.configurations.activate = activate;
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

  it('turns invoices of one-time purchases on only with the seller, trimmed (#509)', async () => {
    const context = setup();
    expect((await context.settings.execute({})).toState()).toMatchObject({
      oneTimePurchaseInvoices: false,
      invoiceIssuer: null,
    });
    await expect(context.settings.execute({ oneTimePurchaseInvoices: true })).rejects.toThrow(
      'oneTimePurchaseInvoices needs invoiceIssuer',
    );
    const on = await context.settings.execute({
      oneTimePurchaseInvoices: true,
      invoiceIssuer: {
        legalName: ' Example SAS ',
        address: '1 rue de la Paix\n75002 Paris ',
        taxId: '  ',
        legalNotice: 'RCS Paris 123 456 789',
      },
    });
    expect(on.toState().invoiceIssuer).toEqual({
      legalName: 'Example SAS',
      address: '1 rue de la Paix\n75002 Paris',
      taxId: null,
      legalNotice: 'RCS Paris 123 456 789',
    });
    // The seller stays while invoices are on.
    await expect(context.settings.execute({ invoiceIssuer: null })).rejects.toThrow(
      BillingInvalidError,
    );
    for (const invoiceIssuer of [
      { legalName: '', address: 'Paris', taxId: null, legalNotice: null },
      { legalName: 'Example SAS', address: ' ', taxId: null, legalNotice: null },
      { legalName: 'Example SAS', address: 'Paris', taxId: 'x'.repeat(51), legalNotice: null },
    ]) {
      await expect(context.settings.execute({ invoiceIssuer })).rejects.toThrow(
        BillingInvalidError,
      );
    }
    await context.settings.execute({ oneTimePurchaseInvoices: false, invoiceIssuer: null });
  });
});

async function connectOneKey(context: ReturnType<typeof setup>) {
  return context.configure.execute({
    key: 'stripe-a',
    provider: 'stripe',
    apiSecret: 'sk_acme_a',
    publicBaseUrl: 'https://api.acme.test',
  });
}

describe('disconnecting and retiring a configuration', () => {
  it('stops new payments only: the configuration keeps its key, endpoint and events', async () => {
    const context = setup();
    const configuration = await connectOneKey(context);
    await context.disconnect.execute();
    await expect(context.provider.execute()).resolves.toMatchObject({ configured: false });
    const access = new ProviderAccess(context.configurations, context.world, new FakeCipher());
    await expect(access.active()).rejects.toThrow(BillingNotConfiguredError);
    expect(context.configurations.rows[0]).toMatchObject({
      active: false,
      deactivatedAt: now,
      apiSecret: 'enc(sk_acme_a)',
      retiredAt: null,
    });
    expect(context.world.webhookEndpoints[0]?.deleted).toBe(false);
    await expect(
      context.receive.execute(webhook('evt_1', undefined, 'whsec_we_1')),
    ).resolves.toEqual({ duplicate: false });
    // Nothing to disconnect is not an error.
    await expect(context.disconnect.execute()).resolves.toBeUndefined();
    await expect(context.listConfigurations.execute()).resolves.toEqual([
      expect.objectContaining({
        id: configuration.id,
        status: 'DISCONNECTED',
        webhookUrl: 'https://api.acme.test/v1/billing/webhooks/stripe/stripe-a',
        usage: { subscriptions: 0, checkouts: 0 },
        deactivatedAt: now,
      }),
    ]);
  });

  it('retires only a disconnected configuration no relation uses', async () => {
    const context = setup();
    const configuration = await connectOneKey(context);
    const id = configuration.id ?? '';
    await expect(context.retire.execute(id)).rejects.toThrow(ConfigurationActiveError);
    await expect(context.retire.execute('bpc_unknown')).rejects.toThrow(ConfigurationNotFoundError);
    await context.disconnect.execute();
    context.configurations.usages.set(id, { subscriptions: 2, checkouts: 1 });
    await expect(context.retire.execute(id)).rejects.toMatchObject(
      new ConfigurationInUseError(2, 1),
    );
    expect(context.world.webhookEndpoints[0]?.deleted).toBe(false);
    context.configurations.usages.delete(id);
    await expect(context.retire.execute(id)).resolves.toMatchObject({
      status: 'RETIRED',
      retiredAt: now,
      webhookEndpointLeft: false,
    });
    // The secrets are erased, and the endpoint Pilo created is deleted.
    expect(context.configurations.rows[0]).toMatchObject({
      apiSecret: null,
      webhookSecret: null,
      retiredAt: now,
    });
    expect(context.world.webhookEndpoints[0]?.deleted).toBe(true);
    // Its address answers like an unknown one.
    await expect(
      context.receive.execute(webhook('evt_1', undefined, 'whsec_we_1')),
    ).rejects.toThrow(ConfigurationNotFoundError);
    // Retiring again changes nothing.
    await expect(context.retire.execute(id)).resolves.toMatchObject({ status: 'RETIRED' });
  });

  it('retires a configuration whose key was revoked, leaving its endpoint to the admin', async () => {
    const context = setup();
    const configuration = await connectOneKey(context);
    await context.disconnect.execute();
    context.world.accounts.delete('sk_acme_a');
    await expect(context.retire.execute(configuration.id ?? '')).resolves.toMatchObject({
      status: 'RETIRED',
      webhookEndpointLeft: true,
    });
    expect(context.world.webhookEndpoints[0]?.deleted).toBe(false);
  });

  it('never deletes an endpoint it did not create', async () => {
    const context = setup();
    const manual = await context.configure.execute({
      key: 'stripe-local',
      provider: 'stripe',
      apiSecret: 'sk_acme_b',
      webhookSecret: 'whsec_local',
    });
    await connectOneKey(context);
    await expect(context.retire.execute(manual.id ?? '')).resolves.toMatchObject({
      status: 'RETIRED',
      webhookSource: 'MANUAL',
      webhookEndpointLeft: false,
    });
    expect(context.world.webhookEndpoints.every((endpoint) => !endpoint.deleted)).toBe(true);
    // The active one is untouched.
    await expect(context.provider.execute()).resolves.toMatchObject({ key: 'stripe-a' });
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
    ).rejects.toThrow(PriceMismatchError);
    await expect(
      context.putMapping.execute({ catalogPriceId: 'prc_pro', externalPriceId: 'price_wrong' }),
    ).rejects.toMatchObject(
      expect.objectContaining({
        fields: ['currency', 'amount', 'interval'],
        // The provider's own values beside the catalog's (#219).
        differences: [
          { field: 'currency', catalog: 'EUR', provider: 'USD' },
          { field: 'amount', catalog: PRO_MONTHLY.amount, provider: 3900 },
          { field: 'interval', catalog: 'month', provider: 'year' },
        ],
      }),
    );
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

  it('queues a resent event again only while its processing failed (#469)', async () => {
    const context = setup();
    await context.configure.execute({
      key: 'stripe-a',
      provider: 'stripe',
      apiSecret: 'sk_acme_a',
      webhookSecret: 'whsec_a',
    });
    await context.receive.execute(webhook('evt_1'));
    const [stored] = context.events.rows;
    if (!stored) throw new Error('stored');
    const job = { name: 'billing.process-webhook-event', data: { webhookEventId: stored.id } };
    // Still queued: the resend changes nothing.
    await expect(context.receive.execute(webhook('evt_1'))).resolves.toEqual({ duplicate: true });
    expect(context.queue.jobs).toEqual([job]);
    // Failed (a permission was missing), then resent from the provider once it is fixed.
    context.events.rows[0] = { ...stored, status: 'FAILED', attempts: 8, lastError: 'denied' };
    await expect(context.receive.execute(webhook('evt_1'))).resolves.toEqual({ duplicate: true });
    expect(context.queue.jobs).toEqual([job, job]);
    expect(context.events.rows).toHaveLength(1);
    // Processed: nothing left to do.
    context.events.rows[0] = { ...stored, status: 'PROCESSED' };
    await context.receive.execute(webhook('evt_1'));
    expect(context.queue.jobs).toEqual([job, job]);
  });

  it('lets the admin queue a failed event again, and only a failed one (#469)', async () => {
    const context = setup();
    await context.configure.execute({
      key: 'stripe-a',
      provider: 'stripe',
      apiSecret: 'sk_acme_a',
      webhookSecret: 'whsec_a',
    });
    await context.receive.execute(webhook('evt_1'));
    const [stored] = context.events.rows;
    if (!stored) throw new Error('stored');
    const retry = new RetryWebhookEvent({ events: context.events, queue: context.queue });
    await expect(retry.execute({ webhookEventId: 'bwe_unknown' })).rejects.toThrow(
      WebhookEventNotFoundError,
    );
    await expect(retry.execute({ webhookEventId: stored.id })).rejects.toThrow(
      WebhookEventNotFailedError,
    );
    context.events.rows[0] = { ...stored, status: 'FAILED', attempts: 8, lastError: 'denied' };
    const event = await retry.execute({ webhookEventId: stored.id });
    expect(event.id).toBe(stored.id);
    expect(context.queue.jobs.at(-1)).toEqual({
      name: 'billing.process-webhook-event',
      data: { webhookEventId: stored.id },
    });
    expect(context.queue.jobs).toHaveLength(2);
  });

  it("stores the event for the application whose configuration's secret verifies it", async () => {
    const context = setup();
    await context.configure.execute({
      key: 'stripe-a',
      provider: 'stripe',
      apiSecret: 'sk_acme_a',
      webhookSecret: 'whsec_a',
    });
    // Another application chose the same key: keys are unique within an application only.
    const [mine] = context.configurations.rows;
    if (!mine) throw new Error('configured');
    context.configurations.rows.unshift({
      ...mine,
      id: 'bpc_other',
      webhookSecret: 'enc(whsec_z)',
    });
    context.configurations.applications.set('bpc_other', 'app_other').set(mine.id, 'app_mine');
    const scopes: string[] = [];
    const receive = new ReceiveWebhook({
      configurations: context.configurations,
      registry: context.world,
      cipher: new FakeCipher(),
      events: context.events,
      queue: context.queue,
      clock,
      inApplication: async (applicationId, work) => {
        scopes.push(applicationId);
        return work();
      },
    });
    await expect(receive.execute(webhook('evt_1'))).resolves.toEqual({ duplicate: false });
    expect(scopes).toEqual(['app_mine']);
    expect(context.events.rows.map((row) => row.providerConfigurationId)).toEqual([mine.id]);
    // Signed by neither: refused, stored nowhere.
    await expect(receive.execute(webhook('evt_2', 'x', 'whsec_other'))).rejects.toThrow(
      WebhookSignatureError,
    );
    expect(scopes).toEqual(['app_mine']);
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
