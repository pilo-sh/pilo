import { useState } from 'react';
import { invalidFields } from '@/lib/errors';
import { ORGANIZATION_NAME_MAX_LENGTH, URL_FIELDS } from './organizations.constants';
import { useSaveOrganizationSettings, useSaveProjectSettings } from './organizations.queries';
import { firstVisitAllowed, firstVisitOf, urlRefused } from './organizations.rules';
import type {
  InvitationForm,
  OrganizationForm,
  OrganizationKind,
  OrganizationSettings,
  ProjectForm,
  ProjectSettings,
  SettingsScope,
  UrlKey,
} from './organizations.types';

function invitationForm(settings: OrganizationSettings | ProjectSettings): InvitationForm {
  return {
    urls: {
      invitationUrlTemplate: settings.invitationUrlTemplate ?? '',
      accessRequestUrlTemplate: settings.accessRequestUrlTemplate ?? '',
    },
    grants: settings.invitationsGrantAccess,
  };
}

function invitationChanged(
  form: InvitationForm,
  settings: OrganizationSettings | ProjectSettings,
): boolean {
  return (
    (Object.keys(form.urls) as UrlKey[]).some(
      (key) => form.urls[key].trim() !== (settings[key] ?? ''),
    ) || form.grants !== settings.invitationsGrantAccess
  );
}

function invitationInput(form: InvitationForm) {
  return {
    invitationUrlTemplate: form.urls.invitationUrlTemplate.trim() || null,
    accessRequestUrlTemplate: form.urls.accessRequestUrlTemplate.trim() || null,
    invitationsGrantAccess: form.grants,
  };
}

// The organization and project settings edited together, as the design has one Save for the page:
// each side is sent with its own PUT, only when it changed. A kind turned off closes the first
// visit that needs it; nothing is sent while a field would be refused.
export function useOrganizationsForm(organization: OrganizationSettings, project: ProjectSettings) {
  const saveOrganization = useSaveOrganizationSettings();
  const saveProject = useSaveProjectSettings();
  const [org, setOrg] = useState<OrganizationForm>(() => ({
    ...invitationForm(organization),
    team: organization.teamOrganizationsEnabled,
    personal: organization.personalOrganizationEnabled,
    visit: firstVisitOf(organization),
    name: organization.defaultOrganizationName,
  }));
  const [proj, setProj] = useState<ProjectForm>(() => ({
    ...invitationForm(project),
    visibility: project.defaultVisibility,
  }));
  const [tried, setTried] = useState(false);
  const [saved, setSaved] = useState(false);

  const noKind = !org.team && !org.personal;
  const name = org.name.trim();
  const nameRefused = org.visit === 'team' && (!name || name.length > ORGANIZATION_NAME_MAX_LENGTH);
  const urlProblem = (scope: SettingsScope, key: UrlKey) => {
    const form = scope === 'organization' ? org : proj;
    const field = URL_FIELDS[scope].find((one) => one.key === key);
    return Boolean(field && urlRefused(form.urls[key], field.rule));
  };
  const anyUrlProblem = (['organization', 'project'] as const).some((scope) =>
    URL_FIELDS[scope].some((field) => urlProblem(scope, field.key)),
  );

  const organizationDirty =
    org.team !== organization.teamOrganizationsEnabled ||
    org.personal !== organization.personalOrganizationEnabled ||
    org.visit !== firstVisitOf(organization) ||
    name !== organization.defaultOrganizationName ||
    invitationChanged(org, organization);
  const projectDirty =
    proj.visibility !== project.defaultVisibility || invitationChanged(proj, project);

  const changeOrganization = (next: Partial<OrganizationForm>) => {
    setOrg((current) => ({ ...current, ...next }));
    setSaved(false);
  };
  const changeProject = (next: Partial<ProjectForm>) => {
    setProj((current) => ({ ...current, ...next }));
    setSaved(false);
  };
  const toggleKind = (kind: OrganizationKind, on: boolean) => {
    const kinds = { team: org.team, personal: org.personal, [kind]: on };
    changeOrganization({
      [kind]: on,
      ...(firstVisitAllowed(org.visit, kinds) ? {} : { visit: 'nothing' as const }),
    });
  };

  const submit = () => {
    setTried(true);
    if (noKind || nameRefused || anyUrlProblem) return;
    saveOrganization.reset();
    saveProject.reset();
    const calls: Promise<unknown>[] = [];
    if (organizationDirty)
      calls.push(
        saveOrganization.mutateAsync({
          teamOrganizationsEnabled: org.team,
          personalOrganizationEnabled: org.personal,
          autoCreateOrganization: org.visit === 'team',
          ensurePersonalOrganization: org.visit === 'personal',
          // Hidden unless a team organization is created: sent only when the API takes it.
          ...(name && name.length <= ORGANIZATION_NAME_MAX_LENGTH
            ? { defaultOrganizationName: name }
            : {}),
          ...invitationInput(org),
        }),
      );
    if (projectDirty)
      calls.push(
        saveProject.mutateAsync({ ...invitationInput(proj), defaultVisibility: proj.visibility }),
      );
    void Promise.allSettled(calls).then((results) =>
      setSaved(results.every((result) => result.status === 'fulfilled')),
    );
  };

  return {
    organization: org,
    project: proj,
    changeOrganization,
    changeProject,
    toggleKind,
    problems: {
      noKind: tried && noKind,
      name: tried && nameRefused,
      url: (scope: SettingsScope, key: UrlKey) =>
        (tried && urlProblem(scope, key)) ||
        invalidFields(
          scope === 'organization' ? saveOrganization.error : saveProject.error,
        ).includes(key),
    },
    errors: { organization: saveOrganization.error, project: saveProject.error },
    dirty: organizationDirty || projectDirty,
    pending: saveOrganization.isPending || saveProject.isPending,
    saved,
    submit,
  };
}
