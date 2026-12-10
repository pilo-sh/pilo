export const CATALOG_CONSTRAINTS = {
  uniqueProductKey: 'catalog_products_key_unique',
  productGroupForeignKey: 'catalog_products_group_fk',
  uniqueGroupKey: 'catalog_product_groups_key_unique',
  groupSelectionCheck: 'catalog_product_groups_selection_check',
  uniqueMarketKey: 'catalog_markets_key_unique',
  priceMarketForeignKey: 'catalog_prices_market_fk',
  translationPrimaryKey: 'catalog_product_translations_pk',
  translationRevisionForeignKey: 'catalog_product_translations_revision_fk',
  productKindCheck: 'catalog_products_kind_check',
  productVisibilityCheck: 'catalog_products_visibility_check',
  uniqueRevisionNumber: 'catalog_product_revisions_product_number_unique',
  revisionProductForeignKey: 'catalog_product_revisions_product_fk',
  priceProductForeignKey: 'catalog_prices_product_fk',
  priceTypeCheck: 'catalog_prices_type_check',
  singleSettingsRowCheck: 'catalog_settings_single_row_check',
  subscriptionProductForeignKey: 'subscriptions_product_fk',
  subscriptionRevisionForeignKey: 'subscriptions_revision_fk',
  subscriptionPriceForeignKey: 'subscriptions_price_fk',
  subscriptionStatusCheck: 'subscriptions_status_check',
  subscriptionOrganizationIndex: 'subscriptions_organization_idx',
  subscriptionRevisionIndex: 'subscriptions_revision_idx',
  subscriptionPeriodEndIndex: 'subscriptions_current_period_end_idx',
  purchaseProductForeignKey: 'purchases_product_fk',
  purchaseRevisionForeignKey: 'purchases_revision_fk',
  purchasePriceForeignKey: 'purchases_price_fk',
  purchaseStatusCheck: 'purchases_status_check',
  purchaseOrganizationIndex: 'purchases_organization_idx',
  purchasePageIndex: 'purchases_organization_created_idx',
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

// Same names as TENANT_SETTINGS of @pilo/database (see the organizations domain).
export const TENANT_SETTING_NAMES = {
  organizationId: 'app.organization_id',
  crossTenant: 'app.cross_tenant',
} as const;
export const CROSS_TENANT_VALUE = 'on';

export const CATALOG_EVENT_WRITER = Symbol('CATALOG_EVENT_WRITER');
