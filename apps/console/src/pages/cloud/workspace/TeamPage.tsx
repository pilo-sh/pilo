import { Button } from '@pilo/ui/components/button';
import { Navigate } from 'react-router';
import { routePath } from '@/app/routes';
import { Page } from '@/components/patterns/Page';
import { PageFallback } from '@/components/patterns/PageFallback';
import { useI18n } from '@/i18n/i18n';
import { useConsoleMode } from '@/mode/mode';
import { useApplication } from '@/session/session';
import { PlatformFailureAlert } from '../PlatformFailureAlert';
import { InvitationsCard } from './InvitationsCard';
import { MembersCard } from './MembersCard';
import { ReceivedInvitationsCard } from './ReceivedInvitationsCard';
import { useWorkspaceOf } from './workspace.queries';
import { canInvite } from './workspace.rules';

// The team of the open application's workspace in cloud mode (Polar's members): who belongs to
// it and with what role, the invitations waiting, and those the developer received. The
// platform decides who may do what; the page offers only what the developer's role allows.
export function TeamPage() {
  const { t } = useI18n();
  const cloud = useConsoleMode().kind === 'cloud';
  const application = useApplication();
  const { workspace, isPending, error, refetch } = useWorkspaceOf(application.id);

  if (!cloud) return <Navigate to={routePath('overview')} replace />;
  if (isPending) return <PageFallback />;

  return (
    <Page
      width="narrow"
      title={t('cloud.workspace.team.title')}
      description={
        workspace
          ? t('cloud.workspace.team.lead', { name: workspace.name })
          : t('cloud.workspace.team.leadUnknown')
      }
    >
      <div className="flex flex-col gap-6">
        <ReceivedInvitationsCard />
        {error || !workspace ? (
          <div className="flex flex-col gap-3">
            <PlatformFailureAlert error={error ?? new Error('not_found')} />
            <Button variant="outline" className="self-start" onClick={refetch}>
              {t('patterns.retry')}
            </Button>
          </div>
        ) : (
          <>
            <MembersCard workspace={workspace} />
            {canInvite(workspace.role) && <InvitationsCard workspace={workspace} />}
          </>
        )}
      </div>
    </Page>
  );
}
