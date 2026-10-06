import { BILLING_PROVIDERS } from '../domain/billing.constants.js';
import type { BillingAdapterStatus, BillingProvidersRegistry } from './billing.types.js';

// Admin: which provider adapters this instance can use now, as Platform sees them (ADR-012):
// reachable, protocol version, compatibility and capabilities, before any configuration.
export class ListBillingAdapters {
  constructor(private readonly registry: BillingProvidersRegistry) {}

  execute(): Promise<BillingAdapterStatus[]> {
    return Promise.all(BILLING_PROVIDERS.map((provider) => this.registry.describe(provider)));
  }
}
