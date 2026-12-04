import type { BillingCatalogFulfilment, BillingCatalogPlan } from '@pilo/billing';
import type {
  AdvanceBillingSubscription,
  ChangeBillingSubscription,
  EndBillingSubscription,
  RecordBillingPurchase,
  StartBillingSubscription,
} from '@pilo/catalog';

// Connects the billing worker to the catalog: a paid sale becomes a catalog purchase, once per
// billing purchase; a paid subscription becomes a billing-managed catalog subscription, which
// advances, changes plan and ends only when billing confirms it.
export class CatalogBillingFulfilment implements BillingCatalogFulfilment {
  constructor(
    private readonly recordPurchase: RecordBillingPurchase,
    private readonly startBilling: StartBillingSubscription,
    private readonly advanceBilling: AdvanceBillingSubscription,
    private readonly endBilling: EndBillingSubscription,
    private readonly changeBilling: ChangeBillingSubscription,
  ) {}

  record(input: {
    organizationId: string;
    revisionId: string;
    priceId: string;
    quantity: number;
    reference: string;
  }): Promise<{ purchaseId: string }> {
    return this.recordPurchase.execute(input);
  }

  startSubscription(input: {
    organizationId: string;
    revisionId: string;
    priceId: string;
    quantity: number;
    reference: string;
    periodStart: Date;
    periodEnd: Date;
    trialEndsAt: Date | null;
  }): Promise<{ subscriptionId: string }> {
    return this.startBilling.execute(input);
  }

  async advanceSubscription(input: {
    organizationId: string;
    reference: string;
    periodStart: Date;
    periodEnd: Date;
    plan?: BillingCatalogPlan;
  }): Promise<void> {
    await this.advanceBilling.execute(input);
  }

  async changeSubscription(input: {
    organizationId: string;
    reference: string;
    plan: BillingCatalogPlan;
  }): Promise<void> {
    await this.changeBilling.execute(input);
  }

  async endSubscription(input: { organizationId: string; reference: string }): Promise<void> {
    await this.endBilling.execute(input);
  }
}
