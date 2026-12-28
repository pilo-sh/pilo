import { Button } from '@pilo/ui/components/button';
import { Input } from '@pilo/ui/components/input';
import { PasswordInput } from '@pilo/ui/components/password-input';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { loadConsole, routePath } from '@/app/routes';
import { ROUTES } from '@/app/routes.constants';
import { FormRow } from '@/components/patterns/FormRow';
import { PageFallback } from '@/components/patterns/PageFallback';
import { useI18n } from '@/i18n/i18n';
import { AuthLayout } from '@/pages/auth/AuthLayout';
import { useCountdown } from '@/pages/auth/useCountdown';
import { PlatformError, failureReason } from '@/platform/platform';
import { usePlatformAccount, useSession } from '@/session/session';
import { useCloudSignIn } from './cloud.queries';
import { oauthStateOf, twoFactorStateOf, waitOf } from './cloud.rules';
import { OAuthFailureAlert } from './OAuthFailureAlert';
import { OAuthButtons } from './OAuthButtons';
import { PlatformFailureAlert } from './PlatformFailureAlert';
import { pendingInvitation } from './workspace/pendingInvitation';
import { TwoFactorEndAlert } from './TwoFactorEndAlert';

// Cloud mode's sign-in (ADR-022 § 3): the developer's platform account, by email and password.
// The platform checks them and opens its session; the console then exchanges its one-time token
// for the instance's. A developer without an application yet goes on to create one. Nobody signs
// in to an operated instance with a password of its own (ADR-022 § 8).
export function CloudSignInPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const session = useSession();
  const account = usePlatformAccount().data;
  const signIn = useCloudSignIn();
  const wait = useCountdown();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // A GitHub or Google sign-in that came back without a session (OAuthCallbackPage).
  const { state } = useLocation();
  const oauthError = oauthStateOf(state);
  // A second factor that ended without a session (TwoFactorSignInPage).
  const twoFactorEnd = twoFactorStateOf(state);

  // The session's first load may sign the developer in by itself: no form until it is known.
  // Signed in, the console opens one of their applications, at the page the address asked for.
  if (session.isPending || session.data) return <PageFallback />;
  // Signed in to the platform only: no application yet.
  if (account) return <Navigate to={routePath('newApplication')} replace />;

  const wrong = signIn.error ? failureReason(signIn.error) === 'invalid_credentials' : false;
  const waiting = waitOf(wait.seconds);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (signIn.isPending || wait.seconds > 0) return;
    signIn.mutate(
      { email, password },
      {
        onSuccess: (entered) => {
          // An invitation link opened before the sign-in waits for its answer.
          if (pendingInvitation()) {
            loadConsole(ROUTES.invitation);
            return;
          }
          if (!entered) void navigate(routePath('newApplication'), { replace: true });
        },
        onError: (failure) => {
          // The account's second factor opens the session: the next step asks it.
          if (failureReason(failure) === 'two_factor_required') {
            void navigate(routePath('twoFactorSignIn'));
            return;
          }
          if (failure instanceof PlatformError && failure.retryAfter) {
            wait.start(failure.retryAfter);
          }
        },
      },
    );
  };

  return (
    <AuthLayout
      title={t('signIn.title')}
      lead={t('cloud.signIn.lead')}
      footer={
        <>
          {t('cloud.signIn.noAccount')}{' '}
          <Link
            to={routePath('signUp')}
            className="font-medium text-foreground underline underline-offset-4"
          >
            {t('cloud.signIn.signUp')}
          </Link>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {oauthError && <OAuthFailureAlert code={oauthError} />}
        {twoFactorEnd && !signIn.error && <TwoFactorEndAlert end={twoFactorEnd} />}
        <OAuthButtons />
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <PlatformFailureAlert
            error={signIn.error}
            seconds={wait.seconds}
            onField={['two_factor_required']}
          />
          <FormRow id="email" label={t('form.email')}>
            <Input
              id="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </FormRow>
          <FormRow id="password" label={t('form.password')}>
            <PasswordInput
              id="password"
              autoComplete="current-password"
              required
              invalid={wrong}
              showLabel={t('form.show')}
              hideLabel={t('form.hide')}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </FormRow>
          <Link
            to={routePath('passwordForgot')}
            className="-mt-2 self-end text-sm text-foreground-secondary underline-offset-4 hover:text-foreground hover:underline focus-ring rounded-control"
          >
            {t('cloud.signIn.forgot')}
          </Link>
          <Button
            type="submit"
            className="mt-1 w-full"
            disabled={signIn.isPending || wait.seconds > 0}
          >
            {wait.seconds > 0
              ? t(`signIn.limited.button.${waiting.unit}`, { count: waiting.count })
              : t('signIn.submit')}
          </Button>
        </form>
      </div>
    </AuthLayout>
  );
}
