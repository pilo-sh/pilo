import {
  DEFAULT_RESERVATION_MAX_TTL_SECONDS,
  DEFAULT_RESERVATION_POLICY,
  DEFAULT_RESERVATION_TTL_SECONDS,
  DEFAULT_UNIT_NAME,
  RESERVATION_POLICIES,
  RESERVATION_TTL_MAX_SECONDS,
  RESERVATION_TTL_MIN_SECONDS,
  UNIT_NAME_MAX_LENGTH,
} from './usage.constants.js';
import type { ReservationPolicy, UsageSettingsState } from './usage.types.js';
import { UsageInvalidError } from './errors.js';
import { assertSafeMicro } from './micro.js';

// Usage settings of the instance: the name of its commercial unit (e.g. « Acme Token ») and
// its reservation policy. Settings left out keep their value.
export class UsageSettings {
  private constructor(private state: UsageSettingsState) {}

  static initial(): UsageSettings {
    return new UsageSettings({
      unitName: DEFAULT_UNIT_NAME,
      reservationPolicy: DEFAULT_RESERVATION_POLICY,
      debtLimitMicro: 0,
      reservationDefaultTtlSeconds: DEFAULT_RESERVATION_TTL_SECONDS,
      reservationMaxTtlSeconds: DEFAULT_RESERVATION_MAX_TTL_SECONDS,
      updatedAt: null,
    });
  }

  static restore(state: UsageSettingsState): UsageSettings {
    return new UsageSettings({ ...state });
  }

  change(
    input: {
      unitName?: string;
      reservationPolicy?: ReservationPolicy;
      debtLimitMicro?: number;
      reservationDefaultTtlSeconds?: number;
      reservationMaxTtlSeconds?: number;
    },
    now: Date,
  ): void {
    const next = { ...this.state, ...withoutUndefined(input), updatedAt: now };
    next.unitName = next.unitName.trim();
    if (next.unitName.length === 0 || next.unitName.length > UNIT_NAME_MAX_LENGTH) {
      throw new UsageInvalidError(
        `unitName must contain between 1 and ${UNIT_NAME_MAX_LENGTH} characters`,
      );
    }
    if (!RESERVATION_POLICIES.includes(next.reservationPolicy)) {
      throw new UsageInvalidError(
        `reservationPolicy must be one of ${RESERVATION_POLICIES.join(', ')}`,
      );
    }
    assertSafeMicro(next.debtLimitMicro, 'The debt limit');
    if (next.debtLimitMicro < 0) {
      throw new UsageInvalidError('debtLimit cannot be negative');
    }
    if (
      !ttlValid(next.reservationDefaultTtlSeconds) ||
      !ttlValid(next.reservationMaxTtlSeconds) ||
      next.reservationDefaultTtlSeconds > next.reservationMaxTtlSeconds
    ) {
      throw new UsageInvalidError(
        `Reservation durations are between ${RESERVATION_TTL_MIN_SECONDS} and ${RESERVATION_TTL_MAX_SECONDS} seconds, the default at most the maximum`,
      );
    }
    this.state = next;
  }

  get unitName(): string {
    return this.state.unitName;
  }

  // What reservations may engage beyond the available credits.
  get overdraftMicro(): number {
    return this.state.reservationPolicy === 'ALLOW_DEBT' ? this.state.debtLimitMicro : 0;
  }

  // The expiry of a new reservation: the caller's, otherwise the default; never beyond the
  // maximum.
  reservationExpiry(requested: Date | null, now: Date): Date {
    const max = new Date(now.getTime() + this.state.reservationMaxTtlSeconds * 1000);
    if (requested === null) {
      return new Date(now.getTime() + this.state.reservationDefaultTtlSeconds * 1000);
    }
    if (requested > max) {
      throw new UsageInvalidError(
        `expiresAt is at most ${this.state.reservationMaxTtlSeconds} seconds ahead`,
      );
    }
    return requested;
  }

  toState(): UsageSettingsState {
    return { ...this.state };
  }
}

function ttlValid(seconds: number): boolean {
  return (
    Number.isInteger(seconds) &&
    seconds >= RESERVATION_TTL_MIN_SECONDS &&
    seconds <= RESERVATION_TTL_MAX_SECONDS
  );
}

function withoutUndefined<T extends object>(input: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}
