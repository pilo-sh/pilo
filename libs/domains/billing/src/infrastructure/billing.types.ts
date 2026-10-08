import type { TlsMaterialSource } from '@pilo-platform/workload-tls';
import type { PendingPlanChange } from '../domain/billing.types.js';
import type {
  billingCheckouts,
  billingCustomers,
  billingPurchases,
  billingSubscriptions,
  billingPriceMappings,
  billingProviderConfigurations,
  billingWebhookEvents,
} from './billing.schema.js';

export type ProviderConfigurationRow = typeof billingProviderConfigurations.$inferSelect;
export type PriceMappingRow = typeof billingPriceMappings.$inferSelect;
export type WebhookEventRow = typeof billingWebhookEvents.$inferSelect;
export type CheckoutRow = typeof billingCheckouts.$inferSelect;
export type BillingPurchaseRow = typeof billingPurchases.$inferSelect;
export type BillingCustomerRow = typeof billingCustomers.$inferSelect;

// A pending plan change as stored in jsonb: its date as an ISO string.
export type StoredPendingPlanChange = Omit<PendingPlanChange, 'requestedAt'> & {
  requestedAt: string;
};
export type BillingSubscriptionRow = typeof billingSubscriptions.$inferSelect;

// How Platform authenticates to an adapter, in exactly one explicit mode (#99): level 1's
// shared secret (tests and sandboxes only), or mTLS with this workload's material and the
// adapter's exact workload identity.
export type AdapterTransportSecurity =
  | { mode: 'shared-secret'; secret: string }
  | { mode: 'mtls'; tls: TlsMaterialSource; peerIdentity: string };

// Where a provider's adapter component listens, and how this instance authenticates to it,
// injected by Pilo (ADR-010).
export interface AdapterEndpoint {
  url: string;
  security: AdapterTransportSecurity;
}

// An adapter as configured, before this workload's TLS material is read.
export interface AdapterSettings {
  url: string;
  security: { mode: 'shared-secret'; secret: string } | { mode: 'mtls'; peerIdentity: string };
}

export interface AdapterRequest {
  method: 'GET' | 'POST';
  body?: unknown;
  timeoutMs: number;
}

// An adapter's answer: its status, protocol header and JSON body (null when not JSON).
export interface AdapterResponse {
  ok: boolean;
  protocolVersion: string | null;
  body: unknown;
}
