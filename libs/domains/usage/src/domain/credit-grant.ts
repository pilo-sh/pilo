import { GRANT_REASON_MAX_LENGTH } from './usage.constants.js';
import type { CreditGrantState, GrantOrigin } from './usage.types.js';
import { UsageInvalidError } from './errors.js';
import { assertSafeMicro } from './micro.js';

// Consumable credits added to an organization's balance, with an optional expiry.
export class CreditGrant {
  private constructor(private state: CreditGrantState) {}

  static issue(input: {
    id: string;
    organizationId: string;
    origin: GrantOrigin;
    allocationId: string | null;
    reason: string | null;
    amountMicro: number;
    grantedAt: Date;
    expiresAt: Date | null;
  }): CreditGrant {
    assertSafeMicro(input.amountMicro, 'A grant');
    if (input.amountMicro <= 0) {
      throw new UsageInvalidError('A grant adds a positive amount of credits');
    }
    const reason = input.reason?.trim() || null;
    if (reason !== null && reason.length > GRANT_REASON_MAX_LENGTH) {
      throw new UsageInvalidError(
        `reason must contain at most ${GRANT_REASON_MAX_LENGTH} characters`,
      );
    }
    if (
      input.expiresAt !== null &&
      input.expiresAt <= input.grantedAt &&
      input.origin === 'manual'
    ) {
      throw new UsageInvalidError('expiresAt must be in the future');
    }
    return new CreditGrant({ ...input, reason, remainingMicro: input.amountMicro });
  }

  static restore(state: CreditGrantState): CreditGrant {
    return new CreditGrant({ ...state });
  }

  isSpendable(now: Date): boolean {
    return (
      this.state.remainingMicro > 0 && (this.state.expiresAt === null || this.state.expiresAt > now)
    );
  }

  isExpired(now: Date): boolean {
    return (
      this.state.remainingMicro > 0 && this.state.expiresAt !== null && this.state.expiresAt <= now
    );
  }

  // Takes up to `amount` from the remaining credits; returns what was taken.
  take(amount: number): number {
    const taken = Math.min(amount, this.state.remainingMicro);
    this.state = { ...this.state, remainingMicro: this.state.remainingMicro - taken };
    return taken;
  }

  get id(): string {
    return this.state.id;
  }

  get remainingMicro(): number {
    return this.state.remainingMicro;
  }

  get amountMicro(): number {
    return this.state.amountMicro;
  }

  get expiresAt(): Date | null {
    return this.state.expiresAt;
  }

  get grantedAt(): Date {
    return this.state.grantedAt;
  }

  toState(): CreditGrantState {
    return { ...this.state };
  }
}
