import { withoutApplication } from '@pilo/database';
import { CreditGrant } from '../domain/credit-grant.js';
import { CreditReservation } from '../domain/credit-reservation.js';
import { Meter } from '../domain/meter.js';
import { PricingVersion } from '../domain/pricing-version.js';
import { UsageEvent } from '../domain/usage-event.js';
import { UsageSource } from '../domain/usage-source.js';
import type { GrantOrigin, LedgerEntryState, LedgerKind } from '../domain/usage.types.js';
import type {
  CreditGrantRow,
  LedgerRow,
  MeterRow,
  PricingVersionRow,
  ReservationRow,
  SourceRow,
  UsageEventRow,
} from './usage.types.js';

export function toMeter(row: MeterRow): Meter {
  return Meter.restore(withoutApplication(row));
}

export function toSource(row: SourceRow): UsageSource {
  return UsageSource.restore(withoutApplication(row));
}

export function toPricingVersion(row: PricingVersionRow): PricingVersion {
  return PricingVersion.restore(withoutApplication(row));
}

export function toEvent(row: UsageEventRow): UsageEvent {
  return UsageEvent.restore(withoutApplication(row));
}

export function toGrant(row: CreditGrantRow): CreditGrant {
  return CreditGrant.restore({ ...withoutApplication(row), origin: row.origin as GrantOrigin });
}

export function toLedgerEntry(row: LedgerRow): LedgerEntryState {
  return { ...withoutApplication(row), kind: row.kind as LedgerKind };
}

export function toReservation(row: ReservationRow): CreditReservation {
  return CreditReservation.restore(withoutApplication(row));
}
