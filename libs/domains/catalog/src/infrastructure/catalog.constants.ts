export const CATALOG_CONSTRAINTS = {
  uniqueOfferKey: 'catalog_offers_key_unique',
  offerGroupForeignKey: 'catalog_offers_group_fk',
  uniqueGroupKey: 'catalog_offer_groups_key_unique',
  groupSelectionCheck: 'catalog_offer_groups_selection_check',
  uniqueMarketKey: 'catalog_markets_key_unique',
  priceMarketForeignKey: 'catalog_prices_market_fk',
  translationPrimaryKey: 'catalog_offer_translations_pk',
  translationRevisionForeignKey: 'catalog_offer_translations_revision_fk',
  offerKindCheck: 'catalog_offers_kind_check',
  uniqueRevisionNumber: 'catalog_offer_revisions_offer_number_unique',
  revisionOfferForeignKey: 'catalog_offer_revisions_offer_fk',
  priceOfferForeignKey: 'catalog_prices_offer_fk',
  priceTypeCheck: 'catalog_prices_type_check',
  singleSettingsRowCheck: 'catalog_settings_single_row_check',
  subscriptionOfferForeignKey: 'subscriptions_offer_fk',
  subscriptionRevisionForeignKey: 'subscriptions_revision_fk',
  subscriptionPriceForeignKey: 'subscriptions_price_fk',
  subscriptionStatusCheck: 'subscriptions_status_check',
  subscriptionOrganizationIndex: 'subscriptions_organization_idx',
  subscriptionRevisionIndex: 'subscriptions_revision_idx',
  purchaseOfferForeignKey: 'purchases_offer_fk',
  purchaseRevisionForeignKey: 'purchases_revision_fk',
  purchasePriceForeignKey: 'purchases_price_fk',
  purchaseStatusCheck: 'purchases_status_check',
  purchaseOrganizationIndex: 'purchases_organization_idx',
  purchaseRevisionIndex: 'purchases_revision_idx',
  uniquePurchaseReference: 'purchases_reference_unique',
  uniqueSubscriptionReference: 'subscriptions_reference_unique',
  uniqueAllocationKey: 'catalog_allocations_idempotency_key_unique',
  allocationOrganizationIndex: 'catalog_allocations_organization_idx',
} as const;

export const CATALOG_POLICIES = {
  subscriptions: 'subscriptions_tenant_isolation',
  purchases: 'purchases_tenant_isolation',
  allocations: 'catalog_allocations_tenant_isolation',
} as const;

export const CATALOG_SETTINGS_ROW_ID = 1;

// Same names as TENANT_SETTINGS of @pilo-platform/database (see the organizations domain).
export const TENANT_SETTING_NAMES = {
  organizationId: 'app.organization_id',
  crossTenant: 'app.cross_tenant',
} as const;
export const CROSS_TENANT_VALUE = 'on';
