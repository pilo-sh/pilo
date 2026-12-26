import { Button } from '@shadcnstack/react/components/button';
import { Repeat } from 'lucide-react';
import type { DateRange } from '@shadcnstack/react/components/range-calendar';
import { useState } from 'react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { Page } from '@/components/patterns/Page';
import { SubscriptionDiscountNote } from '@/pages/customers/SubscriptionDiscountNote';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { formatDate, formatNumber } from '@/lib/format';
import { OrganizationCell } from '@/pages/customers/OrganizationCell';
import { productName, priceLabel, shortDay } from '@/pages/customers/customers.helpers';
import { useDebouncedValue } from '@/pages/customers/customers.queries';
import { SalesStatusTiles } from './SalesStatusTiles';
import { SalesSubscriptionSheet } from './SalesSubscriptionSheet';
import { SalesTable } from './SalesTable';
import { SalesExportButton } from './SalesExportButton';
import { SalesToolbar } from './SalesToolbar';
import { salesRange, sameFilters } from './sales.rules';
import {
  SALES_SUBSCRIPTION_CAPTIONS,
  SALES_SUBSCRIPTION_STATUSES,
  SALES_SUBSCRIPTION_TONES,
  NO_RANGE,
} from './sales.constants';
import { useSalesExport, useSalesSubscriptions } from './sales.queries';
import type {
  SalesSubscription,
  SalesSubscriptionFilter,
  SalesFilters,
  SalesSubscriptionStatus,
} from './sales.types';

