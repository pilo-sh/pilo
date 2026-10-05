export const PROJECTS_CONSTRAINTS = {
  visibilityCheck: 'projects_visibility_check',
  organizationIndex: 'projects_organization_updated_idx',
  memberProjectForeignKey: 'project_members_project_fk',
  // Declared in migration 0009 only (roles belong to the organizations domain): an assigned
  // project role cannot be deleted.
  memberRoleForeignKey: 'project_members_role_fk',
  uniqueMember: 'project_members_project_account_unique',
  memberAccountIndex: 'project_members_account_idx',
  pinPrimaryKey: 'project_pins_pk',
  pinProjectForeignKey: 'project_pins_project_fk',
  singleSettingsRowCheck: 'project_settings_single_row_check',
} as const;

export const PROJECTS_POLICIES = {
  projects: 'projects_tenant_isolation',
  members: 'project_members_tenant_isolation',
  pins: 'project_pins_owner_isolation',
} as const;

export const PROJECT_SETTINGS_ROW_ID = 1;

// Same names as TENANT_SETTINGS of @pilo-platform/database (see the organizations domain).
export const TENANT_SETTING_NAMES = {
  organizationId: 'app.organization_id',
  accountId: 'app.account_id',
  projectId: 'app.project_id',
} as const;
