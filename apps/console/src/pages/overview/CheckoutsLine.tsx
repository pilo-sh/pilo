import { Card } from '@shadcnstack/react/components/card';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { formatNumber } from '@/lib/format';
import { amountIn, currenciesOf, formatAmount } from './overview.rules';
import type { Analytics } from './overview.types';

// The period's checkouts in one line: started, paid, and what the expired ones left uncollected.
export function CheckoutsLine({ analytics }: { analytics: Analytics }) {
  const { t, locale } = useI18n();
  const { checkoutsStarted, checkoutsPaid, notCollected, currencies } = analytics;
  const shown = currenciesOf([notCollected.current], currencies);
  const uncollected =
    shown.length === 0
      ? formatAmount(locale, 0, undefined)
      : shown
          .map((currency) =>
            formatAmount(locale, amountIn(notCollected.current, currency), currency),
          )
          .join(' · ');
  const facts = [
    { id: 'started', value: formatNumber(locale, checkoutsStarted.current) },
    { id: 'paid', value: formatNumber(locale, checkoutsPaid.current) },
    { id: 'notCollected', value: uncollected },
  ] as const;

  return (
    <Card asChild size="none">
      <section aria-labelledby="checkouts-title">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <h3 id="checkouts-title" className="text-sm font-semibold">
            {t('analytics.checkouts.title')}
          </h3>
          <dl className="flex flex-1 flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            {facts.map((fact) => (
              <div key={fact.id} className="flex items-baseline gap-2">
                <dt className="text-muted-foreground">{t(`analytics.checkouts.${fact.id}`)}</dt>
                <dd className="font-medium tabular-nums">{fact.value}</dd>
              </div>
            ))}
          </dl>
          <Link
            to={routePath('salesCheckouts')}
            className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            aria-label={`${t('overview.viewAll')}: ${t('analytics.checkouts.title')}`}
          >
            {t('overview.viewAll')}
            <ArrowRight className="size-3" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </Card>
  );
}
