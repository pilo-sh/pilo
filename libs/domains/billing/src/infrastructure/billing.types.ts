import type { DatabaseTransaction } from '@pilo/database';
import type { BillingOutboundEvent } from '../domain/billing.types.js';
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

// Writes billing's events into the outbox, in the transaction of the change they report
// (ADR-018 § 3). apps/* implements it with the webhooks domain.
export interface BillingEventWriter {
  record(tx: DatabaseTransaction, events: BillingOutboundEvent[]): Promise<void>;
}
