import { Page } from '@/components/patterns/Page';
import { QueryState } from '@/components/patterns/QueryState';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { InvitationSettingsCard } from './InvitationSettingsCard';
import { OrganizationKindsCard } from './OrganizationKindsCard';
import { useOrganizationSettings, useProjectSettings } from './organizations.queries';

// How the customer's customers group their work and invite others: the kinds of organization and
// the first visit, then invitations and access requests of organizations and of projects. Each
// card saves its own settings; a read-only admin sees them.
export function OrganizationSettingsPage() {
  const { t } = useI18n();
  const editable = useCan('write');
  const organization = useOrganizationSettings();
  const project = useProjectSettings();

  return (
    <Page title={t('organizations.title')} description={t('organizations.lead')}>
      <div className="flex max-w-3xl flex-col gap-6">
        <QueryState query={organization}>
          {(settings) => (
            <>
              <OrganizationKindsCard settings={settings} editable={editable} />
              <InvitationSettingsCard
                scope="organization"
                settings={settings}
                editable={editable}
              />
            </>
          )}
        </QueryState>
        <QueryState query={project}>
          {(settings) => (
            <InvitationSettingsCard scope="project" settings={settings} editable={editable} />
          )}
        </QueryState>
      </div>
    </Page>
  );
}
