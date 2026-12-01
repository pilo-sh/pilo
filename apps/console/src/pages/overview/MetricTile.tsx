import { Sparkline } from '@shadcnstack/react/components/sparkline';
import { StatTile } from '@shadcnstack/react/components/stat-tile';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { formatPercent } from './overview.rules';
import type { MetricLine, MetricView } from './overview.types';

// A KPI tile: one line per currency (never summed), each with its change against the previous
// period, then the caption and the sparkline of the period.
export function MetricTile({ view, previous }: { view: MetricView; previous: string }) {
  const { t, locale } = useI18n();
  const label = t(`analytics.metrics.${view.id}`);
  const last = view.lines.length - 1;

  const delta = (line: MetricLine) =>
    line.change.ratio === null ? '—' : formatPercent(locale, line.change.ratio, true);

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {view.lines.map((line, index) => (
            <StatTile
              key={line.key}
              size="sm"
              // Further currencies read as lines of the same figure: their label is for screen
              // readers only.
              label={index === 0 ? label : `${label} (${line.key})`}
              className={index === 0 ? undefined : '[&>[data-slot=stat-tile-label]]:sr-only'}
              value={line.value}
              delta={delta(line)}
              deltaLabel={t('analytics.vsPrevious', { range: previous })}
              {...(line.change.trend ? { trend: line.change.trend } : {})}
              tone={line.change.tone}
              {...(index === last && view.caption ? { caption: view.caption } : {})}
            />
          ))}
        </div>
        {view.route && (
          <Link
            to={routePath(view.route)}
            className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            aria-label={`${t('overview.viewAll')}: ${label}`}
          >
            {t('overview.viewAll')}
            <ArrowRight className="size-3" aria-hidden="true" />
          </Link>
        )}
      </div>
      {view.spark && (
        <div className="mt-auto flex items-end gap-2">
          <Sparkline
            values={view.spark.values}
            width={160}
            height={32}
            className="text-foreground"
          />
          {view.spark.currency && (
            <span className="text-xs text-muted-foreground">{view.spark.currency}</span>
          )}
        </div>
      )}
    </div>
  );
}
