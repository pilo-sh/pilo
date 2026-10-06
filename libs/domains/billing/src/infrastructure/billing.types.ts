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

// Where a provider's adapter component listens, and the secret this instance uses with it
// (distinct per adapter), injected by Pilo (ADR-010).
export interface AdapterEndpoint {
  url: string;
  secret: string;
}
