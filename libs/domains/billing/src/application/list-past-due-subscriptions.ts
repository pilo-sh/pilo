import type { PastDueSubscription, SalesStore } from './billing.types.js';

// Paid subscriptions whose renewal failed, with the end of their grace: the catalog's Sales
// list shows them as past due (apps/api bridge).
export class ListPastDueSubscriptions {
  constructor(private readonly sales: SalesStore) {}

  execute(): Promise<PastDueSubscription[]> {
    return this.sales.pastDueSubscriptions();
  }
}
