import {
  CURRENCY_PATTERN,
  INTERVAL_COUNT_MAX,
  MONTHS_PER_YEAR,
  PRICE_AMOUNT_MAX,
  TRIAL_DAYS_MAX,
} from './catalog.constants.js';
import type { Metadata, PriceInterval, PriceState, PriceType } from './catalog.types.js';
import { CatalogInvalidError } from './errors.js';
import { assertMetadata } from './metadata.js';

// A free trial precedes the first paid period of a subscription: recurring prices only.
function assertTrialDays(type: PriceType, trialDays: number | null): number | null {
  if (trialDays === null) {
    return null;
  }
  if (type !== 'recurring') {
    throw new CatalogInvalidError('Only a recurring price has a free trial');
  }
  if (!Number.isInteger(trialDays) || trialDays < 1 || trialDays > TRIAL_DAYS_MAX) {
    throw new CatalogInvalidError(`trialDays must be between 1 and ${TRIAL_DAYS_MAX}`);
  }
  return trialDays;
}

// How much a product costs, on a market (or by default): a commercial decision, never a
// currency conversion. Catalog data only, no payment is implemented. Immutable except its
// availability, its metadata and its trial: a subscription keeps the price it was taken at.
export class Price {
  private constructor(private state: PriceState) {}

  static create(input: {
    id: string;
    productId: string;
    marketId: string | null;
    type: PriceType;
    amount: number;
    currency: string;
    interval?: PriceInterval | null;
    intervalCount?: number;
    trialDays?: number | null;
    metadata?: Metadata;
    now: Date;
  }): Price {
    if (!Number.isInteger(input.amount) || input.amount < 0 || input.amount > PRICE_AMOUNT_MAX) {
      throw new CatalogInvalidError('amount must be a whole number of minor units');
    }
    if (!CURRENCY_PATTERN.test(input.currency)) {
      throw new CatalogInvalidError('currency must be an ISO 4217 code (EUR)');
    }
    const interval = input.interval ?? null;
    const intervalCount = input.intervalCount ?? 1;
    if ((input.type === 'recurring') !== (interval !== null)) {
      throw new CatalogInvalidError('A recurring price has an interval, a one-time price has none');
    }
    if (
      !Number.isInteger(intervalCount) ||
      intervalCount < 1 ||
      intervalCount > INTERVAL_COUNT_MAX
    ) {
      throw new CatalogInvalidError(`intervalCount must be between 1 and ${INTERVAL_COUNT_MAX}`);
    }
    return new Price({
      id: input.id,
      productId: input.productId,
      marketId: input.marketId,
      type: input.type,
      amount: input.amount,
      currency: input.currency,
      interval,
      intervalCount,
      trialDays: assertTrialDays(input.type, input.trialDays ?? null),
      active: true,
      metadata: assertMetadata(input.metadata ?? {}),
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: PriceState): Price {
    return new Price({ ...state });
  }

  setActive(active: boolean, now: Date): void {
    this.state = { ...this.state, active, updatedAt: now };
  }

  // A trial changes only the sales that follow: a subscription keeps the trial it started with.
  setTrialDays(trialDays: number | null, now: Date): void {
    this.state = {
      ...this.state,
      trialDays: assertTrialDays(this.state.type, trialDays),
      updatedAt: now,
    };
  }

  // Replaces the whole map.
  setMetadata(metadata: Metadata, now: Date): void {
    this.state = { ...this.state, metadata: assertMetadata(metadata), updatedAt: now };
  }

  get id(): string {
    return this.state.id;
  }

  get productId(): string {
    return this.state.productId;
  }

  get marketId(): string | null {
    return this.state.marketId;
  }

  get currency(): string {
    return this.state.currency;
  }

  // Prices resolve per cadence: one-time, or recurring at an interval.
  get cadence(): string {
    return this.state.type === 'one_time'
      ? 'one_time'
      : `${this.state.interval}:${this.state.intervalCount}`;
  }

  get type(): PriceType {
    return this.state.type;
  }

  get interval(): PriceInterval | null {
    return this.state.interval;
  }

  get intervalCount(): number {
    return this.state.intervalCount;
  }

  get trialDays(): number | null {
    return this.state.trialDays;
  }

  get active(): boolean {
    return this.state.active;
  }

  // The amount brought to a month for this quantity, like billing's revenue journal; null for a
  // one-time price.
  monthlyAmount(quantity: number): number | null {
    if (this.state.type === 'one_time' || this.state.interval === null) {
      return null;
    }
    const months =
      (this.state.interval === 'year' ? MONTHS_PER_YEAR : 1) *
      Math.max(this.state.intervalCount, 1);
    return Math.round((this.state.amount * quantity) / months);
  }

  toState(): PriceState {
    return { ...this.state };
  }
}
