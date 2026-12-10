import { DISCOUNT_ROUNDING_TOLERANCE, MAX_CHECKOUT_QUANTITY } from './billing.constants.js';
import type {
  CheckoutMode,
  CheckoutState,
  ProviderCheckout,
  SaleSnapshot,
} from './billing.types.js';
import { BillingInvalidError, CheckoutMismatchError } from './errors.js';

// A sale in progress at the provider (ADR-009, docs/BILLING.md § 5.1). It keeps the snapshot of
// what is sold and converges, from what the provider says when re-read, to PAID, FAILED or
// EXPIRED. Only the transition to PAID grants anything: never the browser, never a finished but
// unpaid session.
export class Checkout {
  private constructor(private state: CheckoutState) {}

  static open(input: {
    id: string;
    organizationId: string;
    providerConfigurationId: string;
    accountId: string;
    mode: CheckoutMode;
    sale: SaleSnapshot;
    now: Date;
  }): Checkout {
    if (
      !Number.isInteger(input.sale.quantity) ||
      input.sale.quantity < 1 ||
      input.sale.quantity > MAX_CHECKOUT_QUANTITY
    ) {
      throw new BillingInvalidError(`quantity is between 1 and ${MAX_CHECKOUT_QUANTITY}`);
    }
    return new Checkout({
      ...input.sale,
      id: input.id,
      mode: input.mode,
      organizationId: input.organizationId,
      providerConfigurationId: input.providerConfigurationId,
      accountId: input.accountId,
      status: 'PENDING',
      externalSessionId: null,
      url: null,
      externalPaymentId: null,
      taxAmount: 0,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: CheckoutState): Checkout {
    return new Checkout({ ...state });
  }

  // The provider's session exists: the customer can be sent there.
  started(externalSessionId: string, url: string, now: Date): void {
    this.state = { ...this.state, externalSessionId, url, updatedAt: now };
  }

  // The provider could not open the session.
  abandoned(now: Date): void {
    this.state = { ...this.state, status: 'FAILED', updatedAt: now };
  }

  // Converges to what the provider says now. Returns true only on the transition to PAID.
  // Settled checkouts never move again: a late or replayed event changes nothing.
  converge(provider: ProviderCheckout, now: Date): boolean {
    if (this.state.status !== 'PENDING') {
      return false;
    }
    if (provider.reference !== null && provider.reference !== this.state.id) {
      throw new CheckoutMismatchError('reference');
    }
    if (this.settledAtProvider(provider)) {
      const taxAmount = this.state.taxHandling === 'none' ? 0 : provider.amountTax;
      const amount = this.paidAmount(provider.amountTotal, taxAmount);
      if (provider.currency?.toUpperCase() !== this.state.currency) {
        throw new CheckoutMismatchError('currency');
      }
      if (this.state.mode === 'payment' && !provider.externalPaymentId) {
        throw new CheckoutMismatchError('payment');
      }
      if (this.state.mode === 'subscription' && !provider.externalSubscriptionId) {
        throw new CheckoutMismatchError('subscription');
      }
      this.state = {
        ...this.state,
        status: 'PAID',
        // The provider rounded the discount its own way: what it charged is what was paid.
        discountAmount: this.state.discountAmount + this.state.amount - amount,
        amount,
        taxAmount,
        externalPaymentId: provider.externalPaymentId,
        updatedAt: now,
      };
      return true;
    }
    if (provider.status === 'EXPIRED') {
      this.state = { ...this.state, status: 'EXPIRED', updatedAt: now };
    }
    return false;
  }

  // Paid, or a subscription a discount made free to start.
  private settledAtProvider(provider: ProviderCheckout): boolean {
    if (provider.status !== 'COMPLETE') {
      return false;
    }
    return (
      provider.paymentStatus === 'PAID' ||
      (provider.paymentStatus === 'NO_PAYMENT_REQUIRED' &&
        this.state.mode === 'subscription' &&
        this.state.amount === 0)
    );
  }

  // The frozen amount, or within the rounding of a discount's percentage. The provider's total
  // carries the tax it added on top of tax-exclusive prices (#437): the sale is compared
  // without it. Tax-inclusive prices, and a sale without tax handling, are compared as charged.
  private paidAmount(amountTotal: number | null, taxAmount: number): number {
    const charged =
      amountTotal !== null && this.state.priceTaxBehavior === 'exclusive'
        ? amountTotal - taxAmount
        : amountTotal;
    if (charged === this.state.amount) {
      return charged;
    }
    if (
      charged !== null &&
      this.state.discountAmount > 0 &&
      Math.abs(charged - this.state.amount) <= DISCOUNT_ROUNDING_TOLERANCE
    ) {
      return charged;
    }
    throw new CheckoutMismatchError('amount');
  }

  // What the sale brought net of tax: tax is never revenue. With tax-inclusive prices the tax is
  // inside `amount`; with tax-exclusive ones it was added on top and `amount` never held it.
  get netAmount(): number {
    return this.state.priceTaxBehavior === 'inclusive'
      ? Math.max(0, this.state.amount - this.state.taxAmount)
      : this.state.amount;
  }

  // An asynchronous payment the provider reports as failed.
  paymentFailed(now: Date): void {
    if (this.state.status === 'PENDING') {
      this.state = { ...this.state, status: 'FAILED', updatedAt: now };
    }
  }

  get id(): string {
    return this.state.id;
  }

  get mode(): CheckoutState['mode'] {
    return this.state.mode;
  }

  get status(): CheckoutState['status'] {
    return this.state.status;
  }

  get promotionCodeId(): string | null {
    return this.state.promotionCodeId;
  }

  toState(): CheckoutState {
    return { ...this.state };
  }
}
