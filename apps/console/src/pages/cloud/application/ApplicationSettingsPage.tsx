import { useState } from 'react';
import { Navigate } from 'react-router';
import { routePath } from '@/app/routes';
import { Page } from '@/components/patterns/Page';
import { useI18n } from '@/i18n/i18n';
import { useConsoleMode } from '@/mode/mode';
import { useApplication } from '@/session/session';
import { useWorkspaceOf } from '../workspace/workspace.queries';
import { canDeleteApplication } from '../workspace/workspace.rules';
import { AccountCard } from '../account/AccountCard';
import { DeleteApplicationDialog } from './DeleteApplicationDialog';
import { Identifier } from './Identifier';

// The open application's own settings in cloud mode (#416), Polar's organization settings: what
// identifies it, then deleting it: its owner's, or its workspace's owners' and admins' (the
// platform refuses a developer anyway, and the dialog says so). A self-hosted instance has its one
// application and nothing to set here.
export function ApplicationSettingsPage() {
  const { t } = useI18n();
  const cloud = useConsoleMode().kind === 'cloud';
  const application = useApplication();
  const [deleting, setDeleting] = useState(false);
  const { workspace } = useWorkspaceOf(application.id, cloud);
  const owner = application.role === 'owner' || canDeleteApplication(workspace?.role);

  if (!cloud) return <Navigate to={routePath('overview')} replace />;

  return (
    <Page
      width="narrow"
      title={t('cloud.application.title')}
      description={t('cloud.application.lead')}
    >
      <div className="flex flex-col gap-6">
        <AccountCard
          title={t('cloud.application.identifiers.title')}
          lead={t('cloud.application.identifiers.lead')}
        >
          <dl className="flex flex-col gap-4">
            <Identifier label={t('cloud.application.identifiers.name')} value={application.name} />
            <Identifier
              label={t('cloud.application.identifiers.slug')}
              hint={t('cloud.application.identifiers.slugHint')}
              value={application.slug}
              copy
            />
            <Identifier label={t('cloud.application.identifiers.id')} value={application.id} copy />
          </dl>
        </AccountCard>
        <AccountCard
          danger
          title={t('cloud.application.danger.title')}
          lead={t(owner ? 'cloud.application.danger.lead' : 'cloud.application.danger.ownerOnly')}
          submit={owner ? t('cloud.application.danger.delete') : undefined}
          onSubmit={() => setDeleting(true)}
        />
      </div>
      {owner && (
        <DeleteApplicationDialog
          application={application}
          open={deleting}
          onOpenChange={setDeleting}
        />
      )}
    </Page>
  );
}
