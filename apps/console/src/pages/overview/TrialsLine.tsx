import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { formatNumber } from '@/lib/format';
import { MetricFigures } from './MetricTile';
import type { Analytics, MetricView } from './overview.types';

// The period's free trials as one row of figures: started, turned into a paid subscription, and
// that conversion with its change, with an arrow to the subscriptions.
export function TrialsLine({
  analytics,
  conversion,
  previous,
}: {
  analytics: Analytics;
  conversion: MetricView | undefined;
  previous: string;
}) {
  const { t, locale } = useI18n();
  const title = t('analytics.trials.title');
  const plain = (id: string, value: number) => (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-[13px] font-medium text-foreground-secondary">
        {t(`analytics.trials.${id}`)}
      </dt>
      <dd className="text-xl font-semibold tracking-tight text-foreground tabular-nums">
        {formatNumber(locale, value)}
      </dd>
    </div>
  );

  return (
    <section
      aria-labelledby="trials-title"
      className="flex flex-col gap-5 rounded-card border border-border bg-card p-5"
    >
      <header className="flex items-center justify-between gap-3">
        <h3 id="trials-title" className="text-sm font-medium text-foreground-secondary">
          {title}
        </h3>
        <Link
          to={routePath('salesSubscriptions')}
          className="-me-1.5 -my-1 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-foreground-secondary transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          aria-label={`${t('overview.viewAll')}: ${title}`}
          title={t('overview.viewAll')}
        >
          <ArrowUpRight className="size-4" aria-hidden="true" />
        </Link>
      </header>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        {plain('started', analytics.trialsStarted.current)}
        {plain('converted', analytics.trialConversions.current)}
        {conversion && (
          <div className="flex min-w-0 flex-col gap-1">
            <dt className="text-[13px] font-medium text-foreground-secondary">
              {t('analytics.trials.conversion')}
            </dt>
            <dd>
              <MetricFigures
                lines={conversion.lines}
                size="md"
                deltaLabel={t('analytics.vsPrevious', { range: previous })}
              />
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
