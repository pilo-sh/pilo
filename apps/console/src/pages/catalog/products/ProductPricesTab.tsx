import { Button } from '@shadcnstack/react/components/button';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Section } from '@/components/patterns/Page';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { ActiveBadge, InlineHeading } from '../CatalogParts';
import { useCatalogFormat } from '../catalog.format';
import { useMarkets, useProductCustomers, useSetPriceActive } from '../catalog.queries';
import { activeTwin, priceSections } from '../catalog.rules';
import type { CatalogProduct, CatalogPrice, PriceSection } from '../catalog.types';
import { PriceEditSheet } from './PriceEditSheet';

// A product's prices: the default ones (used where no market price exists, when the currency
// matches), then each market's. A price never changes: owners and admins withdraw it (its
// subscriptions keep it) or offer it again while no active price has its market and cadence.
// Only its trial and metadata change, in a sheet over the prices.
export function ProductPricesTab({ product }: { product: CatalogProduct }) {
  const { t, locale } = useI18n();
  const can = useCan('write');
  const format = useCatalogFormat();
  const markets = useMarkets();
  const toggle = useSetPriceActive();
  const customers = useProductCustomers(product.key);
  const [editing, setEditing] = useState<CatalogPrice>();
  const sections = priceSections(product, markets.data ?? []);
  const add = can ? (
    <Button asChild>
      <Link to={routePath('productPriceNew', { product: product.key })}>
        <Plus aria-hidden="true" />
        {t('product.prices.add')}
      </Link>
    </Button>
  ) : undefined;

  const editButton = (price: CatalogPrice) => (
    <Button
      variant="ghost"
      size="sm"
      aria-label={t('product.prices.editNamed', { price: format.priceName(price) })}
      onClick={() => setEditing(price)}
    >
      {t('product.prices.edit')}
    </Button>
  );

  // Under the amount: the cadence, the trial and how many metadata pairs the price has.
  const facts = (price: CatalogPrice) => {
    const pairs = Object.keys(price.metadata ?? {}).length;
    const held = customers.data?.prices.find((one) => one.priceId === price.id);
    const holders = held ? (price.type === 'recurring' ? held.subscriptions : held.purchases) : 0;
    return [
      format.cadence(price),
      ...(holders
        ? [
            t(
              price.type === 'recurring'
                ? 'product.customers.subscribers'
                : 'product.customers.buyers',
              holders,
              { count: holders },
            ),
          ]
        : []),
      ...(price.trialDays
        ? [t('product.prices.trial', price.trialDays, { count: price.trialDays })]
        : []),
      ...(pairs ? [t('product.prices.pairs', pairs, { count: pairs })] : []),
    ].join(' · ');
  };

  const toggleAction = (price: CatalogPrice) => {
    const blocker = price.active ? undefined : activeTwin(product, price);
    if (blocker) {
      return (
        <span className="text-xs text-foreground-secondary">
          {t('product.prices.withdrawFirst', { price: format.priceName(blocker) })}
        </span>
      );
    }
    const pending = toggle.isPending && toggle.variables?.id === price.id;
    return (
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        aria-label={t(
          price.active ? 'product.prices.withdrawNamed' : 'product.prices.offerAgainNamed',
          { price: format.priceName(price) },
        )}
        onClick={() => toggle.mutate({ id: price.id, active: !price.active })}
      >
        {t(price.active ? 'product.prices.withdraw' : 'product.prices.offerAgain')}
      </Button>
    );
  };

  const columns: DataColumn<CatalogPrice>[] = [
    // Fixed widths: the default table and each market's line up under one another.
    {
      id: 'amount',
      header: t('product.prices.amount'),
      className: 'w-[34%]',
      cell: (price) => (
        <span className="flex flex-col">
          <span
            className={
              price.active ? 'font-medium tabular-nums' : 'text-foreground-secondary tabular-nums'
            }
          >
            {format.amount(price)}
          </span>
          <span className="text-[13px] text-foreground-secondary">{facts(price)}</span>
        </span>
      ),
    },
    {
      id: 'status',
      header: t('products.status'),
      className: 'w-32',
      cell: (price) => (
        <ActiveBadge
          active={price.active}
          label={t(price.active ? 'product.prices.active' : 'product.prices.withdrawn')}
        />
      ),
    },
    {
      id: 'added',
      header: t('product.prices.added'),
      className: 'w-36 whitespace-nowrap tabular-nums text-foreground-secondary',
      cell: (price) => formatDate(locale, price.createdAt),
    },
    ...(can
      ? [
          {
            id: 'actions',
            header: <span className="sr-only">{t('product.prices.actions')}</span>,
            className: 'text-right',
            cell: (price: CatalogPrice) => (
              <span className="inline-flex items-center justify-end gap-1">
                {editButton(price)}
                {toggleAction(price)}
              </span>
            ),
          },
        ]
      : []),
  ];

  const heading = (section: PriceSection) => {
    if (!section.market) return t('product.prices.default');
    return section.market.name;
  };
  const lead = (section: PriceSection) => {
    if (!section.market) return t('product.prices.defaultLead');
    const market = markets.data?.find((one) => one.key === section.key);
    return market ? (
      <span title={market.countries.map(format.country).join(', ')}>
        {[market.key, market.currency, market.active ? '' : t('coverage.inactive')]
          .filter(Boolean)
          .join(' · ')}
      </span>
    ) : undefined;
  };

  return (
    <div className="flex flex-col gap-6">
      <Section
        title={t('product.prices.title')}
        description={t('product.prices.lead')}
        actions={add}
      >
        {toggle.error ? <ErrorAlert error={toggle.error} /> : null}
        {!sections.length && (
          <DataTable
            columns={columns}
            rows={[]}
            rowKey={(price) => price.id}
            empty={{ title: t('product.prices.empty'), action: add }}
          />
        )}
      </Section>
      {sections.map((section) => (
        <section key={section.key ?? 'default'} className="flex flex-col gap-2.5">
          <InlineHeading title={heading(section)} lead={lead(section)} />
          <DataTable
            columns={columns}
            rows={section.prices}
            rowKey={(price) => price.id}
            empty={{ title: t('product.prices.empty') }}
          />
        </section>
      ))}
      {editing && (
        <PriceEditSheet
          key={editing.id}
          price={editing}
          open
          onClose={() => setEditing(undefined)}
        />
      )}
    </div>
  );
}
