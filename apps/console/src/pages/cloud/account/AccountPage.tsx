import { Navigate } from 'react-router';
import { routePath } from '@/app/routes';
import { Page } from '@/components/patterns/Page';
import { PageFallback } from '@/components/patterns/PageFallback';
import { useI18n } from '@/i18n/i18n';
import { useConsoleMode } from '@/mode/mode';
import { usePlatformAccount } from '@/session/session';
import { PlatformFailureAlert } from '../PlatformFailureAlert';
import { DeleteAccountCard } from './DeleteAccountCard';
import { ProfileCard } from './ProfileCard';
import { ExpiredSession } from './ExpiredSession';

// The developer's profile in cloud mode (#402, #416), reached from the avatar: their name, and
// deleting the account last; how they sign in is under Security (Polar). All of it is the platform's
// (docs/CONSOLE_PLATFORM.md); the instance holds none of it. A self-hosted admin's account is
// their password, in the settings.
export function AccountPage() {
  const { t } = useI18n();
  const cloud = useConsoleMode().kind === 'cloud';
  const account = usePlatformAccount();

  if (!cloud) return <Navigate to={routePath('accountPassword')} replace />;
  if (account.isPending) return <PageFallback />;

  return (
    <Page width="narrow" title={t('cloud.account.title')} description={t('cloud.account.lead')}>
      {account.isError ? (
        <PlatformFailureAlert error={account.error} />
      ) : !account.data ? (
        <ExpiredSession />
      ) : (
        <div className="flex flex-col gap-6">
          <ProfileCard account={account.data} />
          <DeleteAccountCard account={account.data} />
        </div>
      )}
    </Page>
  );
}
