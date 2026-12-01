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
import { useCan } from '@/lib/roles';
import { OrganizationCell } from '@/pages/customers/OrganizationCell';
import { RefundPurchaseDialog } from '@/pages/customers/RefundPurchaseDialog';
import { offerName } from '@/pages/customers/customers.helpers';
import { useDebouncedValue } from '@/pages/customers/customers.queries';
import { SalesToolbar } from './SalesToolbar';
import {
  SALES_PURCHASE_CARDS,
  SALES_PURCHASE_STATUSES,
  SALES_PURCHASE_TONES,
} from './sales.constants';
import { useSalesPurchases } from './sales.queries';
import type { SalesPurchase, SalesPurchaseFilter } from './sales.types';

// Every one-time purchase of the instance, all organizations together: counts per status, chips
// to filter by status, an offer and an organization search; a row opens its organization. Owners
// and admins refund a purchase recorded in the console; one paid at checkout is refunded at the
// payment provider. Money figures come with analytics.
export function SalesPurchasesPage() {
  const { t, locale } = useI18n();
  const canWrite = useCan('write');
  const [status, setStatus] = useState<SalesPurchaseFilter>('all');
  const [offer, setOffer] = useState('');
  const [search, setSearch] = useState('');
  const [refunding, setRefunding] = useState<SalesPurchase>();
  const q = useDebouncedValue(search.trim());
  const query = useSalesPurchases({ status: status === 'all' ? '' : status, offer, q });
  const rows = query.data?.pages.flatMap((page) => page.items);
  const counts = query.data?.pages[0]?.counts;
  const total = counts
    ? SALES_PURCHASE_STATUSES.reduce((sum, one) => sum + counts[one], 0)
    : undefined;
  const filtered = status !== 'all' || offer !== '' || q !== '';

  const columns: DataColumn<SalesPurchase>[] = [
    {
      id: 'organization',
      header: t('sales.purchases.columns.organization'),
      cell: (one) => <OrganizationCell id={one.organization.id} organization={one.organization} />,
    },
    {
      id: 'item',
      header: t('sales.purchases.columns.item'),
      cell: (one) => (
        <div className="flex flex-col gap-0.5">
          <span>{offerName(t, one.offer, one.quantity)}</span>
          <span className="font-mono text-xs text-muted-foreground">
            {t('organizationCommerce.keyRevision', { key: one.offer.key, revision: one.revision })}
          </span>
        </div>
      ),
    },
    {
      id: 'amount',
      header: t('sales.purchases.columns.amount'),
      cell: (one) => formatMoney(locale, one.price.amount * one.quantity, one.price.currency),
      numeric: true,
      className: 'whitespace-nowrap',
    },
    {
      id: 'status',
      header: t('sales.purchases.columns.status'),
      cell: (one) => (
        <StatusBadge tone={SALES_PURCHASE_TONES[one.status]}>
          {t(`sales.purchases.status.${one.status}`)}
        </StatusBadge>
      ),
    },
    {
      id: 'date',
      header: t('sales.purchases.columns.date'),
      cell: (one) => (
        <div className="flex flex-col gap-0.5 text-muted-foreground">
          <span>{formatDateTime(locale, one.purchasedAt)}</span>
          <span className="text-xs">{t(`sales.purchases.origin.${one.management}`)}</span>
        </div>
      ),
      className: 'whitespace-nowrap',
    },
    {
      id: 'action',
      header: <span className="sr-only">{t('sales.purchases.columns.action')}</span>,
      className: 'text-right whitespace-nowrap',
      cell: (one) =>
        one.status !== 'completed' ? null : one.management === 'BILLING' ? (
          <span className="text-xs text-muted-foreground">
            {t('sales.purchases.paidByProvider')}
          </span>
        ) : canWrite ? (
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('organizationCommerce.refund.one', { name: one.offer.name })}
            onClick={() => setRefunding(one)}
          >
            {t('organizationCommerce.refund.action')}
          </Button>
        ) : null,
    },
  ];

  const invalidSearch = query.error instanceof ApiError && query.error.status === 400;

  return (
    <Page title={t('sales.purchases.title')} description={t('sales.purchases.lead')}>
      {counts && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {SALES_PURCHASE_CARDS.map((card) => (
            <StatTile
              key={card}
              variant="card"
              size="sm"
              label={t(`sales.purchases.cards.${card}`)}
              value={formatNumber(locale, counts[card])}
            />
          ))}
        </div>
      )}

      <SalesToolbar
        messages="sales.purchases"
        statuses={[
          { id: 'all' as const, label: t('sales.purchases.status.all'), count: total },
          ...SALES_PURCHASE_STATUSES.map((one) => ({
            id: one,
            label: t(`sales.purchases.status.${one}`),
            count: counts?.[one],
          })),
        ]}
        status={status}
        onStatus={setStatus}
        offer={offer}
        onOffer={setOffer}
        search={search}
        onSearch={setSearch}
      />

      {query.isError ? (
        invalidSearch ? (
          <p className="text-sm text-destructive" role="alert">
            {t('sales.purchases.searchInvalid')}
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
                ? { title: t('sales.purchases.noMatch') }
                : {
                    title: t('sales.empty.purchasesTitle'),
                    description: t('sales.purchases.none'),
                    action: (
                      <Button variant="outline" asChild>
                        <Link to={routePath('customerOrganizations')}>
                          {t('sales.empty.openOrganizations')}
                        </Link>
                      </Button>
                    ),
                  }
            }
          />
          {rows && rows.length > 0 && (
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">{t('sales.purchases.newestFirst')}</p>
              <LoadMore
                hasMore={query.hasNextPage}
                loading={query.isFetchingNextPage}
                onLoad={() => void query.fetchNextPage()}
              />
            </div>
          )}
        </>
      )}

      <RefundPurchaseDialog purchase={refunding} onClose={() => setRefunding(undefined)} />
    </Page>
  );
}