// Every subscription of the instance, all organizations together: status tiles with their
// counts that filter the list, a product and an organization search; a row opens the
// subscription's sheet, its organization a click away. Money figures come with analytics.
export function SalesSubscriptionsPage() {
  const { t, locale } = useI18n();
  const [status, setStatus] = useState<SalesSubscriptionFilter>('all');
  const [product, setProduct] = useState('');
  const [search, setSearch] = useState('');
  const [range, setRange] = useState<DateRange>(NO_RANGE);
  const [opened, setOpened] = useState<SalesSubscription>();
  const q = useDebouncedValue(search.trim());
  const filters: SalesFilters<SalesSubscriptionStatus> = {
    status: status === 'all' ? '' : status,
    product,
    q,
    ...salesRange(range),
  };
  const query = useSalesSubscriptions(filters);
  const exporter = useSalesExport('subscriptions');
  const rows = query.data?.pages.flatMap((page) => page.items);
  const counts = query.data?.pages[0]?.counts;
  const total = counts
    ? SALES_SUBSCRIPTION_STATUSES.reduce((sum, one) => sum + counts[one], 0)
    : undefined;
  const filtered = status !== 'all' || product !== '' || q !== '' || range.start !== undefined;

  // « Trial until 18 Dec », « Renews 14 Dec », « Grace ends 5 Dec », « Ends 1 Dec », « Ended 3 Nov ».
  const horizon = (one: SalesSubscription): string => {
    if (one.status === 'trialing' && one.trialEndsAt) {
      return t('sales.subscriptions.trialUntil', { date: shortDay(locale, one.trialEndsAt) });
    }
    if (one.status === 'past_due' && one.graceEndsAt) {
      return t('sales.subscriptions.graceEnds', { date: shortDay(locale, one.graceEndsAt) });
    }
    if ((one.status === 'active' || one.status === 'past_due') && one.renewsAt) {
      return t('sales.subscriptions.renews', { date: shortDay(locale, one.renewsAt) });
    }
    if (one.endsAt) {
      return t(`sales.subscriptions.${one.status === 'ended' ? 'ended' : 'ends'}`, {
        date: shortDay(locale, one.endsAt),
      });
    }
    return '';
  };

  const columns: DataColumn<SalesSubscription>[] = [
    {
      id: 'organization',
      header: t('sales.subscriptions.columns.organization'),
      cell: (one) => <OrganizationCell id={one.organization.id} organization={one.organization} />,
    },
    {
      id: 'product',
      header: t('sales.subscriptions.columns.product'),
      cell: (one) => (
        <div className="flex flex-col items-start gap-0.5">
          <button
            type="button"
            className="focus-ring rounded-sm text-left font-medium hover:underline"
            onClick={() => setOpened(one)}
          >
            {productName(t, one.product, one.quantity)}
          </button>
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
      id: 'price',
      header: t('sales.subscriptions.columns.price'),
      cell: (one) => (
        <div className="flex flex-col items-end gap-0.5">
          <span>{priceLabel(t, locale, one.price)}</span>
          <SubscriptionDiscountNote discount={one.discount} />
        </div>
      ),
      numeric: true,
      className: 'whitespace-nowrap',
    },
    {
      id: 'status',
      header: t('sales.subscriptions.columns.status'),
      cell: (one) => (
        <StatusBadge tone={SALES_SUBSCRIPTION_TONES[one.status]}>
          {t(`sales.subscriptions.status.${one.status}`)}
        </StatusBadge>
      ),
    },
    {
      id: 'started',
      header: t('sales.subscriptions.columns.started'),
      cell: (one) => (
        <span className="text-foreground-secondary">{formatDate(locale, one.startedAt)}</span>
      ),
      className: 'whitespace-nowrap',
    },
    {
      id: 'horizon',
      header: t('sales.subscriptions.columns.horizon'),
      cell: (one) => <span className="text-foreground-secondary">{horizon(one)}</span>,
      className: 'whitespace-nowrap',
    },
  ];

  const invalidSearch = query.error instanceof ApiError && query.error.status === 400;

  return (
    <Page
      title={t('sales.subscriptions.title')}
      description={t('sales.subscriptions.lead')}
      actions={
        <SalesExportButton pending={exporter.isPending} onExport={() => exporter.mutate(filters)} />
      }
    >
      <div className="flex flex-col gap-3">
        <SalesStatusTiles
          label={t('sales.subscriptions.statusFilter')}
          value={status}
          onValueChange={setStatus}
          tiles={[
            { id: 'all' as const, label: t('sales.subscriptions.status.all'), count: total },
            ...SALES_SUBSCRIPTION_STATUSES.map((one) => {
              const caption = SALES_SUBSCRIPTION_CAPTIONS[one];
              return {
                id: one,
                label: t(`sales.subscriptions.status.${one}`),
                count: counts?.[one],
                tone: SALES_SUBSCRIPTION_TONES[one],
                caption:
                  one === 'ended' && counts
                    ? t('sales.subscriptions.captions.endedRecently', counts.endedRecently, {
                        count: formatNumber(locale, counts.endedRecently),
                      })
                    : caption
                      ? t(caption)
                      : undefined,
              };
            }),
          ]}
        />
        <SalesToolbar
          messages="sales.subscriptions"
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
        onRowClick={setOpened}
        loading={query.isPending}
        error={query.isError ? query.error : undefined}
        invalidSearch={invalidSearch ? t('sales.subscriptions.searchInvalid') : undefined}
        onRetry={() => void query.refetch()}
        filtered={filtered}
        onClearFilters={() => {
          setStatus('all');
          setProduct('');
          setSearch('');
        }}
        empty={{
          icon: Repeat,
          title: t('sales.empty.subscriptionsTitle'),
          description: t('sales.empty.subscriptionsHint'),
          action: (
            <Button variant="outline" size="sm" asChild>
              <Link to={routePath('customerOrganizations')}>
                {t('sales.empty.openOrganizations')}
              </Link>
            </Button>
          ),
        }}
        noMatch={t('sales.subscriptions.noMatch')}
        hasMore={query.hasNextPage}
        loadingMore={query.isFetchingNextPage}
        onLoadMore={() => void query.fetchNextPage()}
        note={t('sales.subscriptions.newestFirst')}
      />
      <SalesSubscriptionSheet subscription={opened} onClose={() => setOpened(undefined)} />
    </Page>
  );
}
