import {
  ADAPTER_PATHS,
  PROTOCOL_HEADER,
  PROTOCOL_VERSION,
  describeResponseSchema,
} from '@pilo-platform/billing-provider-protocol';
import type {
  BillingAdapterStatus,
  BillingProvider,
  BillingProvidersRegistry,
} from '../../application/billing.types.js';
import { BILLING_PROVIDERS } from '../../domain/billing.constants.js';
import type { BillingProviderName } from '../../domain/billing.types.js';
import { ADAPTER_DESCRIBE_TIMEOUT_MS } from '../billing.constants.js';
import type { AdapterEndpoint } from '../billing.types.js';
import { HttpBillingProvider } from './http-billing-provider.js';

// Providers are used through their adapter components (ADR-010), whose endpoints Pilo
// injects (ADR-012). Platform carries no provider SDK.
export class AdapterBillingProviders implements BillingProvidersRegistry {
  constructor(private readonly endpoints: Partial<Record<BillingProviderName, AdapterEndpoint>>) {}

  supports(provider: string): provider is BillingProviderName {
    return (BILLING_PROVIDERS as readonly string[]).includes(provider);
  }

  create(
    provider: BillingProviderName,
    secrets: { apiSecret: string; webhookSecret: string },
  ): BillingProvider {
    return new HttpBillingProvider(this.endpoints[provider] ?? null, secrets);
  }

  async describe(provider: BillingProviderName): Promise<BillingAdapterStatus> {
    const endpoint = this.endpoints[provider];
    const unavailable = {
      provider,
      configured: endpoint !== undefined,
      reachable: false,
      protocolVersion: null,
      compatible: false,
      capabilities: [],
    };
    if (!endpoint) {
      return unavailable;
    }
    let response: Response;
    try {
      response = await fetch(new URL(ADAPTER_PATHS.describe, endpoint.url), {
        headers: {
          authorization: `Bearer ${endpoint.secret}`,
          [PROTOCOL_HEADER]: PROTOCOL_VERSION,
        },
        signal: AbortSignal.timeout(ADAPTER_DESCRIBE_TIMEOUT_MS),
      });
    } catch {
      return unavailable;
    }
    const described = describeResponseSchema.safeParse(await response.json().catch(() => null));
    const protocolVersion = response.headers.get(PROTOCOL_HEADER);
    if (!response.ok || !described.success) {
      return { ...unavailable, reachable: true, protocolVersion };
    }
    return {
      ...unavailable,
      reachable: true,
      protocolVersion: described.data.protocolVersion,
      compatible: described.data.provider === provider,
      capabilities: described.data.capabilities,
    };
  }
}
