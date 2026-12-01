import { Card } from '@shadcnstack/react/components/card';
import { useI18n } from '@/i18n/i18n';
import { MOVEMENT_IDS } from './overview.constants';
import { amountIn, currenciesOf, formatAmount } from './overview.rules';
import type { Analytics, Money } from './overview.types';

// How the MRR moved over the period (net = new + expansion − contraction − churned), then where
// it stands now: committed MRR and ARPU. One line per currency, never summed.
export function MrrMovementCard({ analytics, range }: { analytics: Analytics; range: string }) {
  const { t, locale } = useI18n();
  const { currencies, mrrMovement } = analytics;

  // Contraction and churned come as positive amounts that lower the MRR: shown as losses.
  const amounts = (list: Money[], lowers = false) => {
    const shown = currenciesOf([list], currencies);
    if (shown.length === 0) return [formatAmount(locale, 0, undefined)];
    return shown.map((currency) => {
      const amount = amountIn(list, currency);
      return formatAmount(locale, lowers && amount !== 0 ? -amount : amount, currency);
    });
  };

  return (
    <Card asChild size="none" className="overflow-hidden">
      <section aria-labelledby="movement-title">
        <header className="flex flex-wrap items-baseline gap-x-2 px-4 py-3">
          <h3 id="movement-title" className="text-sm font-semibold">
            {t('analytics.movement.title')}
          </h3>
          <p className="text-xs text-muted-foreground">{range}</p>
        </header>
        <dl className="grid grid-cols-2 gap-px border-y border-border bg-border sm:grid-cols-5">
          {MOVEMENT_IDS.map((id) => (
            <div key={id} className="flex flex-col gap-1 bg-card px-4 py-3">
              <dt className="text-xs text-muted-foreground">{t(`analytics.movement.${id}`)}</dt>
              {amounts(mrrMovement[id], id === 'contraction' || id === 'churned').map((value) => (
                <dd
                  key={value}
                  className={`text-sm tabular-nums ${id === 'net' ? 'font-semibold' : 'font-medium'}`}
                >
                  {value}
                </dd>
              ))}
            </div>
          ))}
        </dl>
        <dl className="grid grid-cols-1 gap-px bg-border sm:grid-cols-2">
          {(['committedMrr', 'arpu'] as const).map((id) => (
            <div key={id} className="flex flex-col gap-1 bg-card px-4 py-3">
              <dt className="text-xs text-muted-foreground">{t(`analytics.now.${id}.label`)}</dt>
              {amounts(analytics[id]).map((value) => (
                <dd key={value} className="text-sm font-medium tabular-nums">
                  {value}
                </dd>
              ))}
              <dd className="text-xs text-muted-foreground">
                {t(`analytics.now.${id}.description`)}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </Card>
  );
}
