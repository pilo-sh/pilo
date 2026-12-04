import { Button } from '@shadcnstack/react/components/button';
import { CreditCard } from 'lucide-react';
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
import { formatDateTime, formatMoney } from '@/lib/format';
import { OrganizationCell } from '@/pages/customers/OrganizationCell';
import { productName } from '@/pages/customers/customers.helpers';
import { useDebouncedValue } from '@/pages/customers/customers.queries';
import { SalesStatusTiles } from './SalesStatusTiles';
import { SalesTable } from './SalesTable';
import { SalesExportButton } from './SalesExportButton';
import { SalesToolbar } from './SalesToolbar';
import { salesRange, sameFilters } from './sales.rules';
import {
  SALES_CHECKOUT_CAPTIONS,
  SALES_CHECKOUT_COUNT_KEYS,
  SALES_CHECKOUT_STATUSES,
  SALES_CHECKOUT_TONES,
  NO_RANGE,
} from './sales.constants';
import { useSalesCheckouts, useSalesExport } from './sales.queries';
import type { SalesCheckout, SalesCheckoutFilter, SalesCheckoutFilters } from './sales.types';

// Every checkout opened at the payment provider, all organizations together: counts per status,
// chips to filter by status and an organization search; a row opens its organization. Read only:
// a checkout moves at the provider, never from the console.
export function SalesCheckoutsPage() {
  const { t, locale } = useI18n();
  const [status, setStatus] = useState<SalesCheckoutFilter>('all');
  const [search, setSearch] = useState('');
  const [range, setRange] = useState<DateRange>(NO_RANGE);
  const q = useDebouncedValue(search.trim());
  const filters: SalesCheckoutFilters = {
    status: status === 'all' ? '' : status,
    q,
    ...salesRange(range),
  };
  const query = useSalesCheckouts(filters);
  const exporter = useSalesExport('checkouts');
  const rows = query.data?.pages.flatMap((page) => page.items);
  const counts = query.data?.pages[0]?.counts;
  const total = counts
    ? SALES_CHECKOUT_STATUSES.reduce((sum, one) => sum + counts[SALES_CHECKOUT_COUNT_KEYS[one]], 0)
    : undefined;
  const filtered = status !== 'all' || q !== '' || range.start !== undefined;
  // « mensuel », « tous les 3 mois »: how often a subscription checkout bills.
  const cadence = (one: SalesCheckout) =>
    (one.intervalCount ?? 1) > 1
      ? t(`product.prices.every.${one.interval}`, {
          count: one.intervalCount ?? 1,
        }).toLocaleLowerCase(locale)
      : t(`product.prices.per.${one.interval}`).toLocaleLowerCase(locale);
  const label = (one: SalesCheckout['status']) =>
    t(`sales.checkouts.status.${SALES_CHECKOUT_COUNT_KEYS[one]}`);

  const columns: DataColumn<SalesCheckout>[] = [
    {
      id: 'organization',
      header: t('sales.checkouts.columns.organization'),
      cell: (one) => <OrganizationCell id={one.organization.id} organization={one.organization} />,
    },
    {
      id: 'product',
      header: t('sales.checkouts.columns.product'),
      cell: (one) => (
        <div className="flex flex-col gap-0.5">
          <span>{productName(t, { name: one.productName }, one.quantity)}</span>
          <span className="text-xs text-foreground-secondary">
            {[t(`sales.checkouts.mode.${one.mode}`), ...(one.interval ? [cadence(one)] : [])].join(
              ' · ',
            )}
          </span>
        </div>
      ),
    },
    {
      id: 'amount',
      header: t('sales.checkouts.columns.amount'),
      // What it charges; under it, what a promotion code took off.
      cell: (one) => (
        <div className="flex flex-col items-end gap-0.5">
          <span>{formatMoney(locale, one.amount, one.currency)}</span>
          {one.trialDays !== null && (
            <span className="text-xs text-foreground-secondary">
              {t('sales.checkouts.trial', one.trialDays, { count: one.trialDays })}
            </span>
          )}
          {one.promotionCode && (
            <span className="text-xs text-foreground-secondary">
              {t('sales.checkouts.discount', {
                amount: formatMoney(locale, one.discountAmount, one.currency),
                code: one.promotionCode,
              })}
            </span>
          )}
        </div>
      ),
      numeric: true,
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
      id: 'started',
      header: t('sales.checkouts.columns.started'),
      // Its last change under it, once it moved at the provider.
      cell: (one) => (
        <div className="flex flex-col gap-0.5 text-foreground-secondary">
          <span>{formatDateTime(locale, one.createdAt)}</span>
          {one.updatedAt !== one.createdAt && (
            <span className="text-xs">
              {t('sales.checkouts.updatedAt', { date: formatDateTime(locale, one.updatedAt) })}
            </span>
          )}
        </div>
      ),
      className: 'whitespace-nowrap',
    },
    {
      id: 'session',
      header: t('sales.checkouts.columns.session'),
      // The provider's reference: the payment once paid, else the session.
      cell: (one) => {
        const reference = one.externalPaymentId ?? one.externalSessionId;
        return reference ? (
          <span
            className="block max-w-36 truncate font-mono text-xs text-foreground-secondary"
            title={reference}
          >
            {reference}
          </span>
        ) : (
          <span className="text-xs text-foreground-secondary">
            {t('sales.checkouts.noSession')}
          </span>
        );
      },
    },
  ];

  const invalidSearch = query.error instanceof ApiError && query.error.status === 400;

  return (
    <Page
      title={t('sales.checkouts.title')}
      description={t('sales.checkouts.lead')}
      actions={
        <SalesExportButton pending={exporter.isPending} onExport={() => exporter.mutate(filters)} />
      }
    >
      <div className="flex flex-col gap-3">
        <SalesStatusTiles
          label={t('sales.checkouts.statusFilter')}
          value={status}
          onValueChange={setStatus}
          tiles={[
            { id: 'all' as const, label: t('sales.checkouts.status.all'), count: total },
            ...SALES_CHECKOUT_STATUSES.map((one) => {
              const caption = SALES_CHECKOUT_CAPTIONS[one];
              return {
                id: one,
                label: label(one),
                count: counts?.[SALES_CHECKOUT_COUNT_KEYS[one]],
                caption: caption ? t(caption) : undefined,
                tone: SALES_CHECKOUT_TONES[one],
              };
            }),
          ]}
        />
        <SalesToolbar
          messages="sales.checkouts"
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
        invalidSearch={invalidSearch ? t('sales.checkouts.searchInvalid') : undefined}
        onRetry={() => void query.refetch()}
        filtered={filtered}
        onClearFilters={() => {
          setStatus('all');
          setSearch('');
        }}
        empty={{
          icon: CreditCard,
          title: t('sales.empty.checkoutsTitle'),
          description: t('sales.empty.checkoutsHint'),
          action: (
            <Button variant="outline" size="sm" asChild>
              <Link to={routePath('paymentSettings')}>{t('sales.checkouts.openPayments')}</Link>
            </Button>
          ),
        }}
        noMatch={t('sales.checkouts.noMatch')}
        hasMore={query.hasNextPage}
        loadingMore={query.isFetchingNextPage}
        onLoadMore={() => void query.fetchNextPage()}
        note={t('sales.checkouts.newestFirst')}
      />
    </Page>
  );
}
