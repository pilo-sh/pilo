import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { MailCheck } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { AuthLayout } from '@/pages/auth/AuthLayout';
import { useCountdown } from '@/pages/auth/useCountdown';
import { PlatformError } from '@/platform/platform';
import { useRequestPasswordReset } from './cloud.queries';
import { waitOf } from './cloud.rules';
import { PlatformFailureAlert } from './PlatformFailureAlert';

// A forgotten password, in cloud mode: the platform emails a link to choose a new one. It answers
// the same whether an account has the address or not, so the page never says which (#420).
export function ForgotPasswordPage() {
  const { t } = useI18n();
  const send = useRequestPasswordReset();
  const resend = useCountdown();
  const [email, setEmail] = useState('');
  // The address a link went to, once one did.
  const [sent, setSent] = useState<string | null>(null);
  const resending = waitOf(resend.seconds);

  const request = (address: string) => {
    if (send.isPending || resend.seconds > 0) return;
    send.mutate(address, {
      onSuccess: (seconds) => {
        setSent(address);
        resend.start(seconds);
      },
      onError: (error) => {
        if (error instanceof PlatformError && error.retryAfter) resend.start(error.retryAfter);
      },
    });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    request(email.trim());
  };

  return (
    <AuthLayout
      title={t('cloud.forgot.title')}
      lead={t('cloud.forgot.lead')}
      footer={
        <>
          {t('cloud.forgot.remembered')}{' '}
          <Link
            to={routePath('signIn')}
            className="font-medium text-foreground underline underline-offset-4"
          >
            {t('cloud.forgot.back')}
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <PlatformFailureAlert error={send.error} seconds={resend.seconds} />
        {sent ? (
          <>
            <Alert>
              <MailCheck aria-hidden="true" />
              <AlertTitle className="line-clamp-none">{t('cloud.forgot.sentTitle')}</AlertTitle>
              <AlertDescription className="break-words">
                {t('cloud.forgot.sent', { email: sent })}
              </AlertDescription>
            </Alert>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={send.isPending || resend.seconds > 0}
              onClick={() => request(sent)}
            >
              {resend.seconds > 0
                ? t(`cloud.forgot.resendIn.${resending.unit}`, { count: resending.count })
                : t('cloud.forgot.resend')}
            </Button>
          </>
        ) : (
          <>
            <FormRow id="forgot-email" label={t('form.email')}>
              <Input
                id="forgot-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </FormRow>
            <Button
              type="submit"
              className="mt-1 w-full"
              disabled={send.isPending || resend.seconds > 0 || !email.trim()}
            >
              {resend.seconds > 0
                ? t(`cloud.forgot.resendIn.${resending.unit}`, { count: resending.count })
                : t('cloud.forgot.submit')}
            </Button>
          </>
        )}
      </form>
    </AuthLayout>
  );
}
