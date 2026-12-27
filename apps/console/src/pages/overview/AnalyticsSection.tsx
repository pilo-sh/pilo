import { Button } from '@shadcnstack/react/components/button';
import { DateRangePicker } from '@shadcnstack/react/components/date-range-picker';
import { FilterTabs } from '@shadcnstack/react/components/filter-tabs';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import type { DateRange } from '@shadcnstack/react/components/range-calendar';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { ChartNoAxesColumn, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { routePath } from '@/app/routes';
import { EmptyState } from '@/components/patterns/EmptyState';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Section } from '@/components/patterns/Page';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { useCatalogProducts } from '@/pages/customers/customers.queries';
import { NO_RANGE } from '@/pages/sales/sales.constants';
import { CheckoutsLine } from './CheckoutsLine';
import { TrialsLine } from './TrialsLine';
import { MetricTile } from './MetricTile';
import { MrrMovementCard } from './MrrMovementCard';
import {
  ANALYTICS_INTERVALS,
  ANALYTICS_PERIODS,
  CHART_METRIC_IDS,
  DEFAULT_PERIOD,
  FROM_PARAM,
  INTERVAL_PARAM,
  PERIOD_PARAM,
  PRODUCT_PARAM,
  TO_PARAM,
} from './overview.constants';
import { useAnalytics } from './overview.queries';
import {
  analyticsQueryOf,
  formatRange,
  metricViews,
  previousRange,
  withTrials,
  withoutSales,
} from './overview.rules';
import type {
  Analytics,
  AnalyticsInterval,
  AnalyticsPeriod,
  AnalyticsQuery,
  MetricId,
} from './overview.types';

// The sales over a chosen period or range of days (kept in the address), against the previous span
// of the same length, by day, week or month and for one product or all: four KPI chart cards, the
// MRR movement with the churn, the checkouts with their conversion, and the free trials with theirs
// when there are any. Not shown to an admin whose role cannot read billing.
export function AnalyticsSection() {
  const { t, locale } = useI18n();
  const [params, setParams] = useSearchParams();
  const asked = analyticsQueryOf(params);
  const query = useAnalytics(asked);

  if (query.error instanceof ApiError && query.error.status === 403) return null;

  // Sets or removes the address's analytics keys, the rest kept.
  const change = (values: Readonly<Record<string, string | null>>) =>
    setParams(
      (current) => {
        const kept = new URLSearchParams(current);
        for (const [key, value] of Object.entries(values)) {
          if (value) kept.set(key, value);
          else kept.delete(key);
        }
        return kept;
      },
      { replace: true },
    );

  const selector = (
    <FilterTabs<AnalyticsPeriod | 'custom'>
      label={t('analytics.period')}
      value={asked.period ?? 'custom'}
      onValueChange={(next) =>
        change({
          [PERIOD_PARAM]: next === DEFAULT_PERIOD || next === 'custom' ? null : next,
          [FROM_PARAM]: null,
          [TO_PARAM]: null,
        })
      }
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
          className={`flex flex-col gap-4 transition-opacity ${query.isPlaceholderData ? 'opacity-60' : ''}`}
          aria-busy={query.isPlaceholderData}
        >
          <AnalyticsFilters asked={asked} onChange={change} />
          {query.isError && <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />}
          <AnalyticsBody analytics={data} />
        </div>
      ) : query.isError ? (
        <div className="flex flex-col gap-4">
          <AnalyticsFilters asked={asked} onChange={change} />
          <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />
        </div>
      ) : (
        <AnalyticsLoading label={t('analytics.loading')} />
      )}
    </Section>
  );
}

