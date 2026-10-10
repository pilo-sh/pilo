export const DATA_CONSTRAINTS = {
  collectionOwnerCheck: 'app_collections_owner_check',
  collectionPolicyCheck: 'app_collections_policy_check',
  collectionOnePerOwnerCheck: 'app_collections_one_per_owner_check',
  recordIdCollectionUnique: 'app_records_id_collection_unique',
  recordOwnerSlotUnique: 'app_records_collection_owner_slot_unique',
  recordOrganizationIndex: 'app_records_collection_organization_idx',
  recordProjectIndex: 'app_records_collection_project_idx',
  recordProjectOrganizationCheck: 'app_records_project_organization_check',
  recordOwnerSlotCheck: 'app_records_owner_slot_check',
  keyPrimaryKey: 'app_record_keys_pk',
  keyRecordForeignKey: 'app_record_keys_record_fk',
  keyUniqueValue: 'app_record_keys_unique_value',
  keyLookupIndex: 'app_record_keys_lookup_idx',
  keyValueBytesCheck: 'app_record_keys_value_bytes_check',
} as const;

export const DATA_POLICIES = {
  records: 'app_records_tenant_isolation',
  keys: 'app_record_keys_tenant_isolation',
} as const;

// Same names as TENANT_SETTINGS of @pilo-platform/database (see the organizations domain).
export const TENANT_SETTING_NAMES = {
  organizationId: 'app.organization_id',
  crossTenant: 'app.cross_tenant',
} as const;
export const CROSS_TENANT_VALUE = 'on';

// Serializes the creation of collections, so the instance limit holds under concurrency.
export const COLLECTIONS_LOCK_NAME = 'data:collections';
