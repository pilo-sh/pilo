import { Button } from '@shadcnstack/react/components/button';
import { Card } from '@shadcnstack/react/components/card';
import { FilterTabs } from '@shadcnstack/react/components/filter-tabs';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { Link, useSearchParams } from 'react-router';
import { routePath } from '@/app/routes';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Section } from '@/components/patterns/Page';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { CheckoutsLine } from './CheckoutsLine';
import { MetricTile } from './MetricTile';
import { MrrMovementCard } from './MrrMovementCard';
import { ANALYTICS_PERIODS, DEFAULT_PERIOD, METRIC_IDS, PERIOD_PARAM } from './overview.constants';
import { useAnalytics } from './overview.queries';
import { formatRange, metricViews, periodOf, previousRange, withoutSales } from './overview.rules';
import type { Analytics, AnalyticsPeriod } from './overview.types';

// The sales over a chosen period (kept in the address), against the previous one: KPI tiles, the
// MRR movement and the checkouts. Not shown to an admin whose role cannot read billing.
export function AnalyticsSection() {
  const { t, locale } = useI18n();
  const [params, setParams] = useSearchParams();
  const period = periodOf(params.get(PERIOD_PARAM));
  const query = useAnalytics(period);

  if (query.error instanceof ApiError && query.error.status === 403) return null;

  const choose = (next: AnalyticsPeriod) =>
    setParams(
      (current) => {
        const kept = new URLSearchParams(current);
        if (next === DEFAULT_PERIOD) kept.delete(PERIOD_PARAM);
        else kept.set(PERIOD_PARAM, next);
        return kept;
      },
      { replace: true },
    );

  const selector = (
    <FilterTabs
      label={t('analytics.period')}
      value={period}
      onValueChange={choose}
      options={ANALYTICS_PERIODS.map((id) => ({ id, label: t(`analytics.periods.${id}`) }))}
    />
  );

  const data = query.data;
  return (
    <Section
      title={t('overview.sales')}
      description={data ? formatRange(locale, data.from, data.to) : undefined}
      actions={selector}
    >
      {data ? (
        <div
          className={`flex flex-col gap-3 transition-opacity ${query.isPlaceholderData ? 'opacity-60' : ''}`}
          aria-busy={query.isPlaceholderData}
        >
          {query.isError && <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />}
          <AnalyticsBody analytics={data} />
        </div>
      ) : query.isError ? (
        <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <AnalyticsLoading label={t('analytics.loading')} />
      )}
    </Section>
  );
}

function AnalyticsBody({ analytics }: { analytics: Analytics }) {
  const { t, locale } = useI18n();
  if (withoutSales(analytics)) {
    return (
      <Card size="none">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="text-sm font-medium">{t('analytics.empty.title')}</p>
            <p className="text-xs text-muted-foreground">{t('analytics.empty.description')}</p>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link to={routePath('paymentSettings')}>{t('analytics.empty.action')}</Link>
          </Button>
        </div>
      </Card>
    );
  }
  const range = formatRange(locale, analytics.from, analytics.to);
  const previous = previousRange(locale, analytics);
  return (
    <>
      <Card size="none" className="overflow-hidden">
        <ul className="grid grid-cols-1 gap-px bg-border md:grid-cols-2 xl:grid-cols-3">
          {metricViews(analytics, locale, t).map((view) => (
            <li key={view.id} className="bg-card">
              <MetricTile view={view} previous={previous} />
            </li>
          ))}
        </ul>
      </Card>
      <MrrMovementCard analytics={analytics} range={range} />
      <CheckoutsLine analytics={analytics} />
    </>
  );
}

// Skeletons the size of the tiles, the movement and the checkouts line.
function AnalyticsLoading({ label }: { label: string }) {
  return (
    <div className="flex flex-col gap-3" role="status" aria-label={label}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {METRIC_IDS.map((id) => (
          <Skeleton key={id} className="h-40" />
        ))}
      </div>
      <Skeleton className="h-36 w-full" />
      <Skeleton className="h-12 w-full" />
    </div>
  );
}
