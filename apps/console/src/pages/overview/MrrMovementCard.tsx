import { cn } from '@shadcnstack/react/lib/utils';
import { useI18n } from '@/i18n/i18n';
import { MOVEMENT_EFFECTS, MOVEMENT_IDS } from './overview.constants';
import { amountIn, currenciesOf, formatAmount } from './overview.rules';
import type { Analytics, Money } from './overview.types';

// How the MRR moved over the period (net = new + expansion − contraction − churned), as a strip of
// signed figures (gains in green, losses in red), then where it stands now: committed MRR and
// ARPU. One line per currency, never summed.
export function MrrMovementCard({ analytics, range }: { analytics: Analytics; range: string }) {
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
      className="overflow-hidden rounded-card border border-border"
    >
      <header className="flex flex-wrap items-baseline gap-x-2 border-b border-border px-4 py-3">
        <h3 id="movement-title" className="text-sm font-semibold">
          {t('analytics.movement.title')}
        </h3>
        <p className="text-[13px] text-foreground-secondary">{range}</p>
      </header>
      <dl className="grid grid-cols-2 gap-px border-b border-border bg-border sm:grid-cols-5">
        {MOVEMENT_IDS.map((id) => {
          const effect = MOVEMENT_EFFECTS[id];
          return (
            <div
              key={id}
              className={cn(
                'flex flex-col gap-1 bg-card px-4 py-3.5',
                effect === 'net' && 'col-span-2 sm:col-span-1',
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
      <dl className="grid grid-cols-1 gap-px bg-border sm:grid-cols-2">
        {(['committedMrr', 'arpu'] as const).map((id) => (
          <div key={id} className="flex flex-col gap-1 bg-card px-4 py-3.5">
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
            <dd className="text-[13px] text-foreground-secondary">
              {t(`analytics.now.${id}.description`)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
