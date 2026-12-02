import { cn } from '@shadcnstack/react/lib/utils';
import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { TrendChart } from '@/components/patterns/TrendChart';
import { useI18n } from '@/i18n/i18n';
import { formatDate, formatMoney, formatNumber } from '@/lib/format';
import { formatPercent } from './overview.rules';
import type { MetricLine, MetricView } from './overview.types';

// A KPI card: its label and list link, the figure (one line per currency, never summed) with its
// change against the previous period, the caption, then the trend of the period with its axes.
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
    <div className="flex h-full flex-col gap-3 p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-foreground-secondary">{label}</h3>
        {view.route && (
          <Link
            to={routePath(view.route)}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-brand-text hover:underline"
            aria-label={`${t('overview.viewAll')}: ${label}`}
          >
            {t('overview.viewAll')}
            <ArrowRight className="size-3" aria-hidden="true" />
          </Link>
        )}
      </div>
      <div className="flex flex-col gap-1">
        {view.lines.map((line, index) => (
          <FigureLine
            key={line.key}
            line={line}
            primary={index === 0}
            deltaLabel={t('analytics.vsPrevious', { range: previous })}
            delta={
              line.change.ratio === null ? null : formatPercent(locale, line.change.ratio, true)
            }
          />
        ))}
        {view.caption && <p className="text-xs text-muted-foreground">{view.caption}</p>}
      </div>
      {spark && (
        <div className="mt-auto pt-1">
          <TrendChart
            points={spark.points}
            kind={spark.kind}
            formatValue={formatValue}
            formatTick={formatTick}
            formatDay={(at) => formatDate(locale, at)}
            label={label}
          />
        </div>
      )}
    </div>
  );
}

// One figure: the value, then its change in green or red (or grey when flat or unknown).
function FigureLine({
  line,
  primary,
  delta,
  deltaLabel,
}: {
  line: MetricLine;
  primary: boolean;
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
    <p className="flex flex-wrap items-baseline gap-2">
      <span
        className={cn(
          'font-semibold tracking-tight text-foreground tabular-nums',
          primary ? 'text-2xl' : 'text-lg',
        )}
      >
        {line.value}
      </span>
      {delta !== null && (
        <span
          className={cn(
            'inline-flex items-center gap-0.5 text-xs font-medium tabular-nums',
            line.change.tone === 'positive' && 'text-success-foreground',
            line.change.tone === 'negative' && 'text-destructive',
            line.change.tone === 'neutral' && 'text-muted-foreground',
          )}
          title={deltaLabel}
        >
          {Arrow && <Arrow className="size-3" aria-hidden="true" />}
          {delta}
          <span className="sr-only"> {deltaLabel}</span>
        </span>
      )}
    </p>
  );
}
