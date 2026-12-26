import { Button } from '@shadcnstack/react/components/button';
import { FilterTabs } from '@shadcnstack/react/components/filter-tabs';
import { cn } from '@shadcnstack/react/lib/utils';
import { PanelRight, SearchX, Users } from 'lucide-react';
import { useState } from 'react';
import { useLocation } from 'react-router';
import { DataTable } from '@/components/patterns/DataTable';
import { EmptyState } from '@/components/patterns/EmptyState';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { ListToolbar, LoadMore } from '@/components/patterns/ListToolbar';
import { Page } from '@/components/patterns/Page';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';
import { AccountDialogs } from './AccountDialogs';
import {
  AccessBadge,
  AccountAvatar,
  AccountErrorAlert,
  SignedOutAlert,
  Verified,
} from './AccountParts';
import { AccountSheet } from './AccountSheet';
import { RowActions } from './RowActions';
import { SignInMethods } from './SignInMethods';
import { ACCESS_FILTERS, SUSPENDED_FILTER } from './customers.constants';
import { agoLabel } from './customers.helpers';
import { SignUpModeLink } from '@/pages/settings/identity/SignUpModeLink';
import { useAccounts, useDebouncedValue } from './customers.queries';
import type { AccessFilter, AccountsLocationState, CustomerAccount } from './customers.types';
import { useAccountActions } from './useAccountActions';

// The application's users, newest first: search by the start of an email, keep one access level,
// open one for its details. Owners and admins give access to an account on the waitlist, or put
// it back there; sign it out everywhere; suspend it, or reinstate it. The search stays in the
// page, never in the URL.
export function AccountsPage() {
  const { t, locale } = useI18n();
  const location = useLocation();
  const handedSearch = (location.state as AccountsLocationState | null)?.search;
  const [search, setSearch] = useState(handedSearch ?? '');
  const [filter, setFilter] = useState<AccessFilter>('ALL');
  const q = useDebouncedValue(search.trim());
  const query = useAccounts(q, filter);
  const rows = query.data?.pages.flatMap((page) => page.items);
  const invalidSearch = query.error instanceof ApiError && query.error.status === 400;
  // The open account: its row while the list holds it, else as it was opened (a filtered list
  // loses an account whose access changed).
  // The search palette opens an account by handing it over in the navigation's state, also
  // when the page is already open (a new navigation has a new key).
  const handed = (location.state as AccountsLocationState | null)?.account;
  const [opened, setOpened] = useState<CustomerAccount | undefined>(handed);
  const [seen, setSeen] = useState(location.key);
  if (location.key !== seen) {
    setSeen(location.key);
    if (handed) setOpened(handed);
    if (handedSearch !== undefined) setSearch(handedSearch);
  }
  const actions = useAccountActions(setOpened);
  const { error, demoting, confirming, signedOut } = actions;
  const open = opened && { ...opened, ...rows?.find((one) => one.id === opened.id) };
  const openAccount = (account: CustomerAccount) => {
    actions.reset();
    setOpened(account);
  };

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
              <span className="truncate text-sm text-foreground-secondary">{account.email}</span>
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
            ...actions.rowActions(account),
          ]}
        />
      ),
      className: 'w-0 text-right',
    },
  ];

  const filtered = q !== '' || filter !== 'ALL';

  return (
    <Page
      title={t('accounts.title')}
      description={t('customers.accounts.lead')}
      actions={<SignUpModeLink />}
    >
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
        pending={actions.pending}
        error={error}
        signedOut={signedOut !== undefined && signedOut.id === open?.id}
        onGrant={actions.grant}
        onDemote={actions.demote}
        onSignOut={(account) => actions.confirm('signOut', account)}
        onSuspend={(account) => actions.confirm('suspend', account)}
        onReinstate={actions.reinstate}
        onDelete={(account) => actions.confirm('delete', account)}
        onRemoveAvatar={(account) => actions.confirm('removeAvatar', account)}
      />

      <AccountDialogs actions={actions} />
    </Page>
  );
}
