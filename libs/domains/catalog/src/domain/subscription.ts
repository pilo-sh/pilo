import { QUANTITY_MAX } from './catalog.constants.js';
import type {
  BillingCadence,
  CancelTiming,
  Cancellation,
  PendingChange,
  SubscriptionState,
  SubscriptionStatus,
} from './catalog.types.js';
import { CatalogInvalidError, SubscriptionEndedError } from './errors.js';
import { boundary } from './periods.js';

export function assertQuantity(quantity: number): number {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > QUANTITY_MAX) {
    throw new CatalogInvalidError(`quantity must be between 1 and ${QUANTITY_MAX}`);
  }
  return quantity;
}

// An organization's recurring access to a product, at a price. Exists without payment: the
// admin API creates it today, a payment provider later.
export class Subscription {
  private constructor(private state: SubscriptionState) {}

  static start(input: {
    id: string;
    organizationId: string;
    productId: string;
    revisionId: string;
    priceId: string;
    cadence: BillingCadence;
    quantity: number;
    now: Date;
  }): Subscription {
    return new Subscription({
      id: input.id,
      organizationId: input.organizationId,
      productId: input.productId,
      revisionId: input.revisionId,
      priceId: input.priceId,
      quantity: assertQuantity(input.quantity),
      status: 'active',
      management: 'AUTONOMOUS',
      reference: null,
      startedAt: input.now,
      billingAnchor: input.now,
      currentPeriodStart: input.now,
      currentPeriodEnd: boundary(input.now, input.cadence.interval, input.cadence.intervalCount, 1),
      allocatedUntil: input.now,
      pendingChange: null,
      canceledAt: null,
      cancellationReason: null,
      cancellationComment: null,
      endsAt: null,
      trialEndsAt: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  // A subscription billing confirmed paid, or started in a free trial: its period is the
  // provider's, and it never advances by itself.
  static startForBilling(input: {
    id: string;
    organizationId: string;
    productId: string;
    revisionId: string;
    priceId: string;
    quantity: number;
    reference: string;
    periodStart: Date;
    periodEnd: Date;
    // Its first period is a free trial ending then (#240).
    trialEndsAt?: Date | null;
    now: Date;
  }): Subscription {
    if (input.periodEnd <= input.periodStart) {
      throw new CatalogInvalidError('A billing period ends after it starts');
    }
    return new Subscription({
      id: input.id,
      organizationId: input.organizationId,
      productId: input.productId,
      revisionId: input.revisionId,
      priceId: input.priceId,
      quantity: assertQuantity(input.quantity),
      status: 'active',
      management: 'BILLING',
      reference: input.reference,
      startedAt: input.periodStart,
      billingAnchor: input.periodStart,
      currentPeriodStart: input.periodStart,
      currentPeriodEnd: input.periodEnd,
      allocatedUntil: input.periodStart,
      pendingChange: null,
      canceledAt: null,
      cancellationReason: null,
      cancellationComment: null,
      endsAt: null,
      trialEndsAt: input.trialEndsAt ?? null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: SubscriptionState): Subscription {
    return new Subscription(structuredClone(state));
  }

  get isLive(): boolean {
    return this.state.status !== 'ended';
  }

  get isBillingManaged(): boolean {
    return this.state.management === 'BILLING';
  }

  // In its free trial at this instant (#240).
  inTrialAt(at: Date): boolean {
    return this.state.trialEndsAt !== null && at < this.state.trialEndsAt;
  }

  get reference(): string | null {
    return this.state.reference;
  }

  // Billing confirmed a later paid period. False when this period (or a later one) is already
  // known: a retry changes nothing.
  advanceTo(period: { start: Date; end: Date }, now: Date): boolean {
    this.assertLive();
    if (!this.isBillingManaged) {
      throw new CatalogInvalidError('Only a billing-managed subscription is advanced by billing');
    }
    if (period.end <= this.state.currentPeriodEnd || period.end <= period.start) {
      return false;
    }
    this.state = {
      ...this.state,
      currentPeriodStart: period.start,
      currentPeriodEnd: period.end,
      updatedAt: now,
    };
    return true;
  }

  // Billing confirmed a new period on another plan (a change scheduled for the renewal): the
  // plan switches without differential, the new period's allocations follow it.
  switchBillingPlan(change: Omit<PendingChange, 'effectiveAt'>, now: Date): void {
    this.assertLive();
    if (!this.isBillingManaged) {
      throw new CatalogInvalidError('Only a billing-managed subscription follows billing');
    }
    this.state = {
      ...this.state,
      productId: change.productId,
      revisionId: change.revisionId,
      priceId: change.priceId,
      quantity: assertQuantity(change.quantity),
      pendingChange: null,
      updatedAt: now,
    };
  }

  isOnPlan(plan: { revisionId: string; priceId: string; quantity: number }): boolean {
    return (
      this.state.revisionId === plan.revisionId &&
      this.state.priceId === plan.priceId &&
      this.state.quantity === plan.quantity
    );
  }

  private assertLive(): void {
    if (!this.isLive) {
      throw new SubscriptionEndedError();
    }
  }

  // Moves to the next billing period, applying a scheduled change or the end of a canceled
  // subscription at the boundary. Returns false when the subscription has ended.
  advance(cadenceOf: (priceId: string) => BillingCadence): boolean {
    const boundaryAt = this.state.currentPeriodEnd;
    if (this.state.endsAt !== null && this.state.endsAt <= boundaryAt) {
      this.state = { ...this.state, status: 'ended', updatedAt: boundaryAt };
      return false;
    }
    const change = this.state.pendingChange;
    if (change !== null && change.effectiveAt <= boundaryAt) {
      const previous = cadenceOf(this.state.priceId);
      const next = cadenceOf(change.priceId);
      const restart =
        previous.interval !== next.interval || previous.intervalCount !== next.intervalCount;
      this.state = {
        ...this.state,
        productId: change.productId,
        revisionId: change.revisionId,
        priceId: change.priceId,
        quantity: change.quantity,
        pendingChange: null,
        billingAnchor: restart ? boundaryAt : this.state.billingAnchor,
      };
    }
    const cadence = cadenceOf(this.state.priceId);
    this.state = {
      ...this.state,
      currentPeriodStart: boundaryAt,
      currentPeriodEnd: this.nextBoundaryAfter(boundaryAt, cadence),
      updatedAt: boundaryAt,
    };
    return true;
  }

  private nextBoundaryAfter(at: Date, cadence: BillingCadence): Date {
    let index = 1;
    while (
      boundary(this.state.billingAnchor, cadence.interval, cadence.intervalCount, index) <= at
    ) {
      index += 1;
    }
    return boundary(this.state.billingAnchor, cadence.interval, cadence.intervalCount, index);
  }

  // Changes product, revision or price now. The allocation anchor stays; the billing period
  // restarts only when the price cadence changes.
  changeNow(
    change: Omit<PendingChange, 'effectiveAt'>,
    cadence: { previous: BillingCadence; next: BillingCadence },
    now: Date,
  ): void {
    this.assertLive();
    // A billing-managed subscription keeps billing's period: billing moves it.
    const restart =
      !this.isBillingManaged &&
      (cadence.previous.interval !== cadence.next.interval ||
        cadence.previous.intervalCount !== cadence.next.intervalCount);
    this.state = {
      ...this.state,
      productId: change.productId,
      revisionId: change.revisionId,
      priceId: change.priceId,
      quantity: assertQuantity(change.quantity),
      pendingChange: null,
      ...(restart
        ? {
            billingAnchor: now,
            currentPeriodStart: now,
            currentPeriodEnd: boundary(now, cadence.next.interval, cadence.next.intervalCount, 1),
          }
        : {}),
      updatedAt: now,
    };
  }

  // Schedules a change at the end of the current period; replaces a scheduled one.
  scheduleChange(change: Omit<PendingChange, 'effectiveAt'>, now: Date): void {
    this.assertLive();
    this.state = {
      ...this.state,
      pendingChange: {
        ...change,
        quantity: assertQuantity(change.quantity),
        effectiveAt: this.state.currentPeriodEnd,
      },
      updatedAt: now,
    };
  }

  cancel(timing: CancelTiming, now: Date, cancellation: Cancellation | null = null): void {
    this.assertLive();
    const why = {
      cancellationReason: cancellation?.reason ?? null,
      cancellationComment: cancellation?.comment?.trim() || null,
    };
    this.state =
      timing === 'IMMEDIATE'
        ? {
            ...this.state,
            status: 'ended',
            canceledAt: now,
            ...why,
            endsAt: now,
            pendingChange: null,
            updatedAt: now,
          }
        : {
            ...this.state,
            status: 'canceled',
            canceledAt: now,
            ...why,
            endsAt: this.state.currentPeriodEnd,
            pendingChange: null,
            updatedAt: now,
          };
  }

  // Undoes a cancellation set for the end of the period (#520): the subscription renews again.
  resume(now: Date): void {
    this.assertLive();
    if (this.state.status !== 'canceled') {
      throw new CatalogInvalidError('The subscription is not set to end');
    }
    this.state = {
      ...this.state,
      status: 'active',
      canceledAt: null,
      cancellationReason: null,
      cancellationComment: null,
      endsAt: null,
      updatedAt: now,
    };
  }

  markAllocatedUntil(at: Date): void {
    this.state = { ...this.state, allocatedUntil: at };
  }

  get id(): string {
    return this.state.id;
  }

  get organizationId(): string {
    return this.state.organizationId;
  }

  // When a cancelled subscription ends (or ended); null while it renews.
  get endsAt(): Date | null {
    return this.state.endsAt;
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

  get status(): SubscriptionStatus {
    return this.state.status;
  }

  get startedAt(): Date {
    return this.state.startedAt;
  }

  get currentPeriodEnd(): Date {
    return this.state.currentPeriodEnd;
  }

  get allocatedUntil(): Date {
    return this.state.allocatedUntil;
  }

  get pendingChange(): PendingChange | null {
    return this.state.pendingChange;
  }

  toState(): SubscriptionState {
    return structuredClone(this.state);
  }
}
