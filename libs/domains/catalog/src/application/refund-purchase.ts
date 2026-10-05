import { PurchaseNotFoundError } from '../domain/errors.js';
import type { CommerceEngine } from './commerce-engine.js';
import type { Clock, CommerceStore, PurchaseView } from './catalog.types.js';

// Admin: entitlements stop; consumption is never rewritten. Revoking the purchase's credits
// is deferred to billing (docs/USAGE.md → Révocation d'un grant).
export class RefundPurchase {
  constructor(
    private readonly store: CommerceStore,
    private readonly engine: CommerceEngine,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { purchaseId: string }): Promise<PurchaseView> {
    const organizationId = await this.store.organizationOfPurchase(input.purchaseId);
    if (!organizationId) {
      throw new PurchaseNotFoundError();
    }
    return this.store.forOrganization(organizationId, async (commerce) => {
      const purchase = (await commerce.purchases()).find(
        (candidate) => candidate.id === input.purchaseId,
      );
      if (!purchase) {
        throw new PurchaseNotFoundError();
      }
      purchase.refund(this.clock());
      await commerce.savePurchase(purchase);
      return this.engine.purchaseView(this.engine.reader(commerce), purchase);
    });
  }
}
