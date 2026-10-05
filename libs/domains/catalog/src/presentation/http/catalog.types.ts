import type { z } from 'zod';
import type {
  addPriceSchema,
  allocationResponseSchema,
  cancelSubscriptionSchema,
  catalogSettingsResponseSchema,
  catalogSettingsSchema,
  changeSubscriptionSchema,
  commerceResponseSchema,
  createOfferSchema,
  entitlementsResponseSchema,
  migrateRevisionSchema,
  migrationResultSchema,
  offerResponseSchema,
  priceResultSchema,
  publishRevisionSchema,
  purchaseResponseSchema,
  revisionResultSchema,
  setPriceActiveSchema,
  subscribeSchema,
  subscriptionResponseSchema,
  updateOfferSchema,
} from './catalog.schemas.js';

export type CreateOfferBody = z.output<typeof createOfferSchema>;
export type UpdateOfferBody = z.output<typeof updateOfferSchema>;
export type PublishRevisionBody = z.output<typeof publishRevisionSchema>;
export type MigrateRevisionBody = z.output<typeof migrateRevisionSchema>;
export type AddPriceBody = z.output<typeof addPriceSchema>;
export type SetPriceActiveBody = z.output<typeof setPriceActiveSchema>;
export type CatalogSettingsBody = z.output<typeof catalogSettingsSchema>;
export type SubscribeBody = z.output<typeof subscribeSchema>;
export type ChangeSubscriptionBody = z.output<typeof changeSubscriptionSchema>;
export type CancelSubscriptionBody = z.output<typeof cancelSubscriptionSchema>;
export type OfferResponse = z.infer<typeof offerResponseSchema>;
export type RevisionResponse = z.infer<typeof revisionResultSchema>;
export type PriceResponse = z.infer<typeof priceResultSchema>;
export type MigrationResponse = z.infer<typeof migrationResultSchema>;
export type CatalogSettingsResponse = z.infer<typeof catalogSettingsResponseSchema>;
export type SubscriptionResponse = z.infer<typeof subscriptionResponseSchema>;
export type PurchaseResponse = z.infer<typeof purchaseResponseSchema>;
export type AllocationResponse = z.infer<typeof allocationResponseSchema>;
export type EntitlementsResponse = z.infer<typeof entitlementsResponseSchema>;
export type CommerceResponse = z.infer<typeof commerceResponseSchema>;
