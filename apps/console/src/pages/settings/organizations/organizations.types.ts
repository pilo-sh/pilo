// The instance's organization settings, as GET /v1/admin/organizations/settings answers.
export interface OrganizationSettings {
  autoCreateOrganization: boolean;
  defaultOrganizationName: string;
  invitationUrlTemplate: string | null;
  accessRequestUrlTemplate: string | null;
  invitationsGrantAccess: boolean;
  personalOrganizationEnabled: boolean;
  ensurePersonalOrganization: boolean;
  teamOrganizationsEnabled: boolean;
  updatedAt: string | null;
}

// The instance's project settings, as GET /v1/admin/projects/settings answers.
export type ProjectVisibility = 'organization' | 'restricted';
export interface ProjectSettings {
  defaultVisibility: ProjectVisibility;
  invitationUrlTemplate: string | null;
  accessRequestUrlTemplate: string | null;
  invitationsGrantAccess: boolean;
  updatedAt: string | null;
}

// Both PUTs keep the settings left out.
export type OrganizationSettingsInput = Partial<Omit<OrganizationSettings, 'updatedAt'>>;
export type ProjectSettingsInput = Partial<Omit<ProjectSettings, 'updatedAt'>>;

// At a person's first visit: nothing, create a team organization, keep a personal one.
export type FirstVisit = 'nothing' | 'team' | 'personal';
export type OrganizationKind = 'team' | 'personal';

// The placeholders an address must and may hold, each once.
export interface UrlTemplateRule {
  required: readonly string[];
  allowed: readonly string[];
}

// An address field of a card: its form key, its words (organizations.urls.<words>) and its rule.
export interface UrlField<Key extends string> {
  key: Key;
  words: 'invitation' | 'accessRequest' | 'projectAccessRequest';
  rule: UrlTemplateRule;
}

// The two addresses an organization or a project has.
export type UrlKey = 'invitationUrlTemplate' | 'accessRequestUrlTemplate';

// The addresses and the waitlist rule of an organization's or a project's invitations, as typed.
export interface InvitationForm {
  urls: Record<UrlKey, string>;
  grants: boolean;
}

// The organization settings as typed on the page, saved with one PUT.
export interface OrganizationForm extends InvitationForm {
  team: boolean;
  personal: boolean;
  visit: FirstVisit;
  name: string;
}

// The project settings as typed on the page, saved with the other PUT.
export interface ProjectForm extends InvitationForm {
  visibility: ProjectVisibility;
}

export type SettingsScope = 'organization' | 'project';
