import { Badge } from '@shadcnstack/react/components/badge';
import { Button } from '@shadcnstack/react/components/button';
import { CopyButton } from '@shadcnstack/react/components/copy-button';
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
import { Download, ShieldCheck, ShieldOff } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { PlatformError, failureReason } from '@/platform/platform';
import type { PlatformAccount, PlatformTwoFactorSetup } from '@/platform/platform.types';
import { CODE_LENGTH, CODE_PATTERN, RECOVERY_CODES_FILE } from '../cloud.constants';
import { codeFrom } from '../cloud.rules';
import { PlatformFailureAlert } from '../PlatformFailureAlert';
import { AccountCard } from './AccountCard';
import {
  useDisableTwoFactor,
  useEnableTwoFactor,
  useRenewRecoveryCodes,
  useSetUpTwoFactor,
  useSignInMethods,
} from './account.queries';

type TwoFactorDialog = 'enable' | 'renew' | 'disable';

// The second factor at sign-in (Polar's « Two-factor authentication »): an authenticator app's
// code, or one of ten recovery codes. Turning it on asks the password, shows the app's secret as
// a QR code and a key, takes its first code, then shows the recovery codes once. Turned on, the
// codes can be made again and the factor turned off. An account without a password sets one
// first: the platform asks it to turn the factor on or off.
export function TwoFactorCard({ account }: { account: PlatformAccount }) {
  const { t } = useI18n();
  const hasPassword = useSignInMethods().data?.hasPassword ?? true;
  const [open, setOpen] = useState<TwoFactorDialog | null>(null);
  const [turnedOff, setTurnedOff] = useState(false);
  const on = account.twoFactor;
  const close = () => setOpen(null);

  return (
    <AccountCard title={t('cloud.twoFactor.card.title')} lead={t('cloud.twoFactor.card.lead')}>
      {turnedOff && !on && (
        <p role="status" className="text-sm text-foreground-secondary">
          {t('cloud.twoFactor.card.turnedOff')}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3 rounded-card border border-border px-3.5 py-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-card">
          {on ? (
            <ShieldCheck className="size-4 text-success-foreground" aria-hidden="true" />
          ) : (
            <ShieldOff className="size-4 text-muted-foreground" aria-hidden="true" />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-2 text-sm font-medium">
            {t('cloud.twoFactor.card.app')}
            <Badge variant={on ? 'success' : 'secondary'}>
              {t(on ? 'cloud.twoFactor.card.on' : 'cloud.twoFactor.card.off')}
            </Badge>
          </span>
          <span className="text-xs text-foreground-secondary">
            {on
              ? t('cloud.twoFactor.card.onHint')
              : hasPassword
                ? t('cloud.twoFactor.card.offHint')
                : t('cloud.twoFactor.card.needPassword')}
          </span>
        </span>
        {on ? (
          <span className="flex gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setOpen('renew')}>
              {t('cloud.twoFactor.card.renew')}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setOpen('disable')}>
              {t('cloud.twoFactor.card.disable')}
            </Button>
          </span>
        ) : (
          hasPassword && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setTurnedOff(false);
                setOpen('enable');
              }}
            >
              {t('cloud.twoFactor.card.enable')}
            </Button>
          )
        )}
      </div>
      {open === 'enable' && <EnableDialog account={account} onClose={close} />}
      {open === 'renew' && <RenewDialog account={account} onClose={close} />}
      {open === 'disable' && (
        <DisableDialog
          account={account}
          onClose={close}
          onDone={() => {
            setTurnedOff(true);
            close();
          }}
        />
      )}
    </AccountCard>
  );
}

