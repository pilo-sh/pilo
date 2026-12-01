import { Button } from '@shadcnstack/react/components/button';
import type { FormEvent } from 'react';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { useI18n } from '@/i18n/i18n';
import { FirstVisitCard } from './FirstVisitCard';
import { InvitationSettingsCard } from './InvitationSettingsCard';
import { OrganizationKindsCard } from './OrganizationKindsCard';
import { useOrganizationsForm } from './organizations.form';
import type { OrganizationSettings, ProjectSettings } from './organizations.types';

// The four cards of the page and its one Save. A failed side says which settings were not saved.
export function OrganizationSettingsForm({
  organization,
  project,
  editable,
}: {
  organization: OrganizationSettings;
  project: ProjectSettings;
  editable: boolean;
}) {
  const { t } = useI18n();
  const form = useOrganizationsForm(organization, project);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (editable && !form.pending && form.dirty) form.submit();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <OrganizationKindsCard
        form={form.organization}
        onToggle={form.toggleKind}
        refused={form.problems.noKind}
        editable={editable}
      />
      <FirstVisitCard
        form={form.organization}
        onChange={form.changeOrganization}
        nameRefused={form.problems.name}
        editable={editable}
      />
      <InvitationSettingsCard
        scope="organization"
        form={form.organization}
        onChange={form.changeOrganization}
        refused={(key) => form.problems.url('organization', key)}
        editable={editable}
      />
      <InvitationSettingsCard
        scope="project"
        form={form.project}
        onChange={form.changeProject}
        refused={(key) => form.problems.url('project', key)}
        editable={editable}
      />
      {editable && (
        <div className="flex flex-col gap-3">
          {(['organization', 'project'] as const).map(
            (scope) =>
              form.errors[scope] && (
                <div key={scope} className="flex flex-col gap-1.5">
                  <p className="text-sm font-medium">{t(`organizations.saveFailed.${scope}`)}</p>
                  <ErrorAlert error={form.errors[scope]} />
                </div>
              ),
          )}
          {/* The page's one Save stays in reach under the four cards. */}
          <div className="sticky bottom-0 -mx-1 flex items-center justify-end gap-3 border-t border-border bg-background/95 px-1 py-3 backdrop-blur-sm">
            {form.dirty && (
              <span className="mr-auto text-[13px] text-foreground-secondary" role="status">
                {t('organizations.unsaved')}
              </span>
            )}
            {form.saved && !form.dirty && (
              <span className="text-sm text-foreground-secondary" role="status">
                {t('patterns.saved')}
              </span>
            )}
            <Button type="submit" size="sm" disabled={form.pending || !form.dirty}>
              {form.pending ? t('patterns.saving') : t('patterns.save')}
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}
