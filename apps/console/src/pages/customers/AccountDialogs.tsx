import { Input } from '@shadcnstack/react/components/input';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { AccountErrorAlert } from './AccountParts';
import type { AccountActions } from './customers.types';

// The questions asked before an account action: put back on the waitlist, then sign out
// everywhere, suspend or delete. Each shows its own refusal.
export function AccountDialogs({ actions }: { actions: AccountActions }) {
  const { t } = useI18n();
  const { change, suspension, signOut, deletion, avatar, demoting, confirming } = actions;
  const kind = confirming?.kind ?? 'suspend';
  const confirmError = suspension.error ?? signOut.error ?? deletion.error ?? avatar.error;
  // Deleting an account cannot be undone: its email is typed first. Keyed by the account, so the
  // field starts empty for each one.
  const email = confirming?.account.email ?? '';
  const [typed, setTyped] = useState({ for: '', value: '' });
  const typedEmail = typed.for === email ? typed.value : '';
  return (
    <>
      <ConfirmDialog
        open={demoting !== undefined}
        onOpenChange={(next) => {
          if (!next) actions.closeDemote();
        }}
        title={t('customers.accounts.backTitle', { email: demoting?.email ?? '' })}
        description={t('customers.accounts.backLead')}
        confirmLabel={t('customers.accounts.backToWaitlist')}
        destructive
        pending={change.isPending}
        onConfirm={actions.confirmDemote}
      >
        {change.error ? <AccountErrorAlert error={change.error} /> : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirming !== undefined}
        onOpenChange={(next) => {
          if (!next) actions.closePending();
        }}
        title={t(`customers.accounts.${kind}.title`, { email: confirming?.account.email ?? '' })}
        description={
          kind === 'signOut' ? (
            t('customers.accounts.signOut.lead')
          ) : (
            <span className="flex flex-col gap-2">
              <span>{t(`customers.accounts.${kind}.lead`)}</span>
              <span>{t(`customers.accounts.${kind}.unchanged`)}</span>
            </span>
          )
        }
        confirmLabel={t(`customers.accounts.${kind}.confirm`)}
        destructive={kind === 'suspend' || kind === 'delete' || kind === 'removeAvatar'}
        pending={
          suspension.isPending || signOut.isPending || deletion.isPending || avatar.isPending
        }
        confirmDisabled={kind === 'delete' && typedEmail.trim() !== email}
        onConfirm={actions.confirmPending}
      >
        {kind === 'delete' && (
          <FormRow id="account-delete-email" label={t('customers.accounts.delete.type', { email })}>
            <Input
              id="account-delete-email"
              autoComplete="off"
              spellCheck={false}
              value={typedEmail}
              onChange={(event) => setTyped({ for: email, value: event.target.value })}
            />
          </FormRow>
        )}
        {confirmError ? <AccountErrorAlert error={confirmError} /> : null}
      </ConfirmDialog>
    </>
  );
}