// Above the figures: a range of days in place of the period, the buckets' size and the product.
function AnalyticsFilters({
  asked,
  onChange,
}: {
  asked: AnalyticsQuery;
  onChange: (values: Readonly<Record<string, string | null>>) => void;
}) {
  const { t, locale } = useI18n();
  const products = useCatalogProducts();
  // The calendar keeps what is being picked; the address keeps the range once both days are.
  const [picking, setPicking] = useState<DateRange>(NO_RANGE);
  const custom = asked.period === null;
  const pick = (range: DateRange) => {
    setPicking(range);
    if (range.start && range.end) {
      onChange({
        [PERIOD_PARAM]: null,
        [FROM_PARAM]: range.start.toString(),
        [TO_PARAM]: range.end.toString(),
      });
    }
  };
  const clear = () => {
    setPicking(NO_RANGE);
    onChange({ [FROM_PARAM]: null, [TO_PARAM]: null });
  };
  const sorted = (products.data ?? []).toSorted((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex w-full items-center gap-1 sm:w-64">
        <DateRangePicker
          value={picking}
          onValueChange={pick}
          placeholder={
            custom
              ? formatRange(locale, `${asked.from}T00:00:00Z`, nextDay(asked.to))
              : t('analytics.range.pick')
          }
          locale={locale}
        />
        {custom && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="shrink-0"
            aria-label={t('analytics.range.clear')}
            onClick={clear}
          >
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
      <NativeSelect
        aria-label={t('analytics.interval.label')}
        value={asked.interval ?? ''}
        onChange={(event) => onChange({ [INTERVAL_PARAM]: event.target.value || null })}
        className="w-full sm:w-36"
      >
        <NativeSelectOption value="">{t('analytics.interval.auto')}</NativeSelectOption>
        {ANALYTICS_INTERVALS.map((id: AnalyticsInterval) => (
          <NativeSelectOption key={id} value={id}>
            {t(`analytics.interval.${id}`)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {sorted.length > 0 && (
        <NativeSelect
          aria-label={t('analytics.product.label')}
          value={asked.productId ?? ''}
          onChange={(event) => onChange({ [PRODUCT_PARAM]: event.target.value || null })}
          className="w-full sm:w-44"
        >
          <NativeSelectOption value="">{t('analytics.product.all')}</NativeSelectOption>
          {sorted.map((product) => (
            <NativeSelectOption key={product.id} value={product.id}>
              {product.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      )}
    </div>
  );
}

// The midnight after a UTC day (YYYY-MM-DD), the excluded end formatRange reads.
function nextDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString();
}

function AnalyticsBody({ analytics }: { analytics: Analytics }) {
  const { t, locale } = useI18n();
  if (withoutSales(analytics)) {
    return (
      <EmptyState
        icon={ChartNoAxesColumn}
        title={t('analytics.empty.title')}
        description={t('analytics.empty.description')}
        action={
          <Button asChild size="sm" variant="outline">
            <Link to={routePath('paymentSettings')}>{t('analytics.empty.action')}</Link>
          </Button>
        }
      />
    );
  }
  const range = formatRange(locale, analytics.from, analytics.to);
  const previous = previousRange(locale, analytics);
  const views = metricViews(analytics, locale, t);
  const charted = views.filter((view) => CHART_METRIC_IDS.includes(view.id));
  const rate = (id: MetricId) => views.find((view) => view.id === id);
  return (
    <>
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {charted.map((view) => (
          <li key={view.id}>
            <MetricTile view={view} previous={previous} />
          </li>
        ))}
      </ul>
      <MrrMovementCard
        analytics={analytics}
        range={range}
        churn={rate('churnRate')}
        previous={previous}
      />
      <CheckoutsLine
        analytics={analytics}
        conversion={rate('checkoutConversion')}
        previous={previous}
      />
      {withTrials(analytics) && (
        <TrialsLine
          analytics={analytics}
          conversion={rate('trialConversion')}
          previous={previous}
        />
      )}
    </>
  );
}

// Skeletons the size of the tiles, the movement and the checkouts line.
function AnalyticsLoading({ label }: { label: string }) {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label={label}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {CHART_METRIC_IDS.map((id) => (
          <Skeleton key={id} className="h-[268px] rounded-card" />
        ))}
      </div>
      <Skeleton className="h-52 w-full rounded-card" />
      <Skeleton className="h-28 w-full rounded-card" />
    </div>
  );
}
