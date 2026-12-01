import { useState } from 'react';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { ListToolbar, LoadMore } from '@/components/patterns/ListToolbar';
import { Page } from '@/components/patterns/Page';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { formatDate, formatNumber } from '@/lib/format';
import { OrganizationCell } from './OrganizationCell';
import { useDebouncedValue, useOrganizations } from './customers.queries';
import type { CustomerOrganization } from './customers.types';

// Every organization of the instance, newest first: found by id, owner email or name, opened by a
// click. A page at a time, then « Load more ».
export function OrganizationsPage() {
  const { t, locale } = useI18n();
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search.trim());
  const query = useOrganizations(q);
  const rows = query.data?.pages.flatMap((page) => page.items);

  const columns: DataColumn<CustomerOrganization>[] = [
    {
      id: 'organization',
      header: t('customers.organizations.columns.organization'),
      cell: (one) => (
        <OrganizationCell
          id={one.id}
          organization={{ name: one.name, ownerEmail: one.owner?.email ?? null }}
        />
      ),
    },
    {
      id: 'kind',
      header: t('customers.organizations.columns.kind'),
      cell: (one) => (
        <span className="text-muted-foreground">
          {t(`customers.organizations.kind.${one.kind}`)}
        </span>
      ),
      className: 'hidden sm:table-cell',
    },
    {
      id: 'members',
      header: t('customers.organizations.columns.members'),
      cell: (one) => formatNumber(locale, one.memberCount),
      numeric: true,
    },
    {
      id: 'created',
      header: t('customers.organizations.columns.created'),
      cell: (one) => (
        <span className="text-muted-foreground">{formatDate(locale, one.createdAt)}</span>
      ),
      className: 'whitespace-nowrap',
    },
  ];

  const invalidSearch = query.error instanceof ApiError && query.error.status === 400;

  return (
    <Page title={t('customerOrganizations.title')} description={t('customerOrganizations.lead')}>
      <ListToolbar
        search={search}
        onSearch={setSearch}
        placeholder={t('customerOrganizations.search')}
      />
      {query.isError ? (
        invalidSearch ? (
          <p className="text-sm text-destructive" role="alert">
            {t('customerOrganizations.searchInvalid')}
          </p>
        ) : (
          <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />
        )
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(one) => one.id}
            rowHref={(one) => routePath('customerOrganization', { organization: one.id })}
            loading={query.isPending}
            empty={
              q
                ? { title: t('customerOrganizations.noMatch', { query: q }) }
                : {
                    title: t('customers.organizations.emptyTitle'),
                    description: t('customerOrganizations.none'),
                  }
            }
          />
          {rows && rows.length > 0 && (
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                {t('customerOrganizations.newestFirst')}
              </p>
              <LoadMore
                hasMore={query.hasNextPage}
                loading={query.isFetchingNextPage}
                onLoad={() => void query.fetchNextPage()}
              />
            </div>
          )}
        </>
      )}
    </Page>
  );
}
