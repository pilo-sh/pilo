import { Avatar, AvatarFallback, AvatarImage } from '@shadcnstack/react/components/avatar';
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
import { CircleCheck, SearchX, Users } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { DataTable } from '@/components/patterns/DataTable';
import { DetailsList } from '@/components/patterns/DetailsList';
import { EmptyState } from '@/components/patterns/EmptyState';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { ListToolbar, LoadMore } from '@/components/patterns/ListToolbar';
import { Page } from '@/components/patterns/Page';
import type { DataColumn, DetailItem } from '@/components/patterns/patterns.types';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { RowActions } from './RowActions';
import { ACCESS_FILTERS, ACCOUNT_ACCESS_TONES } from './customers.constants';
import { accountInitials, agoLabel, languageName, signInMethodLabel } from './customers.helpers';
import { useAccounts, useChangeAccess, useDebouncedValue } from './customers.queries';
import type { AccessFilter, CustomerAccount } from './customers.types';

// The application's users, newest first: search by the start of an email, keep one access level,
// open one for its details. Owners and admins give access to an account on the waitlist, or put
// it back there. The search stays in the page, never in the URL.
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
  // The open account: its row while the list holds it, else as it was opened (a filtered list
  // loses an account whose access changed).
  const [opened, setOpened] = useState<CustomerAccount>();
  const [demoting, setDemoting] = useState<CustomerAccount>();
  const open = opened && { ...opened, ...rows?.find((one) => one.id === opened.id) };
  const openAccount = (account: CustomerAccount) => {
    change.reset();
    setOpened(account);
  };
  const setAccess = (account: CustomerAccount, access: CustomerAccount['access']) =>
    change.mutateAsync({ id: account.id, access }).then((saved) => {
      setOpened((current) => (current?.id === saved.id ? { ...current, ...saved } : current));
    });
  const grant = (account: CustomerAccount) => void setAccess(account, 'GRANTED').catch(() => {});
  const accessActions = (account: CustomerAccount) =>
    !canWrite
      ? []
      : account.access === 'WAITLIST'
        ? [{ id: 'grant', label: t('accounts.giveAccess'), onSelect: () => grant(account) }]
        : [
            {
              id: 'waitlist',
              label: t('customers.accounts.backToWaitlist'),
              onSelect: () => setDemoting(account),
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
          <AccountAvatar account={account} className="size-8" />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{account.firstName || account.email}</span>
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
      cell: (account) => (
        <StatusBadge tone={ACCOUNT_ACCESS_TONES[account.access]}>
          {t(`accounts.access.${account.access}`)}
        </StatusBadge>
      ),
    },
    {
      id: 'verified',
      header: t('customers.accounts.columns.verified'),
      cell: (account) => <Verified verified={account.emailVerified} />,
    },
    {
      id: 'methods',
      header: t('customers.accounts.columns.methods'),
      cell: (account) => <MethodChips methods={account.signInMethods} />,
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
              onSelect: () => openAccount(account),
            },
            ...accessActions(account),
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

        {change.error && !open && !demoting ? <ErrorAlert error={change.error} /> : null}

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
                : filter !== 'ALL'
                  ? t('customers.accounts.noneWithAccess', {
                      access: t(`customers.accounts.filters.${filter}`),
                    })
                  : t('customers.accounts.emptyTitle')
            }
            description={
              filtered ? t('customers.accounts.noMatchLead') : t('customers.accounts.emptyLead')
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
        pending={change.isPending}
        error={change.error}
        onGrant={grant}
        onDemote={setDemoting}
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
        error={change.error}
        onConfirm={() => {
          if (!demoting) return;
          void setAccess(demoting, 'WAITLIST')
            .then(() => setDemoting(undefined))
            .catch(() => {});
        }}
      />
    </Page>
  );
}

function AccountAvatar({ account, className }: { account: CustomerAccount; className: string }) {
  return (
    <Avatar className={className} aria-hidden="true">
      {account.avatarUrl && <AvatarImage src={account.avatarUrl} alt="" />}
      <AvatarFallback className="text-xs font-semibold">{accountInitials(account)}</AvatarFallback>
    </Avatar>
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

// Sign-in methods as small chips: « Password », « Google ».
function MethodChips({ methods }: { methods: readonly string[] }) {
  const { t } = useI18n();
  if (!methods.length) {
    return <span className="text-foreground-secondary">{t('customers.accounts.noMethod')}</span>;
  }
  return (
    <span className="flex flex-wrap gap-1">
      {methods.map((method) => (
        <span
          key={method}
          className="inline-flex h-6 items-center rounded-md border border-border px-2 text-xs font-medium text-foreground-secondary"
        >
          {signInMethodLabel(t, method)}
        </span>
      ))}
    </span>
  );
}

// One account, from the right: who it is, its details, and the access action.
function AccountSheet({
  account,
  onClose,
  pending,
  error,
  onGrant,
  onDemote,
}: {
  account: CustomerAccount | undefined;
  onClose: () => void;
  pending: boolean;
  error: unknown;
  onGrant: (account: CustomerAccount) => void;
  onDemote: (account: CustomerAccount) => void;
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
          value: <MethodChips methods={account.signInMethods} />,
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
            <SheetHeader className="flex-row items-center gap-3">
              <AccountAvatar account={account} className="size-11" />
              <div className="flex min-w-0 flex-col gap-0.5">
                <SheetTitle className="truncate text-lg">
                  {account.firstName || account.email}
                </SheetTitle>
                <SheetDescription className="truncate">{account.email}</SheetDescription>
              </div>
            </SheetHeader>
            <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pb-4">
              <section className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-base font-semibold">{t('accounts.accessTitle')}</h2>
                  <StatusBadge tone={ACCOUNT_ACCESS_TONES[account.access]}>
                    {t(`accounts.access.${account.access}`)}
                  </StatusBadge>
                </div>
                <p className="text-sm text-foreground-secondary">
                  {t(`accounts.accessLead.${account.access}`)}
                </p>
                {error ? <ErrorAlert error={error} /> : null}
              </section>
              <DetailsList title={t('customers.accounts.details.title')} items={items} />
            </div>
            {canWrite && (
              <SheetFooter className="flex-row justify-end border-t border-border">
                {account.access === 'WAITLIST' ? (
                  <Button disabled={pending} onClick={() => onGrant(account)}>
                    {pending ? t('patterns.saving') : t('accounts.giveAccess')}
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
