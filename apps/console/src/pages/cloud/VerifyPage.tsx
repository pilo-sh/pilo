import { Button } from '@pilo/ui/components/button';
import { Input } from '@pilo/ui/components/input';
import { useEffect, useState } from 'react';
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
import { CODE_LENGTH, CODE_PATTERN } from './cloud.constants';
import { useSendSignUpCode, useVerifySignUp } from './cloud.queries';
import { codeFrom, verifyStateOf, waitOf } from './cloud.rules';
import { PlatformFailureAlert } from './PlatformFailureAlert';
import { pendingInvitation } from './workspace/pendingInvitation';

// The code the platform emailed at sign-up. A right code opens the platform's session; the
// developer has no application yet, so they go on to create one. A new code can be asked once the
// wait the platform gave is over, counted down on the button.
export function VerifyPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const session = useSession();
  const account = usePlatformAccount().data;
  const started = verifyStateOf(useLocation().state);
  const verify = useVerifySignUp();
  const send = useSendSignUpCode();
  // Two waits: before trying a code again after too many, and before asking for a new one.
  const wait = useCountdown();
  const resend = useCountdown();
  const [code, setCode] = useState('');
  const [incomplete, setIncomplete] = useState(false);
  const startResend = resend.start;
  const retryAfter = started?.retryAfter ?? 0;
  useEffect(() => startResend(retryAfter), [startResend, retryAfter]);

  // The session's first load may sign the developer in by itself: no form until it is known.
  // Signed in, the console opens one of their applications, at the page the address asked for.
  if (session.isPending || session.data) return <PageFallback />;
  if (account) return <Navigate to={routePath('newApplication')} replace />;
  // Opened without a sign-up before it: there is no address to confirm.
  if (!started) return <Navigate to={routePath('signUp')} replace />;

  const refused = verify.error ? failureReason(verify.error) === 'invalid_code' : false;
  const waiting = waitOf(wait.seconds);
  const resending = waitOf(resend.seconds);
  // The latest of the two calls is the one whose failure shows.
  const failure = send.error ?? verify.error;
  const codeError = incomplete
    ? t('cloud.verify.incomplete')
    : refused && !send.error
      ? t('cloud.errors.invalid_code.title')
      : undefined;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (verify.isPending || wait.seconds > 0) return;
    send.reset();
    if (!CODE_PATTERN.test(code)) {
      verify.reset();
      setIncomplete(true);
      return;
    }
    verify.mutate(
      { email: started.email, code },
      {
        onSuccess: (entered) => {
          // An invitation link opened before the sign-in waits for its answer.
          if (pendingInvitation()) {
            loadConsole(ROUTES.invitation);
            return;
          }
          if (!entered) void navigate(routePath('newApplication'), { replace: true });
        },
        onError: (error) => {
          if (error instanceof PlatformError && error.retryAfter) wait.start(error.retryAfter);
        },
      },
    );
  };

  const sendAgain = () => {
    if (send.isPending || resend.seconds > 0) return;
    verify.reset();
    setIncomplete(false);
    send.mutate(started.email, {
      onSuccess: (seconds) => resend.start(seconds),
      onError: (error) => {
        if (error instanceof PlatformError && error.retryAfter) resend.start(error.retryAfter);
      },
    });
  };

  return (
    <AuthLayout
      title={t('cloud.verify.title')}
      lead={t('cloud.verify.lead', { email: started.email })}
      footer={
        <>
          {t('cloud.verify.wrongAddress')}{' '}
          <Link
            to={routePath('signUp')}
            className="font-medium text-foreground underline underline-offset-4"
          >
            {t('cloud.verify.startAgain')}
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <PlatformFailureAlert
          error={failure}
          seconds={send.error ? resend.seconds : wait.seconds}
          onField={send.error ? [] : ['invalid_code']}
        />
        {send.isSuccess && !verify.error && (
          <p role="status" className="text-sm text-muted-foreground">
            {t('cloud.verify.sent')}
          </p>
        )}
        <FormRow
          id="verify-code"
          label={t('cloud.verify.code')}
          description={t('cloud.verify.codeHint', { count: CODE_LENGTH })}
          {...(codeError ? { error: codeError } : {})}
        >
          <Input
            id="verify-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            maxLength={CODE_LENGTH}
            aria-invalid={codeError ? true : undefined}
            className="font-mono tracking-[0.3em]"
            value={code}
            onChange={(event) => {
              setIncomplete(false);
              setCode(codeFrom(event.target.value));
            }}
          />
        </FormRow>
        <Button
          type="submit"
          className="mt-1 w-full"
          disabled={verify.isPending || wait.seconds > 0}
        >
          {wait.seconds > 0
            ? t(`signIn.limited.button.${waiting.unit}`, { count: waiting.count })
            : t('cloud.verify.submit')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={send.isPending || resend.seconds > 0}
          onClick={sendAgain}
        >
          {resend.seconds > 0
            ? t(`cloud.verify.resendIn.${resending.unit}`, { count: resending.count })
            : t('cloud.verify.resend')}
        </Button>
      </form>
    </AuthLayout>
  );
}
