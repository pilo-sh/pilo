// Constraint names: the repositories map violations to business outcomes through them.
export const ORGANIZATIONS_CONSTRAINTS = {
  uniqueMembership: 'organization_memberships_organization_account_unique',
  membershipAccountIndex: 'organization_memberships_account_idx',
  membershipRoleForeignKey: 'organization_memberships_role_fk',
  membershipOrganizationForeignKey: 'organization_memberships_organization_fk',
  uniqueRoleKey: 'roles_key_unique',
  uniqueRoleName: 'roles_scope_name_unique',
  roleScopeCheck: 'roles_scope_check',
  singleSettingsRowCheck: 'organization_settings_single_row_check',
} as const;

export const ORGANIZATION_SETTINGS_ROW_ID = 1;

// Row level security policies (docs/ARCHITECTURE.md → Multi-tenancy).
export const ORGANIZATIONS_POLICIES = {
  organizations: 'organizations_tenant_isolation',
  memberships: 'organization_memberships_tenant_isolation',
} as const;

// Same names as TENANT_SETTINGS of @pilo-platform/database (set by withTenantContext):
// drizzle-kit loads schemas without the workspace's source condition, so they cannot be
// imported here. The row level security integration test covers the pairing.
export const TENANT_SETTING_NAMES = {
  organizationId: 'app.organization_id',
  accountId: 'app.account_id',
} as const;
