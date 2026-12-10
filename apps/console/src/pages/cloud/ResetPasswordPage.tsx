import { Button } from '@shadcnstack/react/components/button';
import { PasswordInput } from '@shadcnstack/react/components/password-input';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { FormRow } from '@/components/patterns/FormRow';
import { PageFallback } from '@/components/patterns/PageFallback';
import { useI18n } from '@/i18n/i18n';
import { AuthLayout } from '@/pages/auth/AuthLayout';
import { useCountdown } from '@/pages/auth/useCountdown';
import { PlatformError, failureReason } from '@/platform/platform';
import { useCompletePasswordReset, useInspectPasswordReset } from './cloud.queries';
import { tokenFromHash, waitOf } from './cloud.rules';
import { PlatformFailureAlert } from './PlatformFailureAlert';

// The page a password reset email links to (#420). The token sits after the `#`, so no request
// and no log carries it: it is read once, then taken out of the address. The platform says first
// whether it still takes it; the new password then opens its session, and the console opens the
// developer's applications as after a sign-in.
export function ResetPasswordPage() {
  const { t } = useI18n();
  const [token] = useState(() => tokenFromHash(window.location.hash));
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    if (hash) window.history.replaceState(window.history.state, '', `${pathname}${search}`);
  }, []);
  const link = useInspectPasswordReset(token);
  const complete = useCompletePasswordReset();
  const wait = useCountdown();
  const [password, setPassword] = useState('');

  if (token && link.isPending) return <PageFallback />;

  const expired =
    !token ||
    (link.error ? failureReason(link.error) === 'invalid_token' : false) ||
    (complete.error ? failureReason(complete.error) === 'invalid_token' : false);
  const refused = complete.error ? failureReason(complete.error) === 'invalid' : false;
  const waiting = waitOf(wait.seconds);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (complete.isPending || complete.isSuccess || wait.seconds > 0 || !password) return;
    complete.mutate(
      { token, newPassword: password },
      {
        onError: (error) => {
          if (error instanceof PlatformError && error.retryAfter) wait.start(error.retryAfter);
        },
      },
    );
  };

  if (expired) {
    return (
      <AuthLayout title={t('cloud.reset.invalidTitle')} lead={t('cloud.reset.invalidLead')}>
        <Button asChild className="w-full">
          <Link to={routePath('passwordForgot')}>{t('cloud.reset.askAgain')}</Link>
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={t('cloud.reset.title')}
      lead={
        link.data ? t('cloud.reset.lead', { email: link.data.email }) : t('cloud.reset.leadPlain')
      }
    >
      {link.isError ? (
        <PlatformFailureAlert error={link.error} />
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <PlatformFailureAlert error={complete.error} seconds={wait.seconds} />
          {/* For password managers: the account the new password is for. */}
          <input
            type="email"
            autoComplete="username"
            value={link.data?.email ?? ''}
            readOnly
            hidden
          />
          <FormRow
            id="reset-password"
            label={t('cloud.reset.newPassword')}
            description={t('cloud.reset.hint')}
          >
            <PasswordInput
              id="reset-password"
              autoComplete="new-password"
              required
              invalid={refused}
              showLabel={t('form.show')}
              hideLabel={t('form.hide')}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </FormRow>
          <Button
            type="submit"
            className="mt-1 w-full"
            disabled={complete.isPending || complete.isSuccess || wait.seconds > 0 || !password}
          >
            {wait.seconds > 0
              ? t(`signIn.limited.button.${waiting.unit}`, { count: waiting.count })
              : t('cloud.reset.submit')}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
