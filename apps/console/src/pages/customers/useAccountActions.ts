import { Ban, Clock, LogOut, RotateCcw, Trash2, UserCheck } from 'lucide-react';
import { useState, type Dispatch, type SetStateAction } from 'react';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import {
  useChangeAccess,
  useDeleteAccount,
  useEndAccountSessions,
  useRemoveAccountAvatar,
  useSuspendAccount,
} from './customers.queries';
import type {
  AccountActionKind,
  CustomerAccount,
  PendingAccountAction,
  RowAction,
} from './customers.types';

// The actions on an account, shared by its row and its sheet. Owners and admins give access to an
// account on the waitlist, or put it back there (asked first); sign it out everywhere, suspend it
// or delete it (asked first); remove its photo (asked first, ADR-027); reinstate it. Each action starts by clearing the last one's outcome.
// `setOpened` keeps the open sheet on what the API answered.
export function useAccountActions(
  setOpened: Dispatch<SetStateAction<CustomerAccount | undefined>>,
) {
  const { t } = useI18n();
  const canWrite = useCan('write');
  const change = useChangeAccess();
  const suspension = useSuspendAccount();
  const signOut = useEndAccountSessions();
  const deletion = useDeleteAccount();
  const avatar = useRemoveAccountAvatar();
  const [demoting, setDemoting] = useState<CustomerAccount>();
  const [confirming, setConfirming] = useState<PendingAccountAction>();
  // The account just signed out everywhere: a line says so until another action.
  const [signedOut, setSignedOut] = useState<CustomerAccount>();

  const pending =
    change.isPending ||
    suspension.isPending ||
    signOut.isPending ||
    deletion.isPending ||
    avatar.isPending;
  const error = change.error ?? suspension.error ?? signOut.error ?? deletion.error ?? avatar.error;

  const reset = () => {
    change.reset();
    suspension.reset();
    signOut.reset();
    deletion.reset();
    avatar.reset();
    setSignedOut(undefined);
  };
  const keepOpened = (saved: CustomerAccount) =>
    setOpened((current) => (current?.id === saved.id ? { ...current, ...saved } : current));
  const setAccess = (account: CustomerAccount, access: CustomerAccount['access']) => {
    reset();
    return change.mutateAsync({ id: account.id, access }).then(keepOpened);
  };

  const grant = (account: CustomerAccount) => void setAccess(account, 'GRANTED').catch(() => {});
  const demote = (account: CustomerAccount) => {
    reset();
    setDemoting(account);
  };
  const reinstate = (account: CustomerAccount) => {
    reset();
    void suspension
      .mutateAsync({ id: account.id, suspended: false })
      .then(keepOpened)
      .catch(() => {});
  };
  const confirm = (kind: AccountActionKind, account: CustomerAccount) => {
    reset();
    setConfirming({ kind, account });
  };

  const confirmDemote = () => {
    if (!demoting) return;
    void setAccess(demoting, 'WAITLIST')
      .then(() => setDemoting(undefined))
      .catch(() => {});
  };
  const confirmPending = () => {
    if (!confirming) return;
    const { kind, account } = confirming;
    const done =
      kind === 'signOut'
        ? signOut.mutateAsync(account.id).then(() => setSignedOut(account))
        : kind === 'removeAvatar'
          ? avatar.mutateAsync(account).then(() => keepOpened({ ...account, avatarUrl: null }))
          : kind === 'delete'
            ? deletion
                .mutateAsync(account.id)
                .then(() =>
                  setOpened((current) => (current?.id === account.id ? undefined : current)),
                )
            : suspension.mutateAsync({ id: account.id, suspended: true }).then(keepOpened);
    void done.then(() => setConfirming(undefined)).catch(() => {});
  };
  const closeDemote = () => setDemoting(undefined);
  const closePending = () => {
    // A refusal belongs to the dialog: it leaves with it.
    if (!pending) reset();
    setConfirming(undefined);
  };

  // A row's menu: its access first, then sign out everywhere, then suspend or reinstate, then
  // delete (destructive, last).
  const rowActions = (account: CustomerAccount): RowAction[] =>
    !canWrite
      ? []
      : [
          account.access === 'WAITLIST'
            ? {
                id: 'grant',
                label: t('accounts.giveAccess'),
                icon: UserCheck,
                onSelect: () => grant(account),
              }
            : {
                id: 'waitlist',
                label: t('customers.accounts.backToWaitlist'),
                icon: Clock,
                onSelect: () => demote(account),
                destructive: true,
              },
          {
            id: 'signOut',
            label: t('customers.accounts.signOut.action'),
            icon: LogOut,
            onSelect: () => confirm('signOut', account),
          },
          account.suspendedAt
            ? {
                id: 'reinstate',
                label: t('customers.accounts.reinstate'),
                icon: RotateCcw,
                onSelect: () => reinstate(account),
              }
            : {
                id: 'suspend',
                label: t('customers.accounts.suspend.action'),
                icon: Ban,
                onSelect: () => confirm('suspend', account),
                destructive: true,
              },
          {
            id: 'delete',
            label: t('customers.accounts.delete.action'),
            icon: Trash2,
            onSelect: () => confirm('delete', account),
            destructive: true,
          },
        ];

  return {
    change,
    suspension,
    signOut,
    deletion,
    avatar,
    pending,
    error,
    demoting,
    confirming,
    signedOut,
    reset,
    grant,
    demote,
    reinstate,
    confirm,
    confirmDemote,
    confirmPending,
    closeDemote,
    closePending,
    rowActions,
  };
}
