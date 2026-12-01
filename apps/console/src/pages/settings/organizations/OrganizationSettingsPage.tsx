import { Page } from '@/components/patterns/Page';
import { QueryState } from '@/components/patterns/QueryState';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { OrganizationSettingsForm } from './OrganizationSettingsForm';
import { useOrganizationSettings, useProjectSettings } from './organizations.queries';

// How the customer's customers group their work and invite others: the kinds of organization,
// the first visit, then invitations and access requests of organizations and of projects. One
// Save for the page; a read-only admin sees the settings without it.
export function OrganizationSettingsPage() {
  const { t } = useI18n();
  const editable = useCan('write');
  const organization = useOrganizationSettings();
  const project = useProjectSettings();

  return (
    <Page width="narrow" title={t('organizations.title')} description={t('organizations.lead')}>
      <QueryState query={organization}>
        {(organizationSettings) => (
          <QueryState query={project}>
            {(projectSettings) => (
              <OrganizationSettingsForm
                organization={organizationSettings}
                project={projectSettings}
                editable={editable}
              />
            )}
          </QueryState>
        )}
      </QueryState>
    </Page>
  );
}
