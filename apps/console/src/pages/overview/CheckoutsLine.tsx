import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { formatNumber } from '@/lib/format';
import { amountIn, currenciesOf, formatAmount } from './overview.rules';
import type { Analytics } from './overview.types';

// The period's checkouts as a strip of figures: started, paid, and what the expired ones left
// uncollected (one line per currency), with the list behind « View all ».
export function CheckoutsLine({ analytics }: { analytics: Analytics }) {
  const { t, locale } = useI18n();
  const { checkoutsStarted, checkoutsPaid, notCollected, currencies } = analytics;
  const shown = currenciesOf([notCollected.current], currencies);
  const uncollected =
    shown.length === 0
      ? [formatAmount(locale, 0, undefined)]
      : shown.map((currency) =>
          formatAmount(locale, amountIn(notCollected.current, currency), currency),
        );
  const facts = [
    { id: 'started', values: [formatNumber(locale, checkoutsStarted.current)] },
    { id: 'paid', values: [formatNumber(locale, checkoutsPaid.current)] },
    { id: 'notCollected', values: uncollected },
  ] as const;

  return (
    <section
      aria-labelledby="checkouts-title"
      className="overflow-hidden rounded-card border border-border"
    >
      <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h3 id="checkouts-title" className="text-sm font-semibold">
          {t('analytics.checkouts.title')}
        </h3>
        <Link
          to={routePath('salesCheckouts')}
          className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-brand-text hover:underline"
          aria-label={`${t('overview.viewAll')}: ${t('analytics.checkouts.title')}`}
        >
          {t('overview.viewAll')}
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </header>
      <dl className="grid grid-cols-1 gap-px bg-border sm:grid-cols-3">
        {facts.map((fact) => (
          <div key={fact.id} className="flex flex-col gap-1 bg-card px-4 py-3.5">
            <dt className="text-[13px] font-medium text-foreground-secondary">
              {t(`analytics.checkouts.${fact.id}`)}
            </dt>
            {fact.values.map((value, index) => (
              <dd
                key={value}
                className={`font-semibold tracking-tight text-foreground tabular-nums ${index === 0 ? 'text-xl' : 'text-base'}`}
              >
                {value}
              </dd>
            ))}
          </div>
        ))}
      </dl>
    </section>
  );
}
