import type { BillingPurchaseState } from './billing.types.js';

// A confirmed payment and the catalog purchase it bought. Recorded before the catalog is
// called, completed with the catalog purchase id afterwards: a crash in between is completed
// by the next attempt, with the same reference, never a second purchase.
export class BillingPurchase {
  private constructor(private state: BillingPurchaseState) {}

  static paid(input: Omit<BillingPurchaseState, 'catalogPurchaseId'>): BillingPurchase {
    return new BillingPurchase({ ...input, catalogPurchaseId: null });
  }

  static restore(state: BillingPurchaseState): BillingPurchase {
    return new BillingPurchase({ ...state });
  }

  recorded(catalogPurchaseId: string): void {
    this.state = { ...this.state, catalogPurchaseId };
  }

  get id(): string {
    return this.state.id;
  }

  get catalogPurchaseId(): string | null {
    return this.state.catalogPurchaseId;
  }

  toState(): BillingPurchaseState {
    return { ...this.state };
  }
}
