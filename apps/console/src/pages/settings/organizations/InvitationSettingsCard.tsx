import { Checkbox } from '@shadcnstack/react/components/checkbox';
import { Label } from '@shadcnstack/react/components/label';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { FormRow } from '@/components/patterns/FormRow';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { useI18n } from '@/i18n/i18n';
import { PROJECT_VISIBILITIES, URL_FIELDS } from './organizations.constants';
import type {
  InvitationForm,
  ProjectForm,
  ProjectVisibility,
  SettingsScope,
  UrlKey,
} from './organizations.types';
import { UrlTemplateRow } from './UrlTemplateRow';

// The invitations and access requests of an organization or of a project: the pages of the
// customer's front their emails link to, and whether an invitation lets a person off the waitlist.
// A project also has the visibility of new projects.
export function InvitationSettingsCard({
  scope,
  form,
  onChange,
  refused,
  editable,
}: {
  scope: SettingsScope;
  form: InvitationForm | ProjectForm;
  onChange: (next: Partial<ProjectForm>) => void;
  refused: (key: UrlKey) => boolean;
  editable: boolean;
}) {
  const { t } = useI18n();
  const visibility = 'visibility' in form ? form.visibility : undefined;

  return (
    <SettingsCard
      title={t(`organizations.${scope}.title`)}
      description={t(`organizations.${scope}.lead`)}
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
            onChange={(event) => onChange({ visibility: event.target.value as ProjectVisibility })}
            className="w-full [&>select]:w-full"
          >
            {PROJECT_VISIBILITIES.map((one) => (
              <NativeSelectOption key={one} value={one}>
                {t(`organizations.project.visibilities.${one}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormRow>
      )}
      {URL_FIELDS[scope].map((field) => (
        <UrlTemplateRow
          key={field.key}
          id={`${scope}-${field.key}`}
          field={field}
          value={form.urls[field.key]}
          onChange={(value) => onChange({ urls: { ...form.urls, [field.key]: value } })}
          invalid={refused(field.key)}
          readOnly={!editable}
        />
      ))}
      <div className="flex items-center gap-2">
        <Checkbox
          id={`${scope}-grants`}
          checked={form.grants}
          disabled={!editable}
          onCheckedChange={(on) => onChange({ grants: on })}
        />
        <Label htmlFor={`${scope}-grants`}>{t('organizations.waitlist')}</Label>
      </div>
    </SettingsCard>
  );
}
