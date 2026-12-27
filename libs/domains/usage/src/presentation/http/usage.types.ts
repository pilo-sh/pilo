import type { z } from 'zod';
import type {
  creditsResponseSchema,
  defineMeterSchema,
  grantCreditsSchema,
  ledgerQuerySchema,
  ledgerResponseSchema,
  meterListResponseSchema,
  meterResponseSchema,
  pricingVersionResponseSchema,
  publishPricingSchema,
  recordUsageSchema,
  registerSourceSchema,
  reservationResponseSchema,
  reserveCreditsSchema,
  sourceResponseSchema,
  updateMeterSchema,
  updateSourceSchema,
  usageEventResponseSchema,
  usageEventsQuerySchema,
  adminUsageEventListResponseSchema,
  usageReportQuerySchema,
  usageReportResponseSchema,
  usageSettingsResponseSchema,
  usageSettingsSchema,
} from './usage.schemas.js';

export type DefineMeterBody = z.output<typeof defineMeterSchema>;
export type UpdateMeterBody = z.output<typeof updateMeterSchema>;
export type RegisterSourceBody = z.output<typeof registerSourceSchema>;
export type UpdateSourceBody = z.output<typeof updateSourceSchema>;
export type PublishPricingBody = z.output<typeof publishPricingSchema>;
export type UsageSettingsBody = z.output<typeof usageSettingsSchema>;
export type GrantCreditsBody = z.output<typeof grantCreditsSchema>;
export type RecordUsageBody = z.output<typeof recordUsageSchema>;
export type UsageReportQuery = z.output<typeof usageReportQuerySchema>;
export type LedgerQuery = z.output<typeof ledgerQuerySchema>;
export type UsageEventsQuery = z.output<typeof usageEventsQuerySchema>;
export type AdminUsageEventListResponse = z.infer<typeof adminUsageEventListResponseSchema>;
export type MeterResponse = z.infer<typeof meterResponseSchema>;
export type MeterListResponse = z.infer<typeof meterListResponseSchema>;
export type SourceResponse = z.infer<typeof sourceResponseSchema>;
export type PricingVersionResponse = z.infer<typeof pricingVersionResponseSchema>;
export type UsageSettingsResponse = z.infer<typeof usageSettingsResponseSchema>;
export type UsageEventResponse = z.infer<typeof usageEventResponseSchema>;
export type CreditsResponse = z.infer<typeof creditsResponseSchema>;
export type LedgerResponse = z.infer<typeof ledgerResponseSchema>;
export type UsageReportResponse = z.infer<typeof usageReportResponseSchema>;
export type ReserveCreditsBody = z.output<typeof reserveCreditsSchema>;
export type ReservationResponse = z.infer<typeof reservationResponseSchema>;
