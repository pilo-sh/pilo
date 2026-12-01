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
import { formatDate, formatNumber } from '@/lib/format';
import { OrganizationCell } from '@/pages/customers/OrganizationCell';
import { offerName, priceLabel, shortDay } from '@/pages/customers/customers.helpers';
import { useDebouncedValue } from '@/pages/customers/customers.queries';
import { SalesToolbar } from './SalesToolbar';
import {
  SALES_SUBSCRIPTION_CARDS,
  SALES_SUBSCRIPTION_STATUSES,
  SALES_SUBSCRIPTION_TONES,
} from './sales.constants';
import { useSalesSubscriptions } from './sales.queries';
import type { SalesSubscription, SalesSubscriptionFilter } from './sales.types';

// Every subscription of the instance, all organizations together: counts per status, chips to
// filter by status, an offer and an organization search; a row opens its organization. Money
// figures come with analytics.
export function SalesSubscriptionsPage() {
  const { t, locale } = useI18n();
  const [status, setStatus] = useState<SalesSubscriptionFilter>('all');
  const [offer, setOffer] = useState('');
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search.trim());
  const query = useSalesSubscriptions({ status: status === 'all' ? '' : status, offer, q });
  const rows = query.data?.pages.flatMap((page) => page.items);
  const counts = query.data?.pages[0]?.counts;
  const total = counts
    ? SALES_SUBSCRIPTION_STATUSES.reduce((sum, one) => sum + counts[one], 0)
    : undefined;
  const filtered = status !== 'all' || offer !== '' || q !== '';

  // « Renews 14 Dec », « Grace ends 5 Dec », « Ends 1 Dec », « Ended 3 Nov ».
  const horizon = (one: SalesSubscription): string => {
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
      id: 'offer',
      header: t('sales.subscriptions.columns.offer'),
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
      id: 'price',
      header: t('sales.subscriptions.columns.price'),
      cell: (one) => priceLabel(t, locale, one.price),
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
        <span className="text-muted-foreground">{formatDate(locale, one.startedAt)}</span>
      ),
      className: 'whitespace-nowrap',
    },
    {
      id: 'horizon',
      header: t('sales.subscriptions.columns.horizon'),
      cell: (one) => <span className="text-muted-foreground">{horizon(one)}</span>,
      className: 'whitespace-nowrap',
    },
  ];

  const invalidSearch = query.error instanceof ApiError && query.error.status === 400;

  return (
    <Page title={t('sales.subscriptions.title')} description={t('sales.subscriptions.lead')}>
      {counts && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {SALES_SUBSCRIPTION_CARDS.map((card) => (
            <StatTile
              key={card}
              variant="card"
              size="sm"
              label={t(`sales.subscriptions.cards.${card}`)}
              value={formatNumber(locale, counts[card])}
            />
          ))}
        </div>
      )}

      <SalesToolbar
        messages="sales.subscriptions"
        statuses={[
          { id: 'all' as const, label: t('sales.subscriptions.status.all'), count: total },
          ...SALES_SUBSCRIPTION_STATUSES.map((one) => ({
            id: one,
            label: t(`sales.subscriptions.status.${one}`),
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
            {t('sales.subscriptions.searchInvalid')}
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
                ? { title: t('sales.subscriptions.noMatch') }
                : {
                    title: t('sales.empty.subscriptionsTitle'),
                    description: t('sales.subscriptions.none'),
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
              <p className="text-xs text-muted-foreground">
                {t('sales.subscriptions.newestFirst')}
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
