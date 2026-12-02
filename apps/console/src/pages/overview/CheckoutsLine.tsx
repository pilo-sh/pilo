import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { formatNumber } from '@/lib/format';
import { MetricFigures } from './MetricTile';
import { amountIn, currenciesOf, formatAmount } from './overview.rules';
import type { Analytics, MetricView } from './overview.types';

// The period's checkouts as one row of figures: started, paid, their conversion (with its
// change) and what the expired ones left uncollected (one line per currency), with an arrow to
// the list.
export function CheckoutsLine({
  analytics,
  conversion,
  previous,
}: {
  analytics: Analytics;
  conversion: MetricView | undefined;
  previous: string;
}) {
  const { t, locale } = useI18n();
  const { checkoutsStarted, checkoutsPaid, notCollected, currencies } = analytics;
  const shown = currenciesOf([notCollected.current], currencies);
  const uncollected =
    shown.length === 0
      ? [formatAmount(locale, 0, undefined)]
      : shown.map((currency) =>
          formatAmount(locale, amountIn(notCollected.current, currency), currency),
        );
  const title = t('analytics.checkouts.title');

  const plain = (id: string, values: readonly string[]) => (
    <div key={id} className="flex min-w-0 flex-col gap-1">
      <dt className="text-[13px] font-medium text-foreground-secondary">
        {t(`analytics.checkouts.${id}`)}
      </dt>
      {values.map((value, index) => (
        <dd
          key={value}
          className={`font-semibold tracking-tight text-foreground tabular-nums ${index === 0 ? 'text-xl' : 'text-base'}`}
        >
          {value}
        </dd>
      ))}
    </div>
  );

  return (
    <section
      aria-labelledby="checkouts-title"
      className="flex flex-col gap-5 rounded-card border border-border bg-card p-5"
    >
      <header className="flex items-center justify-between gap-3">
        <h3 id="checkouts-title" className="text-sm font-medium text-foreground-secondary">
          {title}
        </h3>
        <Link
          to={routePath('salesCheckouts')}
          className="-me-1.5 -my-1 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-foreground-secondary transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          aria-label={`${t('overview.viewAll')}: ${title}`}
          title={t('overview.viewAll')}
        >
          <ArrowUpRight className="size-4" aria-hidden="true" />
        </Link>
      </header>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        {plain('started', [formatNumber(locale, checkoutsStarted.current)])}
        {plain('paid', [formatNumber(locale, checkoutsPaid.current)])}
        {conversion && (
          <div className="flex min-w-0 flex-col gap-1">
            <dt className="text-[13px] font-medium text-foreground-secondary">
              {t('analytics.checkouts.conversion')}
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
        {plain('notCollected', uncollected)}
      </dl>
    </section>
  );
}
