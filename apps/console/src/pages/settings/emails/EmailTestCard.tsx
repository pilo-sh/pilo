import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@shadcnstack/react/components/card';
import { Input } from '@shadcnstack/react/components/input';
import { CircleAlert, CircleCheck, Send } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { errorKey } from '@/lib/errors';
import { useAdmin } from '@/session/session';
import { EMAIL_DELIVERY_FAILED, SMTP_FAILURES } from './emails.constants';
import { useSendTestEmail } from './emails.queries';
import type { TestEmailResult } from './emails.types';

// Sends a test email now, with the stored settings, to the signed-in admin by default: the address
// and Send on one line. A refused email says what to check from the server's error code; accepted
// means sent, not delivered.
export function EmailTestCard() {
  const { t } = useI18n();
  const admin = useAdmin();
  const send = useSendTestEmail();
  const [to, setTo] = useState(admin.email);
  const [result, setResult] = useState<TestEmailResult>();
  // The address is wrong only when the API refuses it, not when the server refuses the email.
  const [refused, setRefused] = useState(false);

  const failure = (error: unknown): TestEmailResult => {
    const code = error instanceof ApiError ? error.code : undefined;
    if (code !== EMAIL_DELIVERY_FAILED) {
      return { ok: false, title: t('emails.test.failed'), text: t(errorKey(error)) };
    }
    const reason = error instanceof ApiError ? error.reason : undefined;
    const kind = reason ? SMTP_FAILURES[reason] : undefined;
    return {
      ok: false,
      title: t('emails.test.refused'),
      text: t(`emails.test.reasons.${kind ?? 'other'}`, { code: reason ?? '—' }),
    };
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (send.isPending) return;
    setResult(undefined);
    setRefused(false);
    const address = to.trim();
    if (!address) {
      setResult({ ok: false, title: t('emails.test.failed'), text: t('errors.invalid') });
      setRefused(true);
      return;
    }
    send.mutate(address, {
      onSuccess: () => setResult({ ok: true, to: address }),
      onError: (error) => {
        setResult(failure(error));
        setRefused(error instanceof ApiError && error.fields.includes('to'));
      },
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('emails.test.title')}</CardTitle>
        <CardDescription>{t('emails.test.lead')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3.5">
        <form noValidate onSubmit={submit} className="flex gap-2">
          <Input
            id="email-test-to"
            type="email"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            autoComplete="email"
            spellCheck={false}
            aria-label={t('emails.test.to')}
            aria-invalid={refused || undefined}
            className="min-w-0 flex-1"
          />
          <Button type="submit" variant="outline" disabled={send.isPending}>
            <Send aria-hidden="true" />
            {send.isPending ? t('emails.test.sending') : t('emails.test.send')}
          </Button>
        </form>
        <div aria-live="polite" className="empty:hidden">
          {result?.ok === true && (
            <Alert variant="success">
              <CircleCheck aria-hidden="true" />
              <AlertTitle>{t('emails.test.sent', { to: result.to })}</AlertTitle>
            </Alert>
          )}
          {result?.ok === false && (
            <Alert variant="destructive">
              <CircleAlert aria-hidden="true" />
              <AlertTitle>{result.title}</AlertTitle>
              <AlertDescription>{result.text}</AlertDescription>
            </Alert>
          )}
        </div>
      </CardContent>
      <CardFooter className="border-t border-border">
        <p className="text-[13px] text-foreground-secondary">{t('emails.test.note')}</p>
      </CardFooter>
    </Card>
  );
}
