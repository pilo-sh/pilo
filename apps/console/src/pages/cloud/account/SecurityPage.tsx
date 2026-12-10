import { Navigate } from 'react-router';
import { routePath } from '@/app/routes';
import { Page } from '@/components/patterns/Page';
import { PageFallback } from '@/components/patterns/PageFallback';
import { useI18n } from '@/i18n/i18n';
import { useConsoleMode } from '@/mode/mode';
import { usePlatformAccount } from '@/session/session';
import { PlatformFailureAlert } from '../PlatformFailureAlert';
import { EmailCard } from './EmailCard';
import { ExpiredSession } from './ExpiredSession';
import { PasswordCard } from './PasswordCard';
import { SignInMethodsCard } from './SignInMethodsCard';
import { TwoFactorCard } from './TwoFactorCard';

// How the developer signs in, in cloud mode (#416, #430), Polar's Security: their sign-in methods
// (GitHub, Google, the password), the second factor, their email, their password. A self-hosted
// admin's is their password.
export function SecurityPage() {
  const { t } = useI18n();
  const cloud = useConsoleMode().kind === 'cloud';
  const account = usePlatformAccount();

  if (!cloud) return <Navigate to={routePath('accountPassword')} replace />;
  if (account.isPending) return <PageFallback />;

  return (
    <Page
      width="narrow"
      title={t('cloud.account.security.title')}
      description={t('cloud.account.security.lead')}
    >
      {account.isError ? (
        <PlatformFailureAlert error={account.error} />
      ) : !account.data ? (
        <ExpiredSession />
      ) : (
        <div className="flex flex-col gap-6">
          <SignInMethodsCard account={account.data} />
          <TwoFactorCard account={account.data} />
          <EmailCard account={account.data} />
          <PasswordCard />
        </div>
      )}
    </Page>
  );
}
