export const USAGE_CONSTRAINTS = {
  uniqueEventSource: 'usage_events_source_external_id_unique',
  eventOrganizationIndex: 'usage_events_organization_occurred_idx',
  aggregatePrimaryKey: 'usage_daily_aggregates_pk',
  uniqueGrantAllocation: 'credit_grants_allocation_unique',
  grantOrganizationIndex: 'credit_grants_organization_idx',
  ledgerOrganizationIndex: 'credit_ledger_organization_created_idx',
  singleSettingsRowCheck: 'usage_settings_single_row_check',
  credentialSourceIndex: 'usage_source_credentials_source_idx',
  uniqueReservationKey: 'credit_reservations_source_key_unique',
  reservationOrganizationIndex: 'credit_reservations_organization_status_idx',
} as const;

export const USAGE_POLICIES = {
  events: 'usage_events_tenant_isolation',
  aggregates: 'usage_daily_aggregates_tenant_isolation',
  // Admin views of the instance read every organization's aggregates, never write them.
  aggregatesCrossTenantRead: 'usage_daily_aggregates_cross_tenant_read',
  accounts: 'usage_accounts_tenant_isolation',
  grants: 'credit_grants_tenant_isolation',
  ledger: 'credit_ledger_tenant_isolation',
  reservations: 'credit_reservations_tenant_isolation',
} as const;

export const USAGE_SETTINGS_ROW_ID = 1;
export const PAYLOAD_HASH_ALGORITHM = 'sha256';
// Aggregates key events without a project with an empty project.
export const NO_PROJECT = '';

// Same names as TENANT_SETTINGS of @pilo/database (see the organizations domain).
export const TENANT_SETTING_NAMES = {
  organizationId: 'app.organization_id',
  crossTenant: 'app.cross_tenant',
} as const;
export const CROSS_TENANT_VALUE = 'on';

// The port through which credit grants reach the organization's activity (ADR-021).
export const USAGE_EVENT_WRITER = Symbol('USAGE_EVENT_WRITER');
