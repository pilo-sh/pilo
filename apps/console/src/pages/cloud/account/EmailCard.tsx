import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shadcnstack/react/components/dialog';
import { Input } from '@shadcnstack/react/components/input';
import { PasswordInput } from '@shadcnstack/react/components/password-input';
import { CircleAlert, MailCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { PlatformError, failureReason } from '@/platform/platform';
import type { PlatformAccount } from '@/platform/platform.types';
import { useCountdown } from '@/pages/auth/useCountdown';
import { CODE_LENGTH, CODE_PATTERN } from '../cloud.constants';
import { codeFrom, waitOf } from '../cloud.rules';
import { PlatformFailureAlert } from '../PlatformFailureAlert';
import { AccountCard } from './AccountCard';
import {
  useCancelEmailChange,
  useSendEmailChangeCode,
  useStartEmailChange,
  useVerifyEmailChange,
} from './account.queries';

// The address the developer signs in with. A new one is asked with the current password, and
// counts once its code comes back; until then the current one stays valid and the change waits,
// with a way to ask a new code or to cancel it (ChatGPT, Voicenotes, Apollo).
export function EmailCard({ account }: { account: PlatformAccount }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  const [changed, setChanged] = useState(false);
  // Another account took the address the change waited for.
  const [taken, setTaken] = useState(false);
  const resend = useCountdown();

  return (
    <>
      <AccountCard
        title={t('cloud.account.email.title')}
        lead={t('cloud.account.email.lead')}
        submit={account.pendingEmail ? undefined : t('cloud.account.email.change')}
        status={changed && t('cloud.account.email.changed')}
        onSubmit={() => setAsking(true)}
      >
        <p className="text-sm font-medium break-all">{account.email}</p>
        {taken && (
          <Alert variant="destructive">
            <CircleAlert aria-hidden="true" />
            <AlertTitle className="line-clamp-none">
              {t('cloud.account.email.taken.title')}
            </AlertTitle>
            <AlertDescription>{t('cloud.account.email.taken.hint')}</AlertDescription>
          </Alert>
        )}
        {account.pendingEmail && (
          <PendingEmail
            account={account}
            resend={resend}
            onConfirmed={() => setChanged(true)}
            onTaken={() => setTaken(true)}
          />
        )}
      </AccountCard>
      <EmailChangeDialog
        account={account}
        open={asking}
        onClose={() => setAsking(false)}
        onSent={(seconds) => {
          setChanged(false);
          setTaken(false);
          resend.start(seconds);
          setAsking(false);
        }}
      />
    </>
  );
}

function PendingEmail({
  account,
  resend,
  onConfirmed,
  onTaken,
}: {
  account: PlatformAccount;
  resend: ReturnType<typeof useCountdown>;
  onConfirmed: () => void;
  onTaken: () => void;
}) {
  const { t } = useI18n();
  const verify = useVerifyEmailChange(account, onTaken);
  const send = useSendEmailChangeCode(account, onTaken);
  const cancel = useCancelEmailChange(account);
  const [code, setCode] = useState('');
  const wrong = verify.error ? failureReason(verify.error) === 'invalid_code' : false;
  const wait = waitOf(resend.seconds);

  // Called from the code's field (Enter) and its button: the card around is another form.
  const confirm = (event: { preventDefault(): void }) => {
    event.preventDefault();
    if (verify.isPending || !CODE_PATTERN.test(code)) return;
    send.reset();
    verify.mutate(code, { onSuccess: onConfirmed });
  };
  const sendAgain = () => {
    verify.reset();
    send.mutate(undefined, {
      onSuccess: (seconds) => resend.start(seconds),
      onError: (error) => {
        if (error instanceof PlatformError && error.retryAfter) resend.start(error.retryAfter);
      },
    });
  };

  return (
    <Alert>
      <MailCheck aria-hidden="true" />
      <AlertTitle className="line-clamp-none break-all">
        {t('cloud.account.email.pending', { email: account.pendingEmail ?? '' })}
      </AlertTitle>
      <AlertDescription className="flex flex-col gap-3">
        <span>{t('cloud.account.email.pendingLead')}</span>
        <PlatformFailureAlert
          error={verify.error ?? send.error ?? cancel.error}
          seconds={resend.seconds}
        />
        {send.isSuccess && <span role="status">{t('cloud.account.email.sent')}</span>}
        {/* Its own form: the card's is the address's. A form inside a form is not one. */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <FormRow id="account-email-code" label={t('cloud.account.email.code')}>
            <Input
              id="account-email-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={CODE_LENGTH}
              aria-invalid={wrong || undefined}
              className="font-mono tracking-[0.3em] sm:w-40"
              value={code}
              onChange={(event) => setCode(codeFrom(event.target.value))}
              onKeyDown={(event) => {
                if (event.key === 'Enter') confirm(event);
              }}
            />
          </FormRow>
          <Button
            type="button"
            size="sm"
            disabled={verify.isPending || !CODE_PATTERN.test(code)}
            onClick={confirm}
          >
            {t('cloud.account.email.confirm')}
          </Button>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto p-0"
            disabled={send.isPending || resend.seconds > 0}
            onClick={sendAgain}
          >
            {resend.seconds > 0
              ? t(`cloud.account.email.resendIn.${wait.unit}`, { count: wait.count })
              : t('cloud.account.email.resend')}
          </Button>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto p-0 text-foreground-secondary"
            disabled={cancel.isPending}
            onClick={() => cancel.mutate()}
          >
            {t('cloud.account.email.cancel')}
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}

function EmailChangeDialog({
  account,
  open,
  onClose,
  onSent,
}: {
  account: PlatformAccount;
  open: boolean;
  onClose: () => void;
  onSent: (seconds: number) => void;
}) {
  const { t } = useI18n();
  const start = useStartEmailChange(account);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const reason = start.error ? failureReason(start.error) : undefined;

  const close = () => {
    start.reset();
    setEmail('');
    setPassword('');
    onClose();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (start.isPending || !email.trim() || !password) return;
    start.mutate(
      { email: email.trim(), password },
      {
        onSuccess: (seconds) => {
          setEmail('');
          setPassword('');
          onSent(seconds);
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('cloud.account.email.dialogTitle')}</DialogTitle>
            <DialogDescription>{t('cloud.account.email.dialogLead')}</DialogDescription>
          </DialogHeader>
          <PlatformFailureAlert error={start.error} />
          <FormRow id="account-email-new" label={t('cloud.account.email.newEmail')}>
            <Input
              id="account-email-new"
              type="email"
              autoComplete="email"
              required
              aria-invalid={reason === 'email_taken' || undefined}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </FormRow>
          <FormRow id="account-email-password" label={t('cloud.account.email.password')}>
            <PasswordInput
              id="account-email-password"
              autoComplete="current-password"
              required
              invalid={reason === 'invalid_password'}
              showLabel={t('form.show')}
              hideLabel={t('form.hide')}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </FormRow>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              {t('patterns.cancel')}
            </Button>
            <Button type="submit" disabled={start.isPending || !email.trim() || !password}>
              {start.isPending ? t('patterns.saving') : t('cloud.account.email.send')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
