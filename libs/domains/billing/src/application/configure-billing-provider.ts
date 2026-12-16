import { randomBytes } from 'node:crypto';
import type { SecretCipher } from '@pilo/encryption';
import { generateId } from '@pilo/ids';
import {
  GENERATED_KEY_RANDOM_BYTES,
  PROVIDER_CONFIGURATION_ID_PREFIX,
  PUBLIC_BASE_URL_MAX_LENGTH,
  SECRET_MAX_LENGTH,
} from '../domain/billing.constants.js';
import type { BillingProviderName } from '../domain/billing.types.js';
import {
  BillingInvalidError,
  ConfigurationKeyTakenError,
  UnknownProviderError,
} from '../domain/errors.js';
import { ProviderConfiguration } from '../domain/provider-configuration.js';
import { toProviderView } from './provider-view.js';
import type {
  BillingProvider,
  BillingProvidersRegistry,
  Clock,
  ConfigureProviderInput,
  ProviderConfigurationRepository,
  ProviderView,
} from './billing.types.js';

// Plugs the SaaS's own provider account into its instance with one key (ADR-016): the key is
// checked with the provider, the webhook endpoint is created at the provider from the
// instance's public base URL (or given by hand), the secrets are encrypted, and the
// configuration becomes the active one for new payments. The previous one is kept and keeps
// receiving its customers' events at its own webhook path.
export class ConfigureBillingProvider {
  constructor(
    private readonly configurations: ProviderConfigurationRepository,
    private readonly registry: BillingProvidersRegistry,
    private readonly cipher: SecretCipher,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ConfigureProviderInput): Promise<ProviderView> {
    if (!this.registry.supports(input.provider)) {
      throw new UnknownProviderError(input.provider);
    }
    const name = input.provider;
    assertSecret('apiSecret', input.apiSecret);
    const webhook = webhookTarget(input);
    const key = input.key ?? generatedKey(name);
    ProviderConfiguration.assertKey(key);
    // Before anything is created at the provider.
    if (await this.configurations.findByKey(key)) {
      throw new ConfigurationKeyTakenError();
    }
    const provider = this.registry.create(name, {
      apiSecret: input.apiSecret,
      webhookSecret: webhook.kind === 'manual' ? webhook.secret : '',
    });
    const account = await provider.verifyCredentials();
    // The address registered at the provider is kept, so that it is shown as it is (#459).
    const endpoint =
      webhook.kind === 'manual'
        ? { externalEndpointId: null, secret: webhook.secret, url: null }
        : await createEndpoint(
            provider,
            `${webhook.baseUrl}${ProviderConfiguration.webhookPathFor(name, key)}`,
            key,
          );
    const now = this.clock();
    const configuration = ProviderConfiguration.create({
      id: generateId(PROVIDER_CONFIGURATION_ID_PREFIX),
      key,
      provider: name,
      externalAccountId: account.externalAccountId,
      accountName: account.accountName,
      livemode: account.livemode,
      apiSecret: this.cipher.encrypt(input.apiSecret),
      webhookSecret: this.cipher.encrypt(endpoint.secret),
      webhookEndpointId: endpoint.externalEndpointId,
      webhookUrl: endpoint.url,
      now,
    });
    let saved: 'saved' | 'key_taken';
    try {
      saved = await this.configurations.activate(configuration, now);
    } catch (error) {
      await removeEndpoint(provider, endpoint.externalEndpointId);
      throw error;
    }
    if (saved === 'key_taken') {
      await removeEndpoint(provider, endpoint.externalEndpointId);
      throw new ConfigurationKeyTakenError();
    }
    return toProviderView(configuration);
  }
}

function assertSecret(field: string, value: string): void {
  if (value.trim().length === 0 || value.length > SECRET_MAX_LENGTH) {
    throw new BillingInvalidError(`${field} is required`);
  }
}

// Exactly one of them: the signing secret of an endpoint registered by hand, or the public base
// URL Pilo registers its own endpoint under. Pilo never knows its own host name.
function webhookTarget(
  input: ConfigureProviderInput,
): { kind: 'manual'; secret: string } | { kind: 'created'; baseUrl: string } {
  if ((input.webhookSecret === undefined) === (input.publicBaseUrl === undefined)) {
    throw new BillingInvalidError('give either publicBaseUrl or webhookSecret');
  }
  if (input.webhookSecret !== undefined) {
    assertSecret('webhookSecret', input.webhookSecret);
    return { kind: 'manual', secret: input.webhookSecret };
  }
  return { kind: 'created', baseUrl: publicBaseUrl(input.publicBaseUrl ?? '') };
}

// An absolute http(s) URL, possibly under a path, without query or fragment; no trailing slash.
function publicBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new BillingInvalidError('publicBaseUrl must be an absolute URL');
  }
  if (
    value.length > PUBLIC_BASE_URL_MAX_LENGTH ||
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    url.search !== '' ||
    url.hash !== '' ||
    url.username !== '' ||
    url.password !== ''
  ) {
    throw new BillingInvalidError('publicBaseUrl must be an http(s) URL without query or fragment');
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

function generatedKey(provider: BillingProviderName): string {
  return `${provider}-${randomBytes(GENERATED_KEY_RANDOM_BYTES).toString('hex')}`;
}

// The endpoint Pilo creates at the provider, with the address it registered.
async function createEndpoint(provider: BillingProvider, url: string, key: string) {
  return { ...(await provider.createWebhookEndpoint(url, key)), url };
}

// The configuration was not saved: its endpoint must not stay at the provider. Best effort; the
// configuration's error is the one reported.
async function removeEndpoint(provider: BillingProvider, id: string | null): Promise<void> {
  if (id === null) {
    return;
  }
  await provider.deleteWebhookEndpoint(id).catch(() => undefined);
}
