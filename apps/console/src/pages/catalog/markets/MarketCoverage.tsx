import { Badge } from '@shadcnstack/react/components/badge';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { KeyText, NameCell } from '../CatalogParts';
import { PRODUCT_KIND_ICONS } from '../catalog.constants';
import { useCatalogFormat } from '../catalog.format';
import { useMarkets, useProducts, usePriceMappings } from '../catalog.queries';
import { coveragePrices, defaultCurrencies } from '../catalog.rules';
import type { CatalogMarket, CatalogProduct, CoveragePrice } from '../catalog.types';

// Which active products sell in each market, at which price: the default prices, then each market
// as the catalog resolves it (its own price, else the default price in its currency, else not
// available). A price with no provider price linked is « not payable »; when the links cannot be
// read, nothing is marked. A cell opens the product's prices.
export function MarketCoverage() {
  const { t } = useI18n();
  const products = useProducts();
  const markets = useMarkets();
  const mappings = usePriceMappings();
  const shown = (products.data ?? [])
    .filter((product) => product.active)
    .toSorted((a, b) => a.name.localeCompare(b.name));
  const currencies = defaultCurrencies(shown).join(' · ');

  const linked = mappings.data;
  const unpayable = (prices: readonly CoveragePrice[]) =>
    linked !== undefined &&
    prices.some(
      ({ price, fallback }) => !fallback && !linked.some((one) => one.catalogPriceId === price.id),
    );

  const columnOf = (market: CatalogMarket | undefined): DataColumn<CatalogProduct> => ({
    id: market?.key ?? 'default',
    header: (
      <span className="flex flex-col py-1 leading-tight">
        <span className="font-medium">{market?.name ?? t('coverage.default')}</span>
        <span className="text-xs font-normal text-foreground-secondary normal-case">
          {market
            ? [market.key, market.currency, market.active ? '' : t('coverage.inactive')]
                .filter(Boolean)
                .join(' · ')
            : [t('coverage.allCountries'), currencies].filter(Boolean).join(' · ')}
        </span>
      </span>
    ),
    cell: (product) => {
      const prices = coveragePrices(product.prices, market);
      return (
        <CoverageCell
          prices={prices}
          defaultColumn={!market}
          unpayable={unpayable(prices)}
          to={routePath('productPrices', { product: product.key })}
        />
      );
    },
  });

  const columns: DataColumn<CatalogProduct>[] = [
    {
      id: 'product',
      header: t('coverage.product'),
      cell: (product) => (
        <NameCell
          icon={PRODUCT_KIND_ICONS[product.kind]}
          name={product.name}
          meta={<KeyText>{product.key}</KeyText>}
        />
      ),
    },
    columnOf(undefined),
    ...(markets.data ?? []).map((market) => columnOf(market)),
  ];

  const failed = products.error ?? markets.error;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-foreground-secondary">{t('coverage.lead')}</p>
      {failed ? (
        <ErrorAlert
          error={failed}
          onRetry={() => void Promise.all([products.refetch(), markets.refetch()])}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={products.data && markets.data ? shown : undefined}
            rowKey={(product) => product.key}
            loading={products.isPending || markets.isPending}
            empty={{ title: t('coverage.noProduct') }}
          />
          {shown.length > 0 && (
            <p className="text-[13px] text-foreground-secondary">{t('coverage.foot')}</p>
          )}
        </>
      )}
    </div>
  );
}

// One cell: the prices a product sells at there, « Uses the default price » when all fall back to
// it, or « Not available ». It links to the product's prices.
function CoverageCell({
  prices,
  defaultColumn,
  unpayable,
  to,
}: {
  prices: readonly CoveragePrice[];
  defaultColumn: boolean;
  unpayable: boolean;
  to: string;
}) {
  const { t } = useI18n();
  const format = useCatalogFormat();
  const own = prices.filter((one) => !one.fallback);
  const fallbacks = prices.filter((one) => one.fallback);
  return (
    <Link to={to} className="flex flex-col gap-0.5 rounded-sm hover:underline">
      {!prices.length ? (
        <span className="text-muted-foreground">{t('coverage.notAvailable')}</span>
      ) : !own.length && !defaultColumn ? (
        <span className="text-foreground-secondary">{t('coverage.usesDefault')}</span>
      ) : (
        <>
          {own.map((one) => (
            <span key={one.price.id} className="font-medium tabular-nums">
              {format.price(one.price)}
            </span>
          ))}
          {fallbacks.length > 0 && (
            <span className="text-[13px] text-foreground-secondary tabular-nums">
              {t('coverage.restDefault', {
                prices: fallbacks.map((one) => format.price(one.price)).join(', '),
              })}
            </span>
          )}
        </>
      )}
      {unpayable && (
        <Badge variant="warning" className="mt-1 w-fit" dot>
          {t('coverage.notPayable')}
        </Badge>
      )}
    </Link>
  );
}
