import { describe, expect, it } from 'vitest';
import { toProviderConfigurationView, toProviderView } from '../../application/provider-view.js';
import { ProviderConfiguration } from '../../domain/provider-configuration.js';
import { toProviderConfigurationResponse, toProviderResponse } from './billing.mapper.js';
import { providerConfigurationResponseSchema, providerResponseSchema } from './billing.schemas.js';

const now = new Date('2026-12-16T10:00:00.000Z');
const REGISTERED_URL = 'https://api.acme.test/v1/billing/webhooks/stripe/stripe-main';

const configuration = (webhookUrl: string | null) =>
  ProviderConfiguration.create({
    id: 'bpc_01jbz3k6w0q8m2v4t6y8a0c2e4',
    key: 'stripe-main',
    provider: 'stripe',
    externalAccountId: 'acct_acme',
    accountName: 'Acme',
    livemode: false,
    apiSecret: 'ciphertext',
    webhookSecret: 'ciphertext',
    webhookEndpointId: webhookUrl === null ? null : 'we_1',
    webhookUrl,
    now,
  });

const usage = { subscriptions: 0, checkouts: 0 };

describe('the provider configuration responses (#459)', () => {
  it('return the address registered at the provider beside its path', () => {
    const provider = toProviderResponse(toProviderView(configuration(REGISTERED_URL)));
    expect(providerResponseSchema.parse(provider)).toMatchObject({
      webhookPath: '/v1/billing/webhooks/stripe/stripe-main',
      webhookUrl: REGISTERED_URL,
      webhookSource: 'CREATED',
    });
    const listed = toProviderConfigurationResponse(
      toProviderConfigurationView(configuration(REGISTERED_URL), usage),
    );
    expect(providerConfigurationResponseSchema.parse(listed)).toMatchObject({
      webhookPath: '/v1/billing/webhooks/stripe/stripe-main',
      webhookUrl: REGISTERED_URL,
    });
  });

  it('return null for an endpoint registered by hand, and when nothing is configured', () => {
    const manual = toProviderResponse(toProviderView(configuration(null)));
    expect(providerResponseSchema.parse(manual)).toMatchObject({
      webhookPath: '/v1/billing/webhooks/stripe/stripe-main',
      webhookUrl: null,
      webhookSource: 'MANUAL',
    });
    const listed = toProviderConfigurationResponse(
      toProviderConfigurationView(configuration(null), usage),
    );
    expect(providerConfigurationResponseSchema.parse(listed).webhookUrl).toBeNull();
    expect(providerResponseSchema.parse(toProviderResponse(toProviderView(null)))).toMatchObject({
      webhookPath: null,
      webhookUrl: null,
    });
  });
});
