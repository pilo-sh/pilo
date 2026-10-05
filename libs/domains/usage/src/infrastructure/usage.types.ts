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
