import { Button } from '@shadcnstack/react/components/button';
import { FilterTabs } from '@shadcnstack/react/components/filter-tabs';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@shadcnstack/react/components/sheet';
import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import {
  Ban,
  Building2,
  CircleAlert,
  CircleCheck,
  Clock,
  LogOut,
  PanelRight,
  RotateCcw,
  Trash2,
  SearchX,
  UserCheck,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { DataTable } from '@/components/patterns/DataTable';
import { DetailsList } from '@/components/patterns/DetailsList';
import { EmptyState } from '@/components/patterns/EmptyState';
import { EntityAvatar } from '@/components/patterns/EntityAvatar';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { ListToolbar, LoadMore } from '@/components/patterns/ListToolbar';
import { Page } from '@/components/patterns/Page';
import type { DataColumn, DetailItem } from '@/components/patterns/patterns.types';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { cn } from '@shadcnstack/react/lib/utils';
import { formatDate, formatDateTime } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { RowActions } from './RowActions';
import { SectionEmpty } from './SectionEmpty';
import { SignInMethods } from './SignInMethods';
import {
  ACCESS_FILTERS,
  ACCOUNT_ACCESS_TONES,
  SUSPENDED_FILTER,
  SUSPENDED_TONE,
} from './customers.constants';
import { agoLabel, isNotFound, languageName } from './customers.helpers';
import {
  useAccountOrganizations,
  useAccounts,
  useChangeAccess,
  useDebouncedValue,
  useDeleteAccount,
  useEndAccountSessions,
  useSuspendAccount,
} from './customers.queries';
import type {
  AccessFilter,
  AccountActionKind,
  AccountsLocationState,
  CustomerAccount,
  PendingAccountAction,
  RowAction,
} from './customers.types';

// The application's users, newest first: search by the start of an email, keep one access level,
// open one for its details. Owners and admins give access to an account on the waitlist, or put
// it back there; sign it out everywhere; suspend it, or reinstate it. The search stays in the
// page, never in the URL.
export function AccountsPage() {
  const { t, locale } = useI18n();
  const canWrite = useCan('write');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<AccessFilter>('ALL');
  const q = useDebouncedValue(search.trim());
  const query = useAccounts(q, filter);
  const rows = query.data?.pages.flatMap((page) => page.items);
  const invalidSearch = query.error instanceof ApiError && query.error.status === 400;
  const change = useChangeAccess();
  const suspension = useSuspendAccount();
  const signOut = useEndAccountSessions();
  const deletion = useDeleteAccount();
  // The open account: its row while the list holds it, else as it was opened (a filtered list
  // loses an account whose access changed).
  // The search palette opens an account by handing it over in the navigation's state, also
  // when the page is already open (a new navigation has a new key).
  const location = useLocation();
  const handed = (location.state as AccountsLocationState | null)?.account;
  const [opened, setOpened] = useState<CustomerAccount | undefined>(handed);
  const [seen, setSeen] = useState(location.key);
  if (location.key !== seen) {
    setSeen(location.key);
    if (handed) setOpened(handed);
  }
  const [demoting, setDemoting] = useState<CustomerAccount>();
  const [confirming, setConfirming] = useState<PendingAccountAction>();
  // The account just signed out everywhere: a line says so until another action.
  const [signedOut, setSignedOut] = useState<CustomerAccount>();
  const open = opened && { ...opened, ...rows?.find((one) => one.id === opened.id) };
  const pending =
    change.isPending || suspension.isPending || signOut.isPending || deletion.isPending;
  const error = change.error ?? suspension.error ?? signOut.error ?? deletion.error;
  const resetActions = () => {
    change.reset();
    suspension.reset();
    signOut.reset();
    deletion.reset();
    setSignedOut(undefined);
  };
  const openAccount = (account: CustomerAccount) => {
    resetActions();
    setOpened(account);
  };
  const keepOpened = (saved: CustomerAccount) =>
    setOpened((current) => (current?.id === saved.id ? { ...current, ...saved } : current));
  const setAccess = (account: CustomerAccount, access: CustomerAccount['access']) => {
    resetActions();
    return change.mutateAsync({ id: account.id, access }).then(keepOpened);
  };
  const grant = (account: CustomerAccount) => void setAccess(account, 'GRANTED').catch(() => {});
  const reinstate = (account: CustomerAccount) => {
    resetActions();
    void suspension
      .mutateAsync({ id: account.id, suspended: false })
      .then(keepOpened)
      .catch(() => {});
  };
  const confirm = (kind: AccountActionKind, account: CustomerAccount) => {
    resetActions();
    setConfirming({ kind, account });
  };
  const runConfirmed = () => {
    if (!confirming) return;
    const { kind, account } = confirming;
    const done =
      kind === 'signOut'
        ? signOut.mutateAsync(account.id).then(() => setSignedOut(account))
        : kind === 'delete'
          ? deletion
              .mutateAsync(account.id)
              .then(() =>
                setOpened((current) => (current?.id === account.id ? undefined : current)),
              )
          : suspension.mutateAsync({ id: account.id, suspended: true }).then(keepOpened);
    void done.then(() => setConfirming(undefined)).catch(() => {});
  };
  const accessActions = (account: CustomerAccount): RowAction[] =>
    !canWrite
      ? []
      : account.access === 'WAITLIST'
        ? [
            {
              id: 'grant',
              label: t('accounts.giveAccess'),
              icon: UserCheck,
              onSelect: () => grant(account),
            },
          ]
        : [
            {
              id: 'waitlist',
              label: t('customers.accounts.backToWaitlist'),
              icon: Clock,
              onSelect: () => {
                resetActions();
                setDemoting(account);
              },
              destructive: true,
            },
          ];
  // Sign out everywhere, then suspend (destructive, last) or reinstate.
  const accountActions = (account: CustomerAccount): RowAction[] =>
    !canWrite
      ? []
      : [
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

  const columns: DataColumn<CustomerAccount>[] = [
    {
      id: 'account',
      header: t('customers.accounts.columns.account'),
      cell: (account) => (
        <button
          type="button"
          className="focus-ring flex max-w-80 min-w-0 items-center gap-3 rounded-control text-left"
          onClick={() => openAccount(account)}
        >
          <AccountAvatar account={account} className={cn(account.suspendedAt && 'opacity-60')} />
          <span className="flex min-w-0 flex-col">
            <span
              className={cn(
                'truncate font-medium',
                account.suspendedAt && 'text-foreground-secondary',
              )}
            >
              {account.firstName || account.email}
            </span>
            {account.firstName && (
              <span className="truncate text-[13px] text-foreground-secondary">
                {account.email}
              </span>
            )}
          </span>
        </button>
      ),
    },
    {
      id: 'access',
      header: t('customers.accounts.columns.access'),
      cell: (account) => <AccessBadge account={account} />,
    },
    {
      id: 'verified',
      header: t('customers.accounts.columns.verified'),
      cell: (account) => <Verified verified={account.emailVerified} />,
    },
    {
      id: 'methods',
      header: t('customers.accounts.columns.methods'),
      cell: (account) => <SignInMethods methods={account.signInMethods} />,
    },
    {
      id: 'lastSignIn',
      header: t('customers.accounts.columns.lastSignIn'),
      cell: (account) =>
        account.lastSignedInAt ? (
          <span title={formatDateTime(locale, account.lastSignedInAt)}>
            {agoLabel(locale, account.lastSignedInAt)}
          </span>
        ) : (
          <span className="text-foreground-secondary">{t('customers.accounts.never')}</span>
        ),
    },
    {
      id: 'created',
      header: t('customers.accounts.columns.created'),
      cell: (account) => (
        <span className="text-foreground-secondary">{formatDate(locale, account.createdAt)}</span>
      ),
    },
    {
      id: 'actions',
      header: <span className="sr-only">{t('organizationCommerce.columns.actions')}</span>,
      cell: (account) => (
        <RowActions
          label={t('customers.accounts.actions', { email: account.email })}
          actions={[
            {
              id: 'view',
              label: t('customers.accounts.view'),
              icon: PanelRight,
              onSelect: () => openAccount(account),
            },
            ...accessActions(account),
            ...accountActions(account),
          ]}
        />
      ),
      className: 'w-0 text-right',
    },
  ];

  const filtered = q !== '' || filter !== 'ALL';

  return (
    <Page title={t('accounts.title')} description={t('customers.accounts.lead')}>
      <div className="flex flex-col gap-4">
        <ListToolbar
          search={search}
          onSearch={setSearch}
          placeholder={t('customers.accounts.search')}
        >
          <FilterTabs
            label={t('customers.accounts.filterLabel')}
            options={ACCESS_FILTERS.map((id) => ({
              id,
              label: t(`customers.accounts.filters.${id}`),
            }))}
            value={filter}
            onValueChange={setFilter}
          />
        </ListToolbar>

        {error && !open && !demoting && !confirming ? <AccountErrorAlert error={error} /> : null}
        {signedOut && !open && !confirming ? <SignedOutAlert account={signedOut} /> : null}

        {query.isError && !rows ? (
          invalidSearch ? (
            <p className="text-sm text-destructive" role="alert">
              {t('customers.accounts.searchInvalid')}
            </p>
          ) : (
            <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />
          )
        ) : rows && rows.length === 0 ? (
          <EmptyState
            icon={filtered ? SearchX : Users}
            title={
              q
                ? t('customers.accounts.noMatch', { query: q })
                : filter === SUSPENDED_FILTER
                  ? t('customers.accounts.noneSuspended')
                  : filter !== 'ALL'
                    ? t('customers.accounts.noneWithAccess', {
                        access: t(`customers.accounts.filters.${filter}`),
                      })
                    : t('customers.accounts.emptyTitle')
            }
            description={
              filter === SUSPENDED_FILTER && !q
                ? t('customers.accounts.noneSuspendedLead')
                : filtered
                  ? t('customers.accounts.noMatchLead')
                  : t('customers.accounts.emptyLead')
            }
            action={
              filtered && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch('');
                    setFilter('ALL');
                  }}
                >
                  {t('patterns.clear')}
                </Button>
              )
            }
          />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={rows}
              rowKey={(account) => account.id}
              loading={query.isPending}
              empty={{ title: t('customers.accounts.emptyTitle') }}
            />
            {query.isFetchNextPageError && <ErrorAlert error={query.error} />}
            <LoadMore
              hasMore={query.hasNextPage}
              loading={query.isFetchingNextPage}
              onLoad={() => void query.fetchNextPage()}
            />
          </>
        )}
      </div>

      <AccountSheet
        account={open}
        onClose={() => setOpened(undefined)}
        pending={pending}
        error={error}
        signedOut={signedOut !== undefined && signedOut.id === open?.id}
        onGrant={grant}
        onDemote={(account) => {
          resetActions();
          setDemoting(account);
        }}
        onSignOut={(account) => confirm('signOut', account)}
        onSuspend={(account) => confirm('suspend', account)}
        onReinstate={reinstate}
        onDelete={(account) => confirm('delete', account)}
      />

      <ConfirmDialog
        open={demoting !== undefined}
        onOpenChange={(next) => {
          if (!next) setDemoting(undefined);
        }}
        title={t('customers.accounts.backTitle', { email: demoting?.email ?? '' })}
        description={t('customers.accounts.backLead')}
        confirmLabel={t('customers.accounts.backToWaitlist')}
        destructive
        pending={change.isPending}
        onConfirm={() => {
          if (!demoting) return;
          void setAccess(demoting, 'WAITLIST')
            .then(() => setDemoting(undefined))
            .catch(() => {});
        }}
      >
        {change.error ? <AccountErrorAlert error={change.error} /> : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirming !== undefined}
        onOpenChange={(next) => {
          if (next) return;
          // A refusal belongs to the dialog: it leaves with it.
          if (!pending) resetActions();
          setConfirming(undefined);
        }}
        title={t(`customers.accounts.${confirming?.kind ?? 'suspend'}.title`, {
          email: confirming?.account.email ?? '',
        })}
        description={
          confirming?.kind === 'signOut' ? (
            t('customers.accounts.signOut.lead')
          ) : (
            <span className="flex flex-col gap-2">
              <span>{t(`customers.accounts.${confirming?.kind ?? 'suspend'}.lead`)}</span>
              <span>{t(`customers.accounts.${confirming?.kind ?? 'suspend'}.unchanged`)}</span>
            </span>
          )
        }
        confirmLabel={t(`customers.accounts.${confirming?.kind ?? 'suspend'}.confirm`)}
        destructive={confirming?.kind === 'suspend' || confirming?.kind === 'delete'}
        pending={suspension.isPending || signOut.isPending || deletion.isPending}
        onConfirm={runConfirmed}
      >
        {suspension.error || signOut.error || deletion.error ? (
          <AccountErrorAlert error={suspension.error ?? signOut.error ?? deletion.error} />
        ) : null}
      </ConfirmDialog>
    </Page>
  );
}

