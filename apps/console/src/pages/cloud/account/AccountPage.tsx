import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { CircleAlert } from 'lucide-react';
import { Navigate } from 'react-router';
import { routePath } from '@/app/routes';
import { Page } from '@/components/patterns/Page';
import { PageFallback } from '@/components/patterns/PageFallback';
import { useI18n } from '@/i18n/i18n';
import { useConsoleMode } from '@/mode/mode';
import { signOut, usePlatformAccount } from '@/session/session';
import { PlatformFailureAlert } from '../PlatformFailureAlert';
import { DeleteAccountCard } from './DeleteAccountCard';
import { EmailCard } from './EmailCard';
import { PasswordCard } from './PasswordCard';
import { ProfileCard } from './ProfileCard';

// The developer's own account in cloud mode (#402), reached from the avatar: their profile, their
// email, their password, and deleting the account last. All of it is the platform's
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
        // The platform's session ended while the instance's stays open.
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>{t('cloud.account.expired.title')}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            {t('cloud.account.expired.hint')}
            <Button size="sm" variant="outline" onClick={() => void signOut()}>
              {t('cloud.account.expired.action')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <div className="flex flex-col gap-6">
          <ProfileCard account={account.data} />
          <EmailCard account={account.data} />
          <PasswordCard />
          <DeleteAccountCard account={account.data} />
        </div>
      )}
    </Page>
  );
}
