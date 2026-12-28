import { Alert, AlertDescription, AlertTitle } from '@pilo/ui/components/alert';
import { Button } from '@pilo/ui/components/button';
import { Input } from '@pilo/ui/components/input';
import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { loadConsole, routePath } from '@/app/routes';
import { ROUTES } from '@/app/routes.constants';
import { FormRow } from '@/components/patterns/FormRow';
import { PageFallback } from '@/components/patterns/PageFallback';
import { useI18n } from '@/i18n/i18n';
import { AuthLayout } from '@/pages/auth/AuthLayout';
import { PlatformError, failureReason } from '@/platform/platform';
import type { PlatformAccount, PlatformTwoFactorSignIn } from '@/platform/platform.types';
import { useSession } from '@/session/session';
import { CODE_LENGTH, CODE_PATTERN, LOW_RECOVERY_CODES } from './cloud.constants';
import { useEnterWithPlatform, usePendingTwoFactor, useTwoFactorSignIn } from './cloud.queries';
import { codeFrom } from './cloud.rules';
import type { TwoFactorEnd, TwoFactorSignInState } from './cloud.types';
import { PlatformFailureAlert } from './PlatformFailureAlert';
import { pendingInvitation } from './workspace/pendingInvitation';

// The second step of a sign-in the account's second factor protects (docs/CONSOLE_PLATFORM.md →
// Two-factor): after the password, a provider or a password reset, the platform keeps the attempt
// in its own cookie and the developer gives the authenticator app's code, or a recovery code. An
// attempt that expired or took too many wrong codes goes back to the sign-in, which says so.
export function TwoFactorSignInPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const session = useSession();
  const pending = usePendingTwoFactor();
  const verify = useTwoFactorSignIn();
  const enter = useEnterWithPlatform();
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState('');
  // After a recovery code, few left: said before going on.
  const [low, setLow] = useState<PlatformTwoFactorSignIn | null>(null);

  const back = (end: TwoFactorEnd) => {
    const state: TwoFactorSignInState = { twoFactor: end };
    void navigate(routePath('signIn'), { replace: true, state });
  };

  if (session.isPending || pending.isPending || enter.isPending || enter.isSuccess) {
    return <PageFallback />;
  }
  if (
    pending.isError &&
    ['two_factor_expired', 'unauthenticated'].includes(failureReason(pending.error))
  ) {
    const state: TwoFactorSignInState = { twoFactor: 'expired' };
    return <Navigate to={routePath('signIn')} state={state} replace />;
  }

  const proceed = (account: PlatformAccount) => {
    enter.mutate(account, {
      onSuccess: (entered) => {
        // An invitation link opened before the sign-in waits for its answer.
        if (pendingInvitation()) {
          loadConsole(ROUTES.invitation);
          return;
        }
        if (!entered) void navigate(routePath('newApplication'), { replace: true });
      },
    });
  };
  const typed = recovery ? code.trim() : code;
  const ready = recovery ? typed !== '' : CODE_PATTERN.test(typed);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (verify.isPending || !ready) return;
    verify.mutate(recovery ? { recoveryCode: typed } : { code: typed }, {
      onSuccess: (result) => {
        const left = result.recoveryCodesRemaining;
        if (left !== null && left <= LOW_RECOVERY_CODES) setLow(result);
        else proceed(result.account);
      },
      onError: (error) => {
        const reason = failureReason(error);
        // The last wrong code ends the attempt, as a limit does: a new sign-in.
        const spent =
          reason === 'invalid_code' &&
          error instanceof PlatformError &&
          error.remainingAttempts === 0;
        if (reason === 'two_factor_expired') back('expired');
        else if (spent) back('locked');
        // Too many wrong codes end the attempt: a new sign-in, once the wait is over.
        else if (reason === 'too_many_requests') back('locked');
        else setCode('');
      },
    });
  };
  const switchMode = () => {
    verify.reset();
    setCode('');
    setRecovery((was) => !was);
  };
  const wrong =
    verify.error && failureReason(verify.error) === 'invalid_code'
      ? verify.error instanceof PlatformError && verify.error.remainingAttempts !== undefined
        ? t('cloud.twoFactor.signIn.wrongLeft', verify.error.remainingAttempts)
        : t('cloud.twoFactor.signIn.wrong')
      : undefined;

  if (low) {
    return (
      <AuthLayout
        title={t('cloud.twoFactor.signIn.title')}
        lead={t('cloud.twoFactor.signIn.lowLead')}
      >
        <div className="flex flex-col gap-4">
          <Alert>
            <TriangleAlert aria-hidden="true" />
            <AlertTitle className="line-clamp-none">
              {t('cloud.twoFactor.signIn.low', low.recoveryCodesRemaining ?? 0)}
            </AlertTitle>
            <AlertDescription>{t('cloud.twoFactor.signIn.lowHint')}</AlertDescription>
          </Alert>
          <PlatformFailureAlert error={enter.error} />
          <Button type="button" className="w-full" onClick={() => proceed(low.account)}>
            {t('cloud.twoFactor.signIn.continue')}
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={t('cloud.twoFactor.signIn.title')}
      lead={t(recovery ? 'cloud.twoFactor.signIn.recoveryLead' : 'cloud.twoFactor.signIn.lead')}
      footer={
        <Link
          to={routePath('signIn')}
          className="font-medium text-foreground underline underline-offset-4"
        >
          {t('cloud.twoFactor.signIn.restart')}
        </Link>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <PlatformFailureAlert
          error={pending.error ?? verify.error ?? enter.error}
          onField={['invalid_code']}
        />
        {recovery ? (
          <FormRow id="two-factor-recovery" label={t('cloud.twoFactor.recoveryCode')} error={wrong}>
            <Input
              id="two-factor-recovery"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="XXXXX-XXXXX"
              required
              aria-invalid={wrong ? true : undefined}
              className="font-mono tracking-wider"
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </FormRow>
        ) : (
          <FormRow id="two-factor-code" label={t('cloud.twoFactor.appCode')} error={wrong}>
            <Input
              id="two-factor-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              maxLength={CODE_LENGTH}
              aria-invalid={wrong ? true : undefined}
              className="font-mono tracking-[0.3em]"
              value={code}
              onChange={(event) => setCode(codeFrom(event.target.value))}
            />
          </FormRow>
        )}
        <Button type="submit" className="w-full" disabled={verify.isPending || !ready}>
          {t('cloud.twoFactor.signIn.submit')}
        </Button>
        <Button type="button" variant="link" className="self-center" onClick={switchMode}>
          {t(recovery ? 'cloud.twoFactor.signIn.useApp' : 'cloud.twoFactor.signIn.useRecovery')}
        </Button>
      </form>
    </AuthLayout>
  );
}