function AccountAvatar({
  account,
  size,
  className,
}: {
  account: CustomerAccount;
  size?: 'md' | 'lg';
  className?: string | undefined;
}) {
  return (
    <EntityAvatar
      seed={account.id}
      label={account.firstName || account.email}
      imageUrl={account.avatarUrl}
      shape="circle"
      size={size}
      className={className}
    />
  );
}

// A suspended account says so in place of its access.
function AccessBadge({ account }: { account: CustomerAccount }) {
  const { t } = useI18n();
  return account.suspendedAt ? (
    <StatusBadge tone={SUSPENDED_TONE}>{t('customers.accounts.suspended')}</StatusBadge>
  ) : (
    <StatusBadge tone={ACCOUNT_ACCESS_TONES[account.access]}>
      {t(`accounts.access.${account.access}`)}
    </StatusBadge>
  );
}

// A failed account action: an account that no longer exists is said as such.
function AccountErrorAlert({ error }: { error: unknown }) {
  const { t } = useI18n();
  if (!isNotFound(error)) return <ErrorAlert error={error} />;
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertTitle>{t('customers.accounts.notFound')}</AlertTitle>
    </Alert>
  );
}

function SignedOutAlert({ account }: { account: CustomerAccount }) {
  const { t } = useI18n();
  return (
    <Alert variant="success">
      <CircleCheck aria-hidden="true" />
      <AlertTitle>{t('customers.accounts.signOut.done', { email: account.email })}</AlertTitle>
    </Alert>
  );
}

