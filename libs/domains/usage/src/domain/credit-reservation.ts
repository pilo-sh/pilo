import { IDEMPOTENCY_KEY_MAX_LENGTH, RESERVATION_REFERENCE_MAX_LENGTH } from './usage.constants.js';
import type { CreditReservationState } from './usage.types.js';
import { InsufficientCreditsError, ReservationClosedError, UsageInvalidError } from './errors.js';
import { addMicro, assertSafeMicro } from './micro.js';

// An authorization to engage credits before an operation (docs/USAGE.md → Réservations). It
// holds part of the reservable capacity while pending; it writes nothing to the ledger, owns no
// grant, and a grant expiring afterwards never cancels it. Usage events remain the truth of
// consumption: settling frees what they did not use.
export class CreditReservation {
  private constructor(private state: CreditReservationState) {}

  static open(input: {
    id: string;
    organizationId: string;
    sourceKey: string;
    idempotencyKey: string;
    payloadHash: string;
    reference: string | null;
    amountMicro: number;
    expiresAt: Date;
    // What the organization may still engage: available − active holds (+ debt limit).
    capacityMicro: number;
    now: Date;
  }): CreditReservation {
    if (
      input.idempotencyKey.length === 0 ||
      input.idempotencyKey.length > IDEMPOTENCY_KEY_MAX_LENGTH
    ) {
      throw new UsageInvalidError(
        `idempotencyKey must contain between 1 and ${IDEMPOTENCY_KEY_MAX_LENGTH} characters`,
      );
    }
    const reference = input.reference?.trim() || null;
    if (reference !== null && reference.length > RESERVATION_REFERENCE_MAX_LENGTH) {
      throw new UsageInvalidError(
        `reference must contain at most ${RESERVATION_REFERENCE_MAX_LENGTH} characters`,
      );
    }
    assertSafeMicro(input.amountMicro, 'A reservation');
    if (input.amountMicro <= 0) {
      throw new UsageInvalidError('A reservation engages a positive amount of credits');
    }
    if (input.expiresAt <= input.now) {
      throw new UsageInvalidError('expiresAt must be in the future');
    }
    if (input.amountMicro > input.capacityMicro) {
      throw new InsufficientCreditsError(Math.max(0, input.capacityMicro));
    }
    return new CreditReservation({
      id: input.id,
      organizationId: input.organizationId,
      sourceKey: input.sourceKey,
      idempotencyKey: input.idempotencyKey,
      payloadHash: input.payloadHash,
      reference,
      amountMicro: input.amountMicro,
      consumedMicro: 0,
      status: 'PENDING',
      expiresAt: input.expiresAt,
      createdAt: input.now,
      closedAt: null,
    });
  }

  static restore(state: CreditReservationState): CreditReservation {
    return new CreditReservation({ ...state });
  }

  // Lazy expiry; true when the reservation just expired.
  expireIfDue(now: Date): boolean {
    if (this.state.status !== 'PENDING' || this.state.expiresAt > now) {
      return false;
    }
    this.state = { ...this.state, status: 'EXPIRED', closedAt: this.state.expiresAt };
    return true;
  }

  // What the reservation still holds of the reservable capacity.
  heldMicro(now: Date): number {
    if (this.state.status !== 'PENDING' || this.state.expiresAt <= now) {
      return 0;
    }
    return Math.max(0, this.state.amountMicro - this.state.consumedMicro);
  }

  // Settling, releasing or expiring finalizes a reservation: it accepts no new usage event. The
  // source reports later consumption without the reservation.
  assertOpen(now: Date): void {
    this.expireIfDue(now);
    if (this.state.status !== 'PENDING') {
      throw new ReservationClosedError(this.state.status);
    }
  }

  // A usage event attributed to the pending reservation.
  attribute(costMicro: number, now: Date): void {
    this.assertOpen(now);
    this.state = {
      ...this.state,
      consumedMicro: addMicro(this.state.consumedMicro, costMicro, 'A reservation consumption'),
    };
  }

  // The operation is over: the events attributed so far are the real consumption, the rest is
  // freed. Idempotent.
  settle(now: Date): void {
    this.close('SETTLED', now);
  }

  // The operation is canceled: the rest is freed. Idempotent.
  release(now: Date): void {
    this.close('RELEASED', now);
  }

  private close(status: 'SETTLED' | 'RELEASED', now: Date): void {
    this.expireIfDue(now);
    if (this.state.status === status) {
      return;
    }
    if (this.state.status !== 'PENDING') {
      throw new ReservationClosedError(this.state.status);
    }
    this.state = { ...this.state, status, closedAt: now };
  }

  get id(): string {
    return this.state.id;
  }

  get sourceKey(): string {
    return this.state.sourceKey;
  }

  get payloadHash(): string {
    return this.state.payloadHash;
  }

  toState(): CreditReservationState {
    return { ...this.state };
  }
}
