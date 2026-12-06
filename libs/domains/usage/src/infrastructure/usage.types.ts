import type { DatabaseTransaction } from '@pilo/database';
import type {
  creditGrants,
  creditLedger,
  creditReservations,
  usageEvents,
  usageMeters,
  usagePricingVersions,
  usageSources,
} from './usage.schema.js';

export type MeterRow = typeof usageMeters.$inferSelect;
export type SourceRow = typeof usageSources.$inferSelect;
export type PricingVersionRow = typeof usagePricingVersions.$inferSelect;
export type UsageEventRow = typeof usageEvents.$inferSelect;
export type CreditGrantRow = typeof creditGrants.$inferSelect;
export type LedgerRow = typeof creditLedger.$inferSelect;
export type ReservationRow = typeof creditReservations.$inferSelect;

// An event reported to the organization's activity (ADR-021): ids and amounts only.
export interface UsageEvent {
  type: 'credits.granted';
  data: Record<string, unknown>;
  occurredAt: Date;
}

// Implemented by an apps/api bridge, in the credits' own transaction.
export interface UsageEventWriter {
  record(tx: DatabaseTransaction, events: UsageEvent[]): Promise<void>;
}
