import {
  FIRST_NAME_PLACEHOLDER,
  ORGANIZATION_ID_PLACEHOLDER,
  ORGANIZATION_NAME_MAX_LENGTH,
  PROJECT_ID_PLACEHOLDER,
  REQUEST_ID_PLACEHOLDER,
  TOKEN_PLACEHOLDER,
  URL_TEMPLATE_MAX_LENGTH,
} from '~/console.constants';
import type {
  FirstVisit,
  OrganizationSettings,
  OrganizationSettingsInput,
  OrganizationsForm,
  ProjectSettings,
  ProjectSettingsInput,
  UrlTemplateRule,
} from '~/console.types';

// The addresses' placeholders (libs/domains/organizations and projects, *-settings.ts).
const INVITATION: UrlTemplateRule = { required: [TOKEN_PLACEHOLDER], allowed: [TOKEN_PLACEHOLDER] };
const ACCESS_REQUEST: UrlTemplateRule = {
  required: [],
  allowed: [ORGANIZATION_ID_PLACEHOLDER, REQUEST_ID_PLACEHOLDER],
};
const PROJECT_ACCESS_REQUEST: UrlTemplateRule = {
  required: [],
  allowed: [PROJECT_ID_PLACEHOLDER, REQUEST_ID_PLACEHOLDER],
};

// Whether the API takes an address (assertUrlTemplate): its required placeholders, at least one
// allowed, none twice, and an absolute http(s) URL once they are filled.
export function isUrlTemplate(template: string, rule: UrlTemplateRule): boolean {
  const counts = rule.allowed.map((placeholder) => template.split(placeholder).length - 1);
  if (
    template.length > URL_TEMPLATE_MAX_LENGTH ||
    counts.some((count) => count > 1) ||
    !counts.some((count) => count > 0) ||
    !rule.required.every((placeholder) => template.includes(placeholder))
  ) {
    return false;
  }
  try {
    const url = new URL(
      rule.allowed.reduce((filled, placeholder) => filled.replace(placeholder, 'x'), template),
    );
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function firstVisit(settings: OrganizationSettings): FirstVisit {
  if (settings.autoCreateOrganization) {
    return 'team';
  }
  return settings.ensurePersonalOrganization ? 'personal' : 'nothing';
}

export function organizationsForm(
  organization: OrganizationSettings,
  project: ProjectSettings,
): OrganizationsForm {
  return {
    teamOrganizationsEnabled: organization.teamOrganizationsEnabled,
    personalOrganizationEnabled: organization.personalOrganizationEnabled,
    firstVisit: firstVisit(organization),
    defaultOrganizationName: organization.defaultOrganizationName,
    invitationUrl: organization.invitationUrlTemplate ?? '',
    accessRequestUrl: organization.accessRequestUrlTemplate ?? '',
    invitationsGrantAccess: organization.invitationsGrantAccess,
    projectVisibility: project.defaultVisibility,
    projectInvitationUrl: project.invitationUrlTemplate ?? '',
    projectAccessRequestUrl: project.accessRequestUrlTemplate ?? '',
    projectInvitationsGrantAccess: project.invitationsGrantAccess,
  };
}

// Whether a first visit choice is open with the kinds of organization turned on.
export const firstVisitAllowed = (visit: FirstVisit, form: OrganizationsForm) =>
  visit === 'nothing' ||
  (visit === 'team' ? form.teamOrganizationsEnabled : form.personalOrganizationEnabled);

const urlProblem = (field: string, value: string, rule: UrlTemplateRule) =>
  value.trim() && !isUrlTemplate(value.trim(), rule) ? [field] : [];

// What the API would refuse, by form field.
export function organizationsProblems(form: OrganizationsForm): string[] {
  const name = form.defaultOrganizationName.trim();
  return [
    ...(form.teamOrganizationsEnabled || form.personalOrganizationEnabled ? [] : ['kinds']),
    ...(firstVisitAllowed(form.firstVisit, form) ? [] : ['firstVisit']),
    ...(name && name.length <= ORGANIZATION_NAME_MAX_LENGTH ? [] : ['defaultOrganizationName']),
    ...urlProblem('invitationUrl', form.invitationUrl, INVITATION),
    ...urlProblem('accessRequestUrl', form.accessRequestUrl, ACCESS_REQUEST),
    ...urlProblem('projectInvitationUrl', form.projectInvitationUrl, INVITATION),
    ...urlProblem('projectAccessRequestUrl', form.projectAccessRequestUrl, PROJECT_ACCESS_REQUEST),
  ];
}

export function organizationsInput(form: OrganizationsForm): {
  organization: OrganizationSettingsInput;
  project: ProjectSettingsInput;
} {
  return {
    organization: {
      teamOrganizationsEnabled: form.teamOrganizationsEnabled,
      personalOrganizationEnabled: form.personalOrganizationEnabled,
      autoCreateOrganization: form.firstVisit === 'team',
      ensurePersonalOrganization: form.firstVisit === 'personal',
      defaultOrganizationName: form.defaultOrganizationName.trim(),
      invitationUrlTemplate: form.invitationUrl.trim() || null,
      accessRequestUrlTemplate: form.accessRequestUrl.trim() || null,
      invitationsGrantAccess: form.invitationsGrantAccess,
    },
    project: {
      defaultVisibility: form.projectVisibility,
      invitationUrlTemplate: form.projectInvitationUrl.trim() || null,
      accessRequestUrlTemplate: form.projectAccessRequestUrl.trim() || null,
      invitationsGrantAccess: form.projectInvitationsGrantAccess,
    },
  };
}

// The placeholders a field's hint names.
export const PLACEHOLDERS = {
  firstName: FIRST_NAME_PLACEHOLDER,
  token: TOKEN_PLACEHOLDER,
  organizationId: ORGANIZATION_ID_PLACEHOLDER,
  projectId: PROJECT_ID_PLACEHOLDER,
  requestId: REQUEST_ID_PLACEHOLDER,
} as const;
