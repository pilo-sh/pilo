import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { PasswordInput } from '@shadcnstack/react/components/password-input';
import { CircleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { routePath } from '@/app/routes';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { errorKey } from '@/lib/errors';
import { PageFallback } from '@/components/patterns/PageFallback';
import {
  signInElsewhere,
  signInLinkExpired,
  useConsoleSignIn,
  useSession,
  useSignIn,
} from '@/session/session';
import { AuthLayout } from './AuthLayout';
import { useCountdown } from './useCountdown';

// Sign-in v2: email and password. Wrong credentials mark the password (the API does not say
// which of the two is wrong). Too many attempts lock the button for the seconds the API gives,
// counted down: « 58 s » under a minute, « 15 min » above. When Pilo Cloud signs this console's
// admins in, a visitor goes to its sign-in page instead; `operator` (/sign-in/operator) keeps the
// form for the instance's operator, whom customers never send there.
export function SignInPage({ operator = false }: { operator?: boolean }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const session = useSession();
  const signIn = useSignIn();
  const wait = useCountdown();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const elsewhere = useConsoleSignIn();
  const signInUrl = operator ? null : elsewhere.data?.signInUrl;
  // Decided once the session is known, after any link's exchange: a link that failed stays here,
  // with a way back, since going on at once could loop.
  const leave = Boolean(signInUrl) && session.data === null && !signInLinkExpired();
  useEffect(() => {
    if (leave && signInUrl) window.location.replace(signInElsewhere(signInUrl));
  }, [leave, signInUrl]);

  if (session.data) return <Navigate to={routePath('overview')} replace />;
  if (!operator && elsewhere.isPending) return <PageFallback />;
  if (leave || (signInUrl && session.isPending)) return <PageFallback />;
  if (signInUrl) {
    return (
      <AuthLayout title={t('signIn.linkExpired.title')} lead={t('signIn.linkExpired.hint')}>
        <Button asChild className="w-full">
          <a href={signInUrl}>{t('signIn.linkExpired.action')}</a>
        </Button>
      </AuthLayout>
    );
  }

  const error = signIn.error;
  const limited = error instanceof ApiError && error.code === 'RATE_LIMITED' && wait.seconds > 0;
  const wrong = error instanceof ApiError && error.code === 'ADMIN_CREDENTIALS_INVALID';
  const unit = wait.seconds < 60 ? 'seconds' : 'minutes';
  const count = unit === 'seconds' ? wait.seconds : Math.ceil(wait.seconds / 60);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (signIn.isPending || wait.seconds > 0) return;
    signIn.mutate(
      { email, password },
      {
        onSuccess: () => {
          const next = params.get('next');
          void navigate(next?.startsWith('/') ? next : routePath('overview'), { replace: true });
        },
        onError: (failure) => {
          if (
            failure instanceof ApiError &&
            failure.code === 'RATE_LIMITED' &&
            failure.retryAfter
          ) {
            wait.start(failure.retryAfter);
          }
        },
      },
    );
  };

  return (
    <AuthLayout title={t('signIn.title')} lead={t('signIn.lead')} footer={t('signIn.lost')}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {!error && signInLinkExpired() && (
          <Alert>
            <CircleAlert aria-hidden="true" />
            <AlertTitle>{t('signIn.linkExpired.title')}</AlertTitle>
            <AlertDescription>{t('signIn.linkExpired.hint')}</AlertDescription>
          </Alert>
        )}
        {error && (!(error instanceof ApiError && error.code === 'RATE_LIMITED') || limited) && (
          <Alert variant="destructive">
            <CircleAlert aria-hidden="true" />
            <AlertTitle>
              {limited
                ? t('signIn.limited.title')
                : wrong
                  ? t('signIn.wrong.title')
                  : t(errorKey(error))}
            </AlertTitle>
            {(limited || wrong) && (
              <AlertDescription>
                {limited ? t(`signIn.limited.hint.${unit}`, count) : t('signIn.wrong.hint')}
              </AlertDescription>
            )}
          </Alert>
        )}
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
        <Button
          type="submit"
          className="mt-1 w-full"
          disabled={signIn.isPending || wait.seconds > 0}
        >
          {wait.seconds > 0 ? t(`signIn.limited.button.${unit}`, { count }) : t('signIn.submit')}
        </Button>
      </form>
    </AuthLayout>
  );
}
