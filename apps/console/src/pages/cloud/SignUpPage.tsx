import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { PasswordInput } from '@shadcnstack/react/components/password-input';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { FormRow } from '@/components/patterns/FormRow';
import { PageFallback } from '@/components/patterns/PageFallback';
import { useI18n } from '@/i18n/i18n';
import { AuthLayout } from '@/pages/auth/AuthLayout';
import { useCountdown } from '@/pages/auth/useCountdown';
import { PlatformError, failureReason } from '@/platform/platform';
import { usePlatformAccount, useSession } from '@/session/session';
import { useCloudSignUp } from './cloud.queries';
import { waitOf } from './cloud.rules';
import type { VerifyState } from './cloud.types';
import { OAuthButtons } from './OAuthButtons';
import { PlatformFailureAlert } from './PlatformFailureAlert';

// Cloud mode's sign-up: a developer's account on the platform. The platform emails a code to the
// address; the next page asks for it. The password goes to the platform only and is not kept for
// that page.
export function SignUpPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const session = useSession();
  const account = usePlatformAccount().data;
  const signUp = useCloudSignUp();
  const wait = useCountdown();
  const [form, setForm] = useState({ firstName: '', email: '', password: '' });

  // The session's first load may sign the developer in by itself: no form until it is known.
  // Signed in, the console opens one of their applications, at the page the address asked for.
  if (session.isPending || session.data) return <PageFallback />;
  if (account) return <Navigate to={routePath('newApplication')} replace />;

  const taken = signUp.error ? failureReason(signUp.error) === 'email_taken' : false;
  const waiting = waitOf(wait.seconds);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (signUp.isPending || wait.seconds > 0) return;
    signUp.mutate(form, {
      onSuccess: (started) => {
        const state: VerifyState = { email: started.email, retryAfter: started.retryAfter };
        void navigate(routePath('signUpVerify'), { state });
      },
      onError: (failure) => {
        if (failure instanceof PlatformError && failure.retryAfter) wait.start(failure.retryAfter);
      },
    });
  };

  return (
    <AuthLayout
      title={t('cloud.signUp.title')}
      lead={t('cloud.signUp.lead')}
      footer={
        <>
          {t('cloud.signUp.haveAccount')}{' '}
          <Link
            to={routePath('signIn')}
            className="font-medium text-foreground underline underline-offset-4"
          >
            {t('signIn.submit')}
          </Link>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <OAuthButtons />
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <PlatformFailureAlert
            error={signUp.error}
            seconds={wait.seconds}
            onField={['email_taken']}
          />
          <FormRow id="sign-up-first-name" label={t('cloud.signUp.firstName')}>
            <Input
              id="sign-up-first-name"
              autoComplete="given-name"
              required
              value={form.firstName}
              onChange={(event) => setForm({ ...form, firstName: event.target.value })}
            />
          </FormRow>
          <FormRow
            id="sign-up-email"
            label={t('form.email')}
            {...(taken ? { error: t('cloud.errors.email_taken.title') } : {})}
          >
            <Input
              id="sign-up-email"
              type="email"
              autoComplete="email"
              required
              aria-invalid={taken || undefined}
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          </FormRow>
          <FormRow id="sign-up-password" label={t('form.password')}>
            <PasswordInput
              id="sign-up-password"
              autoComplete="new-password"
              required
              showLabel={t('form.show')}
              hideLabel={t('form.hide')}
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
            />
          </FormRow>
          <Button
            type="submit"
            className="mt-1 w-full"
            disabled={signUp.isPending || wait.seconds > 0}
          >
            {wait.seconds > 0
              ? t(`signIn.limited.button.${waiting.unit}`, { count: waiting.count })
              : t('cloud.signUp.submit')}
          </Button>
        </form>
      </div>
    </AuthLayout>
  );
}
