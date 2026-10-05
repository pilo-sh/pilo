import type { Checkout } from '../domain/checkout.js';
import { CheckoutNotFoundError } from '../domain/errors.js';
import type { BillingAccess } from './billing-access.js';
import type { CheckoutInput, SalesStore } from './billing.types.js';

// The return page polls this until PAID: reading never grants anything.
export class GetCheckout {
  constructor(
    private readonly access: BillingAccess,
    private readonly store: SalesStore,
  ) {}

  async execute(input: CheckoutInput): Promise<Checkout> {
    await this.access.assertBillingManager(input.sessionToken, input.organizationId);
    const checkout = await this.store.forOrganization(input.organizationId, (sales) =>
      sales.findCheckout(input.checkoutId),
    );
    if (!checkout) {
      throw new CheckoutNotFoundError();
    }
    return checkout;
  }
}
