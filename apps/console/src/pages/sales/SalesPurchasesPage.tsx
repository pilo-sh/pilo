import { Button } from '@shadcnstack/react/components/button';
import { ShoppingBag } from 'lucide-react';
import type { DateRange } from '@shadcnstack/react/components/range-calendar';
import { useState } from 'react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { Page } from '@/components/patterns/Page';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { OrganizationCell } from '@/pages/customers/OrganizationCell';
import { RefundPurchaseDialog } from '@/pages/customers/RefundPurchaseDialog';
import { productName } from '@/pages/customers/customers.helpers';
import { useDebouncedValue } from '@/pages/customers/customers.queries';
import { SalesStatusTiles } from './SalesStatusTiles';
import { SalesTable } from './SalesTable';
import type { PurchaseStatus } from '@/pages/customers/customers.types';
import { SalesExportButton } from './SalesExportButton';
import { SalesToolbar } from './SalesToolbar';
import { salesRange, sameFilters } from './sales.rules';
import { NO_RANGE, SALES_PURCHASE_STATUSES, SALES_PURCHASE_TONES } from './sales.constants';
import { useSalesExport, useSalesPurchases } from './sales.queries';
import type { SalesPurchase, SalesPurchaseFilter, SalesFilters } from './sales.types';

// Every one-time purchase of the instance, all organizations together: counts per status, chips
// to filter by status, a product and an organization search; a row opens its organization. Owners
// and admins refund a purchase recorded in the console; one paid at checkout is refunded at the
// payment provider. Money figures come with analytics.
export function SalesPurchasesPage() {
  const { t, locale } = useI18n();
  const canWrite = useCan('write');
  const [status, setStatus] = useState<SalesPurchaseFilter>('all');
  const [product, setProduct] = useState('');
  const [search, setSearch] = useState('');
  const [range, setRange] = useState<DateRange>(NO_RANGE);
  const [refunding, setRefunding] = useState<SalesPurchase>();
  const q = useDebouncedValue(search.trim());
  const filters: SalesFilters<PurchaseStatus> = {
    status: status === 'all' ? '' : status,
    product,
    q,
    ...salesRange(range),
  };
  const query = useSalesPurchases(filters);
  const exporter = useSalesExport('purchases');
  const rows = query.data?.pages.flatMap((page) => page.items);
  const counts = query.data?.pages[0]?.counts;
  const total = counts
    ? SALES_PURCHASE_STATUSES.reduce((sum, one) => sum + counts[one], 0)
    : undefined;
  const filtered = status !== 'all' || product !== '' || q !== '' || range.start !== undefined;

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
          <span>{productName(t, one.product, one.quantity)}</span>
          <span className="font-mono text-xs text-foreground-secondary">
            {t('organizationCommerce.keyRevision', {
              key: one.product.key,
              revision: one.revision,
            })}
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
        <div className="flex flex-col gap-0.5 text-foreground-secondary">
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
          <span className="text-xs text-foreground-secondary">
            {t('sales.purchases.paidByProvider')}
          </span>
        ) : canWrite ? (
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('organizationCommerce.refund.one', { name: one.product.name })}
            onClick={() => setRefunding(one)}
          >
            {t('organizationCommerce.refund.action')}
          </Button>
        ) : null,
    },
  ];

  const invalidSearch = query.error instanceof ApiError && query.error.status === 400;

  return (
    <Page
      title={t('sales.purchases.title')}
      description={t('sales.purchases.lead')}
      actions={
        <SalesExportButton pending={exporter.isPending} onExport={() => exporter.mutate(filters)} />
      }
    >
      <div className="flex flex-col gap-3">
        <SalesStatusTiles
          label={t('sales.purchases.statusFilter')}
          value={status}
          onValueChange={setStatus}
          tiles={[
            {
              id: 'all' as const,
              label: t('sales.purchases.status.all'),
              count: total,
              caption: counts
                ? t('sales.purchases.captions.recent', counts.purchasedRecently, {
                    count: formatNumber(locale, counts.purchasedRecently),
                  })
                : undefined,
            },
            ...SALES_PURCHASE_STATUSES.map((one) => ({
              id: one,
              label: t(`sales.purchases.status.${one}`),
              count: counts?.[one],
              tone: SALES_PURCHASE_TONES[one],
            })),
          ]}
        />
        <SalesToolbar
          messages="sales.purchases"
          product={product}
          onProduct={setProduct}
          search={search}
          onSearch={setSearch}
          range={range}
          onRange={setRange}
        />
        {exporter.isError && sameFilters(exporter.variables, filters) && (
          <ErrorAlert error={exporter.error} />
        )}
      </div>

      <SalesTable
        columns={columns}
        rows={rows}
        rowKey={(one) => one.id}
        rowHref={(one) => routePath('customerOrganization', { organization: one.organization.id })}
        loading={query.isPending}
        error={query.isError ? query.error : undefined}
        invalidSearch={invalidSearch ? t('sales.purchases.searchInvalid') : undefined}
        onRetry={() => void query.refetch()}
        filtered={filtered}
        onClearFilters={() => {
          setStatus('all');
          setProduct('');
          setSearch('');
        }}
        empty={{
          icon: ShoppingBag,
          title: t('sales.empty.purchasesTitle'),
          description: t('sales.empty.purchasesHint'),
          action: (
            <Button variant="outline" size="sm" asChild>
              <Link to={routePath('customerOrganizations')}>
                {t('sales.empty.openOrganizations')}
              </Link>
            </Button>
          ),
        }}
        noMatch={t('sales.purchases.noMatch')}
        hasMore={query.hasNextPage}
        loadingMore={query.isFetchingNextPage}
        onLoadMore={() => void query.fetchNextPage()}
        note={t('sales.purchases.newestFirst')}
      />

      <RefundPurchaseDialog purchase={refunding} onClose={() => setRefunding(undefined)} />
    </Page>
  );
}
