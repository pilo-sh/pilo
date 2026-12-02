import type { PurchaseState } from './catalog.types.js';
import { CatalogInvalidError } from './errors.js';
import { assertQuantity } from './subscription.js';

// A one-time purchase: its entitlements last without end and its one-time allocations are
// granted once; no subscription is created.
export class Purchase {
  private constructor(private state: PurchaseState) {}

  static complete(input: {
    id: string;
    organizationId: string;
    productId: string;
    revisionId: string;
    priceId: string;
    quantity: number;
    reference?: string | null;
    now: Date;
  }): Purchase {
    return new Purchase({
      id: input.id,
      organizationId: input.organizationId,
      productId: input.productId,
      revisionId: input.revisionId,
      priceId: input.priceId,
      quantity: assertQuantity(input.quantity),
      status: 'completed',
      purchasedAt: input.now,
      refundedAt: null,
      reference: input.reference ?? null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: PurchaseState): Purchase {
    return new Purchase({ ...state });
  }

  // Entitlements stop; credits already consumed stay consumed.
  refund(now: Date): void {
    if (this.state.status === 'refunded') {
      throw new CatalogInvalidError('This purchase is already refunded');
    }
    this.state = { ...this.state, status: 'refunded', refundedAt: now, updatedAt: now };
  }

  moveToRevision(revisionId: string, now: Date): void {
    this.state = { ...this.state, revisionId, updatedAt: now };
  }

  get id(): string {
    return this.state.id;
  }

  get organizationId(): string {
    return this.state.organizationId;
  }

  get reference(): string | null {
    return this.state.reference;
  }

  get productId(): string {
    return this.state.productId;
  }

  get revisionId(): string {
    return this.state.revisionId;
  }

  get priceId(): string {
    return this.state.priceId;
  }

  get quantity(): number {
    return this.state.quantity;
  }

  get isActive(): boolean {
    return this.state.status === 'completed';
  }

  get purchasedAt(): Date {
    return this.state.purchasedAt;
  }

  toState(): PurchaseState {
    return { ...this.state };
  }
}
