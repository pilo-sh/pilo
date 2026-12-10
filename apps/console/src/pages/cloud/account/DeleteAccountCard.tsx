import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { PasswordInput } from '@shadcnstack/react/components/password-input';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { PlatformError, failureReason } from '@/platform/platform';
import type { PlatformAccount, PlatformOwnedApplication } from '@/platform/platform.types';
import { DeleteApplicationDialog } from '../application/DeleteApplicationDialog';
import { PlatformFailureAlert } from '../PlatformFailureAlert';
import { AccountCard } from './AccountCard';
import { useDeleteAccount } from './account.queries';

// The danger zone, last on the page: deleting the account asks for the password and the email
// typed again (Vercel, Render, Resend). The platform refuses it while the developer is the only
// owner of an application, and names them: they go first (Greptile), nothing is deleted with
// the account. Each one can be deleted from the list, then the account.
// The platform compares the typed email without case or surrounding spaces, and so does the button.
function confirms(typed: string, email: string): boolean {
  return typed.trim().toLowerCase() === email.toLowerCase();
}

export function DeleteAccountCard({ account }: { account: PlatformAccount }) {
  const { t } = useI18n();
  const remove = useDeleteAccount();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const reason = remove.error ? failureReason(remove.error) : undefined;
  // The applications deleted from the list since the refusal named them.
  const [deleted, setDeleted] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<PlatformOwnedApplication | null>(null);
  const owned = (
    remove.error instanceof PlatformError ? (remove.error.applications ?? []) : []
  ).filter((one) => !deleted.includes(one.slug));

  const close = (next: boolean) => {
    if (next) return;
    setOpen(false);
    setPassword('');
    setConfirmation('');
    setDeleted([]);
    remove.reset();
  };

  return (
    <>
      <AccountCard
        danger
        title={t('cloud.account.danger.title')}
        lead={t('cloud.account.danger.lead')}
        submit={t('cloud.account.danger.delete')}
        onSubmit={() => setOpen(true)}
      />
      <ConfirmDialog
        open={open}
        onOpenChange={close}
        destructive
        title={t('cloud.account.danger.dialogTitle')}
        description={t('cloud.account.danger.dialogLead')}
        confirmLabel={t('cloud.account.danger.confirm')}
        pending={remove.isPending}
        confirmDisabled={!password || !confirms(confirmation, account.email)}
        onConfirm={() => remove.mutate({ password, confirmation: confirmation.trim() })}
      >
        <div className="flex flex-col gap-4">
          {/* Once every application it named is deleted, the refusal no longer holds. */}
          <PlatformFailureAlert
            error={reason === 'sole_owner' && owned.length === 0 ? null : remove.error}
          />
          {owned.length > 0 && (
            <ul className="flex flex-col gap-1 rounded-md border border-border px-3 py-2 text-sm">
              {owned.map((application) => (
                <li key={application.slug} className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{application.name}</span>
                    <span className="truncate font-mono text-xs text-muted-foreground">
                      {application.slug}
                    </span>
                  </span>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    className="shrink-0"
                    aria-label={t('cloud.application.danger.deleteNamed', {
                      name: application.name,
                    })}
                    onClick={() => setDeleting(application)}
                  >
                    {t('cloud.application.danger.deleteShort')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <FormRow id="account-delete-password" label={t('cloud.account.danger.password')}>
            <PasswordInput
              id="account-delete-password"
              autoComplete="current-password"
              invalid={reason === 'invalid_password'}
              showLabel={t('form.show')}
              hideLabel={t('form.hide')}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </FormRow>
          <FormRow
            id="account-delete-confirmation"
            label={t('cloud.account.danger.confirmation', { email: account.email })}
          >
            <Input
              id="account-delete-confirmation"
              autoComplete="off"
              spellCheck={false}
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
            />
          </FormRow>
        </div>
      </ConfirmDialog>
      {deleting && (
        <DeleteApplicationDialog
          application={deleting}
          open
          onOpenChange={(next) => !next && setDeleting(null)}
          onDeleted={(slug) => {
            setDeleted((list) => [...list, slug]);
            setDeleting(null);
          }}
        />
      )}
    </>
  );
}