// Turning it on: the password, then the app's secret and its first code, then the recovery codes.
function EnableDialog({ account, onClose }: { account: PlatformAccount; onClose: () => void }) {
  const { t } = useI18n();
  const setUp = useSetUpTwoFactor();
  const enable = useEnableTwoFactor(account);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const setup = setUp.data;
  const codes = enable.data;

  if (codes) {
    return (
      <CodesDialog
        account={account}
        title={t('cloud.twoFactor.enable.codesTitle')}
        lead={t('cloud.twoFactor.enable.codesLead')}
        codes={codes}
        onClose={onClose}
      />
    );
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!setup) {
      if (!setUp.isPending && password)
        setUp.mutate(password, { onSuccess: () => setPassword('') });
    } else if (!enable.isPending && CODE_PATTERN.test(code)) {
      enable.mutate(code, { onError: () => setCode('') });
    }
  };
  const error = setup ? enable.error : setUp.error;
  return (
    <FormDialog
      title={t('cloud.twoFactor.enable.title')}
      lead={t(setup ? 'cloud.twoFactor.enable.scanLead' : 'cloud.twoFactor.enable.passwordLead')}
      submit={t(setup ? 'cloud.twoFactor.enable.verify' : 'cloud.twoFactor.enable.next')}
      pending={setUp.isPending || enable.isPending}
      disabled={setup ? !CODE_PATTERN.test(code) : !password}
      onSubmit={submit}
      onClose={onClose}
    >
      <PlatformFailureAlert error={error} onField={['invalid_password', 'invalid_code']} />
      {setup ? (
        <>
          <SetupSecret setup={setup} />
          <CodeField
            id="two-factor-enable-code"
            label={t('cloud.twoFactor.appCode')}
            error={enable.error}
            value={code}
            onChange={setCode}
          />
        </>
      ) : (
        <PasswordField error={setUp.error} value={password} onChange={setPassword} />
      )}
    </FormDialog>
  );
}

