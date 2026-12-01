import type {
  FirstVisit,
  OrganizationKind,
  ProjectVisibility,
  SettingsScope,
  UrlField,
  UrlKey,
  UrlTemplateRule,
} from './organizations.types';

export const ORGANIZATION_SETTINGS_API = '/v1/admin/organizations/settings';
export const PROJECT_SETTINGS_API = '/v1/admin/projects/settings';
export const ORGANIZATION_SETTINGS_KEY = ['settings', 'organization-settings'] as const;
export const PROJECT_SETTINGS_KEY = ['settings', 'project-settings'] as const;

export const FIRST_VISITS: readonly FirstVisit[] = ['nothing', 'team', 'personal'];
export const ORGANIZATION_KINDS: readonly OrganizationKind[] = ['team', 'personal'];
export const PROJECT_VISIBILITIES: readonly ProjectVisibility[] = ['organization', 'restricted'];

// The organization and project rules (libs/domains/organizations and projects, *.constants.ts).
export const ORGANIZATION_NAME_MAX_LENGTH = 100;
export const URL_TEMPLATE_MAX_LENGTH = 500;

// The placeholders a field's hint names.
export const PLACEHOLDERS = {
  firstName: '{firstName}',
  token: '{token}',
  organizationId: '{organizationId}',
  projectId: '{projectId}',
  requestId: '{requestId}',
} as const;

// The addresses' placeholders (libs/domains/organizations and projects, *-settings.ts).
export const INVITATION_RULE: UrlTemplateRule = {
  required: [PLACEHOLDERS.token],
  allowed: [PLACEHOLDERS.token],
};
export const ACCESS_REQUEST_RULE: UrlTemplateRule = {
  required: [],
  allowed: [PLACEHOLDERS.organizationId, PLACEHOLDERS.requestId],
};
export const PROJECT_ACCESS_REQUEST_RULE: UrlTemplateRule = {
  required: [],
  allowed: [PLACEHOLDERS.projectId, PLACEHOLDERS.requestId],
};

// The address fields of each scope's invitations.
export const URL_FIELDS: Readonly<Record<SettingsScope, readonly UrlField<UrlKey>[]>> = {
  organization: [
    { key: 'invitationUrlTemplate', words: 'invitation', rule: INVITATION_RULE },
    { key: 'accessRequestUrlTemplate', words: 'accessRequest', rule: ACCESS_REQUEST_RULE },
  ],
  project: [
    { key: 'invitationUrlTemplate', words: 'invitation', rule: INVITATION_RULE },
    {
      key: 'accessRequestUrlTemplate',
      words: 'projectAccessRequest',
      rule: PROJECT_ACCESS_REQUEST_RULE,
    },
  ],
};
