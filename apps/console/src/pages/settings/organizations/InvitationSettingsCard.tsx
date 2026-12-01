import { Checkbox } from '@shadcnstack/react/components/checkbox';
import { Label } from '@shadcnstack/react/components/label';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
import {
  ACCESS_REQUEST_RULE,
  INVITATION_RULE,
  PROJECT_ACCESS_REQUEST_RULE,
  PROJECT_VISIBILITIES,
} from './organizations.constants';
import { useSaveOrganizationSettings, useSaveProjectSettings } from './organizations.queries';
import { urlRefused } from './organizations.rules';
import type {
  OrganizationSettings,
  ProjectSettings,
  ProjectVisibility,
  UrlField,
  UrlKey,
} from './organizations.types';
import { UrlTemplateRow } from './UrlTemplateRow';

// The invitations and access requests of an organization or of a project: the pages of the
// customer's front their emails link to, and whether an invitation lets a person off the waitlist.
// A project also has the visibility of new projects.
export function InvitationSettingsCard({
  scope,
  settings,
  editable,
}: {
  scope: 'organization' | 'project';
  settings: OrganizationSettings | ProjectSettings;
  editable: boolean;
}) {
  const { t } = useI18n();
  const saveOrganization = useSaveOrganizationSettings();
  const saveProject = useSaveProjectSettings();
  const save = scope === 'organization' ? saveOrganization : saveProject;
  const fields: UrlField<UrlKey>[] = [
    { key: 'invitationUrlTemplate', words: 'invitation', rule: INVITATION_RULE },
    scope === 'organization'
      ? { key: 'accessRequestUrlTemplate', words: 'accessRequest', rule: ACCESS_REQUEST_RULE }
      : {
          key: 'accessRequestUrlTemplate',
          words: 'projectAccessRequest',
          rule: PROJECT_ACCESS_REQUEST_RULE,
        },
  ];
  const storedVisibility = 'defaultVisibility' in settings ? settings.defaultVisibility : undefined;

  const [urls, setUrls] = useState<Record<UrlKey, string>>({
    invitationUrlTemplate: settings.invitationUrlTemplate ?? '',
    accessRequestUrlTemplate: settings.accessRequestUrlTemplate ?? '',
  });
  const [grants, setGrants] = useState(settings.invitationsGrantAccess);
  const [visibility, setVisibility] = useState<ProjectVisibility | undefined>(storedVisibility);
  const [tried, setTried] = useState(false);
  const [saved, setSaved] = useState(false);

  const refusedByApi = invalidFields(save.error);
  const refused = (field: UrlField<UrlKey>) =>
    (tried && urlRefused(urls[field.key], field.rule)) || refusedByApi.includes(field.key);
  const dirty =
    fields.some((field) => urls[field.key].trim() !== (settings[field.key] ?? '')) ||
    grants !== settings.invitationsGrantAccess ||
    visibility !== storedVisibility;

  const submit = () => {
    setTried(true);
    if (fields.some((field) => urlRefused(urls[field.key], field.rule))) return;
    const input = {
      invitationUrlTemplate: urls.invitationUrlTemplate.trim() || null,
      accessRequestUrlTemplate: urls.accessRequestUrlTemplate.trim() || null,
      invitationsGrantAccess: grants,
    };
    const done = { onSuccess: () => setSaved(true) };
    if (scope === 'organization') saveOrganization.mutate(input, done);
    else
      saveProject.mutate(
        { ...input, ...(visibility ? { defaultVisibility: visibility } : {}) },
        done,
      );
  };

  return (
    <SettingsCard
      title={t(`organizations.${scope}.title`)}
      description={t(`organizations.${scope}.lead`)}
      {...(editable
        ? { onSubmit: submit, dirty, pending: save.isPending, error: save.error, saved }
        : {})}
    >
      {visibility && (
        <FormRow
          id="project-visibility"
          label={t('organizations.project.visibility')}
          description={t('organizations.project.visibilityHint')}
        >
          <NativeSelect
            id="project-visibility"
            value={visibility}
            disabled={!editable}
            onChange={(event) => {
              setVisibility(event.target.value as ProjectVisibility);
              setSaved(false);
            }}
            className="w-full sm:w-80 [&>select]:w-full"
          >
            {PROJECT_VISIBILITIES.map((one) => (
              <NativeSelectOption key={one} value={one}>
                {t(`organizations.project.visibilities.${one}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormRow>
      )}
      {fields.map((field) => (
        <UrlTemplateRow
          key={field.key}
          id={`${scope}-${field.key}`}
          field={field}
          value={urls[field.key]}
          onChange={(value) => {
            setUrls({ ...urls, [field.key]: value });
            setSaved(false);
          }}
          invalid={refused(field)}
          readOnly={!editable}
        />
      ))}
      <div className="flex items-center gap-2">
        <Checkbox
          id={`${scope}-grants`}
          checked={grants}
          disabled={!editable}
          onCheckedChange={(on) => {
            setGrants(on);
            setSaved(false);
          }}
        />
        <Label htmlFor={`${scope}-grants`}>{t('organizations.waitlist')}</Label>
      </div>
    </SettingsCard>
  );
}