function Verified({ verified }: { verified: boolean }) {
  const { t } = useI18n();
  return verified ? (
    <span className="inline-flex items-center gap-1.5">
      <CircleCheck className="size-4 text-success-foreground" aria-hidden="true" />
      {t('accounts.verified')}
    </span>
  ) : (
    <span className="text-foreground-secondary">{t('accounts.unverified')}</span>
  );
}

// One account, from the right: who it is, its access, its organizations, its details, and the
// actions on it.
function AccountSheet({
  account,
  onClose,
  pending,
  error,
  signedOut,
  onGrant,
  onDemote,
  onSignOut,
  onSuspend,
  onReinstate,
  onDelete,
}: {
  account: CustomerAccount | undefined;
  onClose: () => void;
  pending: boolean;
  error: unknown;
  signedOut: boolean;
  onGrant: (account: CustomerAccount) => void;
  onDemote: (account: CustomerAccount) => void;
  onSignOut: (account: CustomerAccount) => void;
  onSuspend: (account: CustomerAccount) => void;
  onReinstate: (account: CustomerAccount) => void;
  onDelete: (account: CustomerAccount) => void;
}) {
  const { t, locale } = useI18n();
  const canWrite = useCan('write');
  const items: DetailItem[] = account
    ? [
        {
          id: 'id',
          label: t('accounts.id'),
          value: <span className="font-mono text-[13px] break-all">{account.id}</span>,
          copy: account.id,
        },
        {
          id: 'email',
          label: t('customers.accounts.details.email'),
          value: account.email,
          copy: account.email,
        },
        {
          id: 'verified',
          label: t('customers.accounts.details.verifiedAt'),
          value: account.emailVerified
            ? account.emailVerifiedAt
              ? formatDateTime(locale, account.emailVerifiedAt)
              : t('accounts.verified')
            : t('customers.accounts.details.unverified'),
        },
        {
          id: 'lastSignIn',
          label: t('customers.accounts.details.lastSignIn'),
          value: account.lastSignedInAt
            ? formatDateTime(locale, account.lastSignedInAt)
            : t('customers.accounts.never'),
        },
        {
          id: 'methods',
          label: t('customers.accounts.details.methods'),
          value: <SignInMethods methods={account.signInMethods} labelled />,
        },
        {
          id: 'language',
          label: t('accounts.language'),
          value: languageName(locale, account.locale),
        },
        {
          id: 'created',
          label: t('accounts.created'),
          value: formatDateTime(locale, account.createdAt),
        },
      ]
    : [];
  return (
    <Sheet
      open={account !== undefined}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent closeLabel={t('patterns.close')} className="w-full sm:max-w-md">
        {account && (
          <>
            <SheetHeader className="flex-row items-center gap-3.5 border-b border-border pr-12 pb-5">
              <AccountAvatar account={account} size="lg" />
              <div className="flex min-w-0 flex-col gap-0.5">
                <SheetTitle className="truncate text-lg leading-6">
                  {account.firstName || account.email}
                </SheetTitle>
                <SheetDescription className="truncate text-[13px] text-foreground-secondary">
                  {account.firstName ? `${account.email} · ` : ''}
                  {account.lastSignedInAt
                    ? t('customers.accounts.lastActive', {
                        ago: agoLabel(locale, account.lastSignedInAt),
                      })
                    : t('customers.accounts.neverActive')}
                </SheetDescription>
              </div>
            </SheetHeader>
            <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-4 pt-1 pb-6">
              {account.suspendedAt && (
                <Alert variant="destructive">
                  <Ban aria-hidden="true" />
                  <AlertTitle>
                    {t('customers.accounts.suspendedOn', {
                      date: formatDate(locale, account.suspendedAt),
                    })}
                  </AlertTitle>
                  <AlertDescription>{t('customers.accounts.suspendedLead')}</AlertDescription>
                </Alert>
              )}
              <section className="flex flex-col gap-3">
                <h2 className="border-b border-border pb-2.5 text-base font-semibold">
                  {t('accounts.accessTitle')}
                </h2>
                <div className="flex items-start justify-between gap-4">
                  <p className="text-sm text-foreground-secondary">
                    {t(`accounts.accessLead.${account.access}`)}
                  </p>
                  <StatusBadge tone={ACCOUNT_ACCESS_TONES[account.access]}>
                    {t(`accounts.access.${account.access}`)}
                  </StatusBadge>
                </div>
                {error ? <AccountErrorAlert error={error} /> : null}
                {signedOut ? <SignedOutAlert account={account} /> : null}
              </section>
              <AccountOrganizations account={account} />
              <DetailsList title={t('customers.accounts.details.title')} items={items} />
              {canWrite && (
                <section className="flex flex-col gap-3">
                  <h2 className="border-b border-border pb-2.5 text-base font-semibold">
                    {t('customers.accounts.sessions.title')}
                  </h2>
                  <div className="flex items-center justify-between gap-4">
                    <p className="text-sm text-foreground-secondary">
                      {t('customers.accounts.sessions.lead')}
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      disabled={pending}
                      onClick={() => onSignOut(account)}
                    >
                      <LogOut aria-hidden="true" />
                      {t('customers.accounts.signOut.action')}
                    </Button>
                  </div>
                </section>
              )}
              {canWrite && (
                <section className="flex flex-col gap-3">
                  <h2 className="border-b border-border pb-2.5 text-base font-semibold">
                    {t('customers.accounts.delete.sectionTitle')}
                  </h2>
                  <div className="flex items-center justify-between gap-4">
                    <p className="text-sm text-foreground-secondary">
                      {t('customers.accounts.delete.sectionLead')}
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="shrink-0 text-destructive hover:text-destructive"
                      disabled={pending}
                      onClick={() => onDelete(account)}
                    >
                      <Trash2 aria-hidden="true" />
                      {t('customers.accounts.delete.action')}
                    </Button>
                  </div>
                </section>
              )}
            </div>
            {canWrite && (
              <SheetFooter className="flex-row justify-end gap-2 border-t border-border">
                <Button variant="outline" onClick={onClose}>
                  {t('patterns.close')}
                </Button>
                {account.suspendedAt ? (
                  <Button variant="outline" disabled={pending} onClick={() => onReinstate(account)}>
                    {t('customers.accounts.reinstate')}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    className="text-destructive hover:text-destructive"
                    disabled={pending}
                    onClick={() => onSuspend(account)}
                  >
                    {t('customers.accounts.suspend.action')}
                  </Button>
                )}
                {account.access === 'WAITLIST' ? (
                  <Button disabled={pending} onClick={() => onGrant(account)}>
                    {t('accounts.giveAccess')}
                  </Button>
                ) : (
                  <Button variant="outline" disabled={pending} onClick={() => onDemote(account)}>
                    {t('customers.accounts.backToWaitlist')}
                  </Button>
                )}
              </SheetFooter>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

// The organizations the account belongs to, read when the sheet opens: each one's tile linked to
// its page, its kind, the account's role there and since when.
function AccountOrganizations({ account }: { account: CustomerAccount }) {
  const { t, locale } = useI18n();
  const query = useAccountOrganizations(account.id);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="border-b border-border pb-2.5 text-base font-semibold">
        {t('customers.accounts.organizations.title')}
      </h2>
      {query.isError ? (
        <AccountErrorAlert error={query.error} />
      ) : query.isPending ? (
        <p className="text-sm text-foreground-secondary">{t('patterns.loading')}</p>
      ) : query.data.length === 0 ? (
        <SectionEmpty icon={Building2} title={t('customers.accounts.organizations.none')} />
      ) : (
        <ul className="flex flex-col">
          {query.data.map((membership) => {
            const { organization } = membership;
            // A personal organization has no name: it is titled by its owner, this account.
            const title = organization.name ?? account.email;
            return (
              <li
                key={organization.id}
                className="flex items-center gap-3 border-b border-border py-2.5 last:border-b-0"
              >
                <EntityAvatar seed={organization.id} label={title} shape="square" size="sm" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <Link
                    to={routePath('customerOrganization', { organization: organization.id })}
                    className="truncate text-sm font-medium hover:underline"
                  >
                    {title}
                  </Link>
                  <span className="truncate text-[13px] text-foreground-secondary">
                    {t(`customers.organizations.kind.${organization.kind}`)} ·{' '}
                    {membership.role.name}
                  </span>
                </div>
                <span
                  className="shrink-0 text-[13px] text-foreground-secondary"
                  title={formatDateTime(locale, membership.joinedAt)}
                >
                  {t('customers.accounts.organizations.joined', {
                    date: formatDate(locale, membership.joinedAt),
                  })}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
