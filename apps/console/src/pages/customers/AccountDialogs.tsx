import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { useI18n } from '@/i18n/i18n';
import { AccountErrorAlert } from './AccountParts';
import type { AccountActions } from './customers.types';

// The questions asked before an account action: put back on the waitlist, then sign out
// everywhere, suspend or delete. Each shows its own refusal.
export function AccountDialogs({ actions }: { actions: AccountActions }) {
  const { t } = useI18n();
  const { change, suspension, signOut, deletion, demoting, confirming } = actions;
  const kind = confirming?.kind ?? 'suspend';
  const confirmError = suspension.error ?? signOut.error ?? deletion.error;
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
        destructive={confirming?.kind === 'suspend' || confirming?.kind === 'delete'}
        pending={suspension.isPending || signOut.isPending || deletion.isPending}
        onConfirm={actions.confirmPending}
      >
        {confirmError ? <AccountErrorAlert error={confirmError} /> : null}
      </ConfirmDialog>
    </>
  );
}
