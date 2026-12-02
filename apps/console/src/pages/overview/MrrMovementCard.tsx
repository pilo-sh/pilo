import { cn } from '@shadcnstack/react/lib/utils';
import { useI18n } from '@/i18n/i18n';
import { MetricFigures } from './MetricTile';
import { MOVEMENT_EFFECTS, MOVEMENT_IDS } from './overview.constants';
import { amountIn, currenciesOf, formatAmount } from './overview.rules';
import type { Analytics, MetricView, Money } from './overview.types';

// How the MRR moved over the period (net = new + expansion − contraction − churned), as a row of
// signed figures (gains in green, losses in red), then where it stands: committed MRR, ARPU and
// the period's churn rate. One line per currency, never summed.
export function MrrMovementCard({
  analytics,
  range,
  churn,
  previous,
}: {
  analytics: Analytics;
  range: string;
  churn: MetricView | undefined;
  previous: string;
}) {
  const { t, locale } = useI18n();
  const { currencies, mrrMovement } = analytics;

  // Each currency's amount, signed by its effect: contraction and churned come as positive
  // amounts that lower the MRR.
  const signed = (list: Money[], lowers: boolean) => {
    const shown = currenciesOf([list], currencies);
    if (shown.length === 0)
      return [{ key: '—', value: formatAmount(locale, 0, undefined), sign: 0 }];
    return shown.map((currency) => {
      const amount = amountIn(list, currency);
      const value = lowers && amount !== 0 ? -amount : amount;
      const text = formatAmount(locale, value, currency);
      return { key: currency, value: value > 0 ? `+${text}` : text, sign: Math.sign(value) };
    });
  };
  const plain = (list: Money[]) => {
    const shown = currenciesOf([list], currencies);
    if (shown.length === 0) return [formatAmount(locale, 0, undefined)];
    return shown.map((currency) => formatAmount(locale, amountIn(list, currency), currency));
  };

  return (
    <section
      aria-labelledby="movement-title"
      className="flex flex-col gap-5 rounded-card border border-border bg-card p-5"
    >
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 id="movement-title" className="text-sm font-medium text-foreground-secondary">
          {t('analytics.movement.title')}
        </h3>
        <p className="text-[13px] text-foreground-secondary tabular-nums">{range}</p>
      </header>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-5">
        {MOVEMENT_IDS.map((id) => {
          const effect = MOVEMENT_EFFECTS[id];
          return (
            <div
              key={id}
              className={cn(
                'flex min-w-0 flex-col gap-1',
                effect === 'net' && 'col-span-2 border-border sm:col-span-1 sm:border-s sm:ps-6',
              )}
            >
              <dt className="text-[13px] font-medium text-foreground-secondary">
                {t(`analytics.movement.${id}`)}
              </dt>
              {signed(mrrMovement[id], effect === 'loss').map((line, index) => (
                <dd
                  key={line.key}
                  className={cn(
                    'font-semibold tracking-tight tabular-nums',
                    index === 0 ? 'text-xl' : 'text-base',
                    line.sign > 0 && 'text-success-foreground',
                    line.sign < 0 && 'text-destructive',
                    line.sign === 0 && 'text-foreground-secondary',
                  )}
                >
                  {line.value}
                </dd>
              ))}
            </div>
          );
        })}
      </dl>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-4 border-t border-border pt-4 sm:grid-cols-3">
        {(['committedMrr', 'arpu'] as const).map((id) => (
          <div key={id} className="flex min-w-0 flex-col gap-1">
            <dt className="text-[13px] font-medium text-foreground-secondary">
              {t(`analytics.now.${id}.label`)}
            </dt>
            {plain(analytics[id]).map((value, index) => (
              <dd
                key={value}
                className={cn(
                  'font-semibold tracking-tight text-foreground tabular-nums',
                  index === 0 ? 'text-xl' : 'text-base',
                )}
              >
                {value}
              </dd>
            ))}
            <dd className="text-[13px] text-pretty text-foreground-secondary">
              {t(`analytics.now.${id}.description`)}
            </dd>
          </div>
        ))}
        {churn && (
          <div className="flex min-w-0 flex-col gap-1">
            <dt className="text-[13px] font-medium text-foreground-secondary">
              {t('analytics.metrics.churnRate')}
            </dt>
            <dd>
              <MetricFigures
                lines={churn.lines}
                size="md"
                deltaLabel={t('analytics.vsPrevious', { range: previous })}
              />
            </dd>
            {churn.caption && (
              <dd className="text-[13px] text-pretty text-foreground-secondary">{churn.caption}</dd>
            )}
          </div>
        )}
      </dl>
    </section>
  );
}
