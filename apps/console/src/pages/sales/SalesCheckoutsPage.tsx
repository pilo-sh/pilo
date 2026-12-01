import { Button } from '@shadcnstack/react/components/button';
import { StatTile } from '@shadcnstack/react/components/stat-tile';
import { useState } from 'react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { LoadMore } from '@/components/patterns/ListToolbar';
import { Page } from '@/components/patterns/Page';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { OrganizationCell } from '@/pages/customers/OrganizationCell';
import { offerName } from '@/pages/customers/customers.helpers';
import { useDebouncedValue } from '@/pages/customers/customers.queries';
import { SalesToolbar } from './SalesToolbar';
import {
  SALES_CHECKOUT_COUNT_KEYS,
  SALES_CHECKOUT_STATUSES,
  SALES_CHECKOUT_TONES,
} from './sales.constants';
import { useSalesCheckouts } from './sales.queries';
import type { SalesCheckout, SalesCheckoutFilter } from './sales.types';

// Every checkout opened at the payment provider, all organizations together: counts per status,
// chips to filter by status and an organization search; a row opens its organization. Read only:
// a checkout moves at the provider, never from the console.
export function SalesCheckoutsPage() {
  const { t, locale } = useI18n();
  const [status, setStatus] = useState<SalesCheckoutFilter>('all');
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search.trim());
  const query = useSalesCheckouts({ status: status === 'all' ? '' : status, q });
  const rows = query.data?.pages.flatMap((page) => page.items);
  const counts = query.data?.pages[0]?.counts;
  const total = counts
    ? SALES_CHECKOUT_STATUSES.reduce((sum, one) => sum + counts[SALES_CHECKOUT_COUNT_KEYS[one]], 0)
    : undefined;
  const filtered = status !== 'all' || q !== '';
  const label = (one: SalesCheckout['status']) =>
    t(`sales.checkouts.status.${SALES_CHECKOUT_COUNT_KEYS[one]}`);

  const columns: DataColumn<SalesCheckout>[] = [
    {
      id: 'organization',
      header: t('sales.checkouts.columns.organization'),
      cell: (one) => <OrganizationCell id={one.organization.id} organization={one.organization} />,
    },
    {
      id: 'offer',
      header: t('sales.checkouts.columns.offer'),
      // The provider's reference under the offer: the payment once paid, else the session.
      cell: (one) => {
        const reference = one.externalPaymentId ?? one.externalSessionId;
        return (
          <div className="flex min-w-0 flex-col gap-0.5">
            <span>{offerName(t, { name: one.offerName }, one.quantity)}</span>
            {reference ? (
              <span
                className="max-w-56 truncate font-mono text-xs text-muted-foreground"
                title={reference}
              >
                {reference}
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">
                {t('sales.checkouts.noSession')}
              </span>
            )}
          </div>
        );
      },
    },
    {
      id: 'amount',
      header: t('sales.checkouts.columns.amount'),
      cell: (one) => formatMoney(locale, one.amount, one.currency),
      numeric: true,
      className: 'whitespace-nowrap',
    },
    {
      id: 'mode',
      header: t('sales.checkouts.columns.mode'),
      cell: (one) => (
        <span className="text-muted-foreground">{t(`sales.checkouts.mode.${one.mode}`)}</span>
      ),
      className: 'whitespace-nowrap',
    },
    {
      id: 'status',
      header: t('sales.checkouts.columns.status'),
      cell: (one) => (
        <StatusBadge tone={SALES_CHECKOUT_TONES[one.status]}>{label(one.status)}</StatusBadge>
      ),
    },
    {
      id: 'created',
      header: t('sales.checkouts.columns.created'),
      cell: (one) => (
        <span className="text-muted-foreground">{formatDateTime(locale, one.createdAt)}</span>
      ),
      className: 'whitespace-nowrap',
    },
    {
      id: 'updated',
      header: t('sales.checkouts.columns.updated'),
      cell: (one) => (
        <span className="text-muted-foreground">{formatDateTime(locale, one.updatedAt)}</span>
      ),
      className: 'whitespace-nowrap',
    },
  ];

  const invalidSearch = query.error instanceof ApiError && query.error.status === 400;

  return (
    <Page title={t('sales.checkouts.title')} description={t('sales.checkouts.lead')}>
      {counts && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {SALES_CHECKOUT_STATUSES.map((one) => (
            <StatTile
              key={one}
              variant="card"
              size="sm"
              label={label(one)}
              value={formatNumber(locale, counts[SALES_CHECKOUT_COUNT_KEYS[one]])}
            />
          ))}
        </div>
      )}

      <SalesToolbar
        messages="sales.checkouts"
        statuses={[
          { id: 'all' as const, label: t('sales.checkouts.status.all'), count: total },
          ...SALES_CHECKOUT_STATUSES.map((one) => ({
            id: one,
            label: label(one),
            count: counts?.[SALES_CHECKOUT_COUNT_KEYS[one]],
          })),
        ]}
        status={status}
        onStatus={setStatus}
        search={search}
        onSearch={setSearch}
      />

      {query.isError ? (
        invalidSearch ? (
          <p className="text-sm text-destructive" role="alert">
            {t('sales.checkouts.searchInvalid')}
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
            rowHref={(one) =>
              routePath('customerOrganization', { organization: one.organization.id })
            }
            loading={query.isPending}
            empty={
              filtered
                ? { title: t('sales.checkouts.noMatch') }
                : {
                    title: t('sales.empty.checkoutsTitle'),
                    description: t('sales.checkouts.none'),
                    action: (
                      <Button variant="outline" asChild>
                        <Link to={routePath('paymentSettings')}>
                          {t('sales.checkouts.openPayments')}
                        </Link>
                      </Button>
                    ),
                  }
            }
          />
          {rows && rows.length > 0 && (
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">{t('sales.checkouts.newestFirst')}</p>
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
