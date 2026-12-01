import { DataTable } from '@/components/patterns/DataTable';
import { useI18n } from '@/i18n/i18n';
import { compareRules, formatCredits, ruleTarget, sortedDimensions } from './usage.rules';
import type { PricingRule } from './usage.types';

// A pricing version's rules, read only: the meter, its conditions (« Any event » without), the
// credits per unit and the priority.
export function RulesTable({ rules }: { rules: readonly PricingRule[] }) {
  const { t, locale } = useI18n();
  return (
    <DataTable<PricingRule>
      columns={[
        {
          id: 'meter',
          header: t('pricing.meter'),
          className: 'w-48',
          cell: (rule) => <span className="font-mono text-sm">{rule.meter}</span>,
        },
        {
          id: 'when',
          header: t('pricing.when'),
          className: 'whitespace-normal',
          cell: (rule) => <Conditions dimensions={rule.dimensions} />,
        },
        {
          id: 'rate',
          header: t('pricing.rate'),
          numeric: true,
          className: 'w-36 font-medium',
          cell: (rule) => formatCredits(locale, rule.rate),
        },
        {
          id: 'priority',
          header: t('pricing.priority'),
          numeric: true,
          className: 'w-24 text-muted-foreground',
          cell: (rule) => rule.priority,
        },
      ]}
      rows={rules.toSorted(compareRules)}
      rowKey={ruleTarget}
      empty={{ title: t('pricing.noRule') }}
    />
  );
}

// A rule's conditions as tags, or « Any event ».
export function Conditions({ dimensions }: { dimensions: Record<string, string> }) {
  const { t } = useI18n();
  const entries = sortedDimensions(dimensions);
  if (!entries.length) {
    return <span className="text-xs text-muted-foreground">{t('pricing.anyEvent')}</span>;
  }
  return (
    <ul className="flex flex-wrap gap-1.5">
      {entries.map(([key, value]) => (
        <li key={key} className="rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs">
          {key} = {value}
        </li>
      ))}
    </ul>
  );
}
