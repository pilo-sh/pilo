export const PROJECTS_CONSTRAINTS = {
  visibilityCheck: 'projects_visibility_check',
  organizationIndex: 'projects_organization_updated_idx',
  memberProjectForeignKey: 'project_members_project_fk',
  // Declared in migration 0009 only (roles belong to the organizations domain): an assigned
  // project role cannot be deleted.
  memberRoleForeignKey: 'project_members_role_fk',
  uniqueMember: 'project_members_project_account_unique',
  memberAccountIndex: 'project_members_account_idx',
  memberPageIndex: 'project_members_project_created_idx',
  pinPrimaryKey: 'project_pins_pk',
  pinProjectForeignKey: 'project_pins_project_fk',
  singleSettingsRowCheck: 'project_settings_single_row_check',
  invitationProjectForeignKey: 'project_invitations_project_fk',
  uniqueInvitationTokenHash: 'project_invitations_token_hash_unique',
  uniquePendingInvitation: 'project_invitations_pending_email_unique',
  invitationEmailIndex: 'project_invitations_email_idx',
  invitationPageIndex: 'project_invitations_pending_created_idx',
  invitationStatusCheck: 'project_invitations_status_check',
  accessRequestProjectForeignKey: 'project_access_requests_project_fk',
  uniquePendingAccessRequest: 'project_access_requests_pending_account_unique',
  accessRequestAccountIndex: 'project_access_requests_account_idx',
  accessRequestPageIndex: 'project_access_requests_pending_created_idx',
  accessRequestStatusCheck: 'project_access_requests_status_check',
} as const;

export const PROJECTS_POLICIES = {
  projects: 'projects_tenant_isolation',
  members: 'project_members_tenant_isolation',
  pins: 'project_pins_owner_isolation',
  invitations: 'project_invitations_tenant_isolation',
  accessRequests: 'project_access_requests_tenant_isolation',
} as const;

export const PROJECT_SETTINGS_ROW_ID = 1;

// Same names as TENANT_SETTINGS of @pilo/database (see the organizations domain).
export const TENANT_SETTING_NAMES = {
  organizationId: 'app.organization_id',
  accountId: 'app.account_id',
  projectId: 'app.project_id',
  accountEmail: 'app.account_email',
  tokenHash: 'app.token_hash',
  crossTenant: 'app.cross_tenant',
} as const;
export const CROSS_TENANT_VALUE = 'on';

export const TOKEN_HASH_ALGORITHM = 'sha256';
// 32 random bytes, base64url: 256 bits, a fast hash is enough.
export const TOKEN_BYTES = 32;

// The port through which project events reach the organization's activity (ADR-021).
export const PROJECT_EVENT_WRITER = Symbol('PROJECT_EVENT_WRITER');