// The app's secret: as a QR code the platform draws (an image, never markup in the page), as a key
// to type, and as a link a phone opens in its authenticator app.
function SetupSecret({ setup }: { setup: PlatformTwoFactorSetup }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center gap-3 rounded-card border border-border p-4">
      <img
        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(setup.qrSvg)}`}
        alt={t('cloud.twoFactor.enable.qrAlt')}
        width={176}
        height={176}
        className="size-44 rounded-md bg-white p-2"
      />
      <div className="flex w-full flex-col gap-1">
        <span className="text-xs text-foreground-secondary">
          {t('cloud.twoFactor.enable.secret')}
        </span>
        <span className="flex items-center gap-2 rounded-md bg-muted px-2.5 py-1.5">
          <code className="min-w-0 flex-1 break-all font-mono text-sm">{setup.secret}</code>
          <CopyButton
            value={setup.secret}
            label={t('patterns.copy')}
            copiedLabel={t('patterns.copied')}
            variant="ghost"
            size="xs"
            className="shrink-0"
          />
        </span>
      </div>
      <a
        href={setup.otpauthUrl}
        className="text-sm font-medium underline underline-offset-4 focus-ring rounded-control"
      >
        {t('cloud.twoFactor.enable.openApp')}
      </a>
    </div>
  );
}

// New recovery codes, the password first: the old ones stop working.
function RenewDialog({ account, onClose }: { account: PlatformAccount; onClose: () => void }) {
  const { t } = useI18n();
  const renew = useRenewRecoveryCodes();
  const [password, setPassword] = useState('');
  if (renew.data) {
    return (
      <CodesDialog
        account={account}
        title={t('cloud.twoFactor.renew.codesTitle')}
        lead={t('cloud.twoFactor.renew.codesLead')}
        codes={renew.data}
        onClose={onClose}
      />
    );
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!renew.isPending && password) renew.mutate(password, { onSuccess: () => setPassword('') });
  };
  return (
    <FormDialog
      title={t('cloud.twoFactor.renew.title')}
      lead={t('cloud.twoFactor.renew.lead')}
      submit={t('cloud.twoFactor.renew.submit')}
      pending={renew.isPending}
      disabled={!password}
      onSubmit={submit}
      onClose={onClose}
    >
      <PlatformFailureAlert error={renew.error} onField={['invalid_password']} />
      <PasswordField error={renew.error} value={password} onChange={setPassword} />
    </FormDialog>
  );
}

// Turning it off: the password, and the app's code or a recovery code.
function DisableDialog({
  account,
  onClose,
  onDone,
}: {
  account: PlatformAccount;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const disable = useDisableTwoFactor(account);
  const [password, setPassword] = useState('');
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState('');
  const typed = recovery ? code.trim() : code;
  const ready = Boolean(password) && (recovery ? typed !== '' : CODE_PATTERN.test(typed));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (disable.isPending || !ready) return;
    disable.mutate(recovery ? { password, recoveryCode: typed } : { password, code: typed }, {
      onSuccess: onDone,
      onError: () => setCode(''),
    });
  };
  return (
    <FormDialog
      title={t('cloud.twoFactor.disable.title')}
      lead={t('cloud.twoFactor.disable.lead')}
      submit={t('cloud.twoFactor.disable.submit')}
      destructive
      pending={disable.isPending}
      disabled={!ready}
      onSubmit={submit}
      onClose={onClose}
    >
      <PlatformFailureAlert error={disable.error} onField={['invalid_password', 'invalid_code']} />
      <PasswordField error={disable.error} value={password} onChange={setPassword} />
      {recovery ? (
        <RecoveryField error={disable.error} value={code} onChange={setCode} />
      ) : (
        <CodeField
          id="two-factor-disable-code"
          label={t('cloud.twoFactor.appCode')}
          error={disable.error}
          value={code}
          onChange={setCode}
        />
      )}
      <Button
        type="button"
        variant="link"
        className="self-start px-0"
        onClick={() => {
          disable.reset();
          setCode('');
          setRecovery((was) => !was);
        }}
      >
        {t(recovery ? 'cloud.twoFactor.signIn.useApp' : 'cloud.twoFactor.signIn.useRecovery')}
      </Button>
    </FormDialog>
  );
}

// The recovery codes, shown once: to copy or download before going on.
function CodesDialog({
  account,
  title,
  lead,
  codes,
  onClose,
}: {
  account: PlatformAccount;
  title: string;
  lead: string;
  codes: string[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  const all = codes.join('\n');
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{lead}</DialogDescription>
        </DialogHeader>
        <ul
          aria-label={t('cloud.twoFactor.codes.label')}
          className="grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-card border border-border bg-muted px-4 py-3 font-mono text-sm"
        >
          {codes.map((one) => (
            <li key={one}>{one}</li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <CopyButton
            value={all}
            label={t('cloud.twoFactor.codes.copy')}
            copiedLabel={t('patterns.copied')}
            variant="outline"
            size="sm"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              downloadCodes(t('cloud.twoFactor.codes.fileHeader', { email: account.email }), codes)
            }
          >
            <Download aria-hidden="true" />
            {t('cloud.twoFactor.codes.download')}
          </Button>
        </div>
        <DialogFooter>
          <Button type="button" onClick={onClose}>
            {t('cloud.twoFactor.codes.done')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// A text file of the codes, made in the browser on the developer's click: nothing leaves it.
function downloadCodes(header: string, codes: string[]) {
  const url = URL.createObjectURL(
    new Blob([`${header}\n\n${codes.join('\n')}\n`], { type: 'text/plain;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = RECOVERY_CODES_FILE;
  link.click();
  URL.revokeObjectURL(url);
}

function FormDialog({
  title,
  lead,
  submit,
  destructive = false,
  pending,
  disabled,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  lead: string;
  submit: string;
  destructive?: boolean;
  pending: boolean;
  disabled: boolean;
  onSubmit: (event: FormEvent) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{lead}</DialogDescription>
          </DialogHeader>
          {children}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('patterns.cancel')}
            </Button>
            <Button
              type="submit"
              variant={destructive ? 'destructive' : 'default'}
              disabled={pending || disabled}
            >
              {pending ? t('patterns.saving') : submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PasswordField({
  error,
  value,
  onChange,
}: {
  error: unknown;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const wrong = error ? failureReason(error) === 'invalid_password' : false;
  return (
    <FormRow
      id="two-factor-password"
      label={t('form.password')}
      error={wrong ? t('cloud.errors.invalid_password.title') : undefined}
    >
      <PasswordInput
        id="two-factor-password"
        autoComplete="current-password"
        required
        invalid={wrong}
        showLabel={t('form.show')}
        hideLabel={t('form.hide')}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </FormRow>
  );
}

// What a wrong code says: the attempts left when the platform tells.
function useCodeError(error: unknown): string | undefined {
  const { t } = useI18n();
  if (!error || failureReason(error) !== 'invalid_code') return undefined;
  return error instanceof PlatformError && error.remainingAttempts !== undefined
    ? t('cloud.twoFactor.signIn.wrongLeft', error.remainingAttempts)
    : t('cloud.twoFactor.signIn.wrong');
}

function CodeField({
  id,
  label,
  error,
  value,
  onChange,
}: {
  id: string;
  label: string;
  error: unknown;
  value: string;
  onChange: (value: string) => void;
}) {
  const wrong = useCodeError(error);
  return (
    <FormRow id={id} label={label} error={wrong}>
      <Input
        id={id}
        inputMode="numeric"
        autoComplete="one-time-code"
        required
        maxLength={CODE_LENGTH}
        aria-invalid={wrong ? true : undefined}
        className="font-mono tracking-[0.3em]"
        value={value}
        onChange={(event) => onChange(codeFrom(event.target.value))}
      />
    </FormRow>
  );
}

function RecoveryField({
  error,
  value,
  onChange,
}: {
  error: unknown;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const wrong = useCodeError(error);
  return (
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
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </FormRow>
  );
}
