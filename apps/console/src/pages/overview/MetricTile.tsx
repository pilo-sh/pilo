import { cn } from '@shadcnstack/react/lib/utils';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { TrendChart } from '@/components/patterns/TrendChart';
import { useI18n } from '@/i18n/i18n';
import { formatDate, formatMoney, formatNumber } from '@/lib/format';
import { formatPercent } from './overview.rules';
import type { MetricLine, MetricView } from './overview.types';

// A KPI card in Stripe's manner: its label with an arrow to its list on the right, the figure
// (one line per currency, never summed) with its change against the previous period, the
// caption, then the trend of the period with its axes, across the card's whole width.
export function MetricTile({ view, previous }: { view: MetricView; previous: string }) {
  const { t, locale } = useI18n();
  const label = t(`analytics.metrics.${view.id}`);
  const spark = view.spark;
  const currency = spark?.currency;
  const formatValue = (value: number) =>
    currency ? formatMoney(locale, value, currency) : formatNumber(locale, value);
  // Amounts come in minor units: the axis divides by the currency's own digits (none for JPY).
  const digits = currency
    ? (new Intl.NumberFormat(locale, { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2)
    : 0;
  const formatTick = (value: number) =>
    new Intl.NumberFormat(locale, {
      notation: 'compact',
      maximumFractionDigits: 1,
      ...(currency ? { style: 'currency', currency } : {}),
    }).format(value / 10 ** digits);

  return (
    <article className="flex h-full flex-col gap-4 rounded-card border border-border bg-card p-5">
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-medium text-foreground-secondary">{label}</h3>
          {view.route && (
            <Link
              to={routePath(view.route)}
              className="-me-1.5 -mt-1 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-foreground-secondary transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              aria-label={`${t('overview.viewAll')}: ${label}`}
              title={t('overview.viewAll')}
            >
              <ArrowUpRight className="size-4" aria-hidden="true" />
            </Link>
          )}
        </div>
        <MetricFigures
          lines={view.lines}
          deltaLabel={t('analytics.vsPrevious', { range: previous })}
        />
        {view.caption && <p className="text-[13px] text-foreground-secondary">{view.caption}</p>}
      </div>
      {spark ? (
        <div className="mt-auto">
          <TrendChart
            points={spark.points}
            kind={spark.kind}
            formatValue={formatValue}
            formatTick={formatTick}
            formatDay={(at) => formatDate(locale, at)}
            label={label}
          />
        </div>
      ) : (
        <p className="mt-auto text-[13px] text-foreground-secondary">{t('analytics.noTrend')}</p>
      )}
    </article>
  );
}

// A figure's lines (one per currency), each with its change: the first large, the others smaller.
export function MetricFigures({
  lines,
  deltaLabel,
  size = 'lg',
}: {
  lines: readonly MetricLine[];
  deltaLabel: string;
  // lg: a KPI card's figure; md: a figure in a strip.
  size?: 'lg' | 'md';
}) {
  const { locale } = useI18n();
  return (
    <div className="flex flex-col gap-0.5">
      {lines.map((line, index) => (
        <FigureLine
          key={line.key}
          line={line}
          className={
            index === 0
              ? size === 'lg'
                ? 'text-2xl'
                : 'text-xl'
              : size === 'lg'
                ? 'text-lg'
                : 'text-base'
          }
          deltaLabel={deltaLabel}
          delta={line.change.ratio === null ? null : formatPercent(locale, line.change.ratio, true)}
        />
      ))}
    </div>
  );
}

// One figure: the value, then its change in green or red (or grey when flat or unknown).
function FigureLine({
  line,
  className,
  delta,
  deltaLabel,
}: {
  line: MetricLine;
  className: string;
  delta: string | null;
  deltaLabel: string;
}) {
  const Arrow =
    line.change.trend === 'up'
      ? ArrowUpRight
      : line.change.trend === 'down'
        ? ArrowDownRight
        : null;
  return (
    <p className="flex flex-wrap items-baseline gap-x-2">
      <span className={cn('font-semibold tracking-tight text-foreground tabular-nums', className)}>
        {line.value}
      </span>
      {delta !== null && (
        <span
          className={cn(
            'inline-flex items-center gap-0.5 text-[13px] font-medium tabular-nums',
            line.change.tone === 'positive' && 'text-success-foreground',
            line.change.tone === 'negative' && 'text-destructive',
            line.change.tone === 'neutral' && 'text-foreground-secondary',
          )}
          title={deltaLabel}
        >
          {Arrow && <Arrow className="size-3.5" aria-hidden="true" />}
          {delta}
          <span className="sr-only"> {deltaLabel}</span>
        </span>
      )}
    </p>
  );
}
