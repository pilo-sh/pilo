// Constraint names: the repositories map violations to business outcomes through them.
export const ORGANIZATIONS_CONSTRAINTS = {
  uniqueLogoId: 'organization_logos_id_unique',
  logoContentTypeCheck: 'organization_logos_content_type_check',
  logoOrganizationForeignKey: 'organization_logos_organization_fk',
  organizationKindCheck: 'organizations_kind_check',
  organizationTeamNameCheck: 'organizations_team_name_check',
  uniquePersonalOrganization: 'organizations_personal_account_unique',
  uniqueMembership: 'organization_memberships_organization_account_unique',
  membershipAccountIndex: 'organization_memberships_account_idx',
  membershipPageIndex: 'organization_memberships_organization_created_idx',
  membershipRoleForeignKey: 'organization_memberships_role_fk',
  membershipOrganizationForeignKey: 'organization_memberships_organization_fk',
  uniqueRoleKey: 'roles_key_unique',
  uniqueRoleName: 'roles_scope_name_unique',
  roleScopeCheck: 'roles_scope_check',
  singleSettingsRowCheck: 'organization_settings_single_row_check',
  invitationOrganizationForeignKey: 'organization_invitations_organization_fk',
  invitationRoleForeignKey: 'organization_invitations_role_fk',
  uniqueInvitationTokenHash: 'organization_invitations_token_hash_unique',
  uniquePendingInvitation: 'organization_invitations_pending_email_unique',
  invitationEmailIndex: 'organization_invitations_email_idx',
  invitationPageIndex: 'organization_invitations_pending_created_idx',
  invitationStatusCheck: 'organization_invitations_status_check',
  accessRequestOrganizationForeignKey: 'organization_access_requests_organization_fk',
  accessRequestRoleForeignKey: 'organization_access_requests_role_fk',
  uniquePendingAccessRequest: 'organization_access_requests_pending_account_unique',
  accessRequestAccountIndex: 'organization_access_requests_account_idx',
  accessRequestPageIndex: 'organization_access_requests_pending_created_idx',
  accessRequestStatusCheck: 'organization_access_requests_status_check',
  activityOrganizationIndex: 'organization_activity_organization_idx',
  activityOrganizationForeignKey: 'organization_activity_organization_fk',
  activityCategoryCheck: 'organization_activity_category_check',
} as const;

export const ORGANIZATION_SETTINGS_ROW_ID = 1;

// Row level security policies (docs/ARCHITECTURE.md → Multi-tenancy).
export const ORGANIZATIONS_POLICIES = {
  organizations: 'organizations_tenant_isolation',
  memberships: 'organization_memberships_tenant_isolation',
  invitations: 'organization_invitations_tenant_isolation',
  accessRequests: 'organization_access_requests_tenant_isolation',
  activity: 'organization_activity_tenant_isolation',
} as const;

// Same names as TENANT_SETTINGS of @pilo/database (set by withTenantContext):
// drizzle-kit loads schemas without the workspace's source condition, so they cannot be
// imported here. The row level security integration test covers the pairing.
export const TENANT_SETTING_NAMES = {
  organizationId: 'app.organization_id',
  accountId: 'app.account_id',
  accountEmail: 'app.account_email',
  tokenHash: 'app.token_hash',
  crossTenant: 'app.cross_tenant',
  presentedLogoId: 'app.organization_logo_id',
} as const;
export const CROSS_TENANT_VALUE = 'on';

export const TOKEN_HASH_ALGORITHM = 'sha256';
// 32 random bytes, base64url: 256 bits, a fast hash is enough.
export const TOKEN_BYTES = 32;

// Port implemented by apps/api with the webhooks domain's outbox (ADR-018 § 3).
export const ORGANIZATION_EVENT_WRITER = Symbol('ORGANIZATION_EVENT_WRITER');
// The types a stored logo may have: @pilo/images's, written here since drizzle-kit reads the
// schema without the workspace packages. The check constraint holds them (migration 0090).
export const STORED_LOGO_CONTENT_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
