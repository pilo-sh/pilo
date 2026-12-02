import { Badge } from '@shadcnstack/react/components/badge';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { KeyText, NameCell } from '../CatalogParts';
import { OFFER_KIND_ICONS } from '../catalog.constants';
import { useCatalogFormat } from '../catalog.format';
import { useMarkets, useOffers, usePriceMappings } from '../catalog.queries';
import { coveragePrices, defaultCurrencies } from '../catalog.rules';
import type { CatalogMarket, CatalogOffer, CoveragePrice } from '../catalog.types';

// Which active offers sell in each market, at which price: the default prices, then each market
// as the catalog resolves it (its own price, else the default price in its currency, else not
// available). A price with no provider price linked is « not payable »; when the links cannot be
// read, nothing is marked. A cell opens the offer's prices.
export function MarketCoverage() {
  const { t } = useI18n();
  const offers = useOffers();
  const markets = useMarkets();
  const mappings = usePriceMappings();
  const shown = (offers.data ?? [])
    .filter((offer) => offer.active)
    .toSorted((a, b) => a.name.localeCompare(b.name));
  const currencies = defaultCurrencies(shown).join(' · ');

  const linked = mappings.data;
  const unpayable = (prices: readonly CoveragePrice[]) =>
    linked !== undefined &&
    prices.some(
      ({ price, fallback }) => !fallback && !linked.some((one) => one.catalogPriceId === price.id),
    );

  const columnOf = (market: CatalogMarket | undefined): DataColumn<CatalogOffer> => ({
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
    cell: (offer) => {
      const prices = coveragePrices(offer.prices, market);
      return (
        <CoverageCell
          prices={prices}
          defaultColumn={!market}
          unpayable={unpayable(prices)}
          to={routePath('offerPrices', { offer: offer.key })}
        />
      );
    },
  });

  const columns: DataColumn<CatalogOffer>[] = [
    {
      id: 'offer',
      header: t('coverage.offer'),
      cell: (offer) => (
        <NameCell
          icon={OFFER_KIND_ICONS[offer.kind]}
          name={offer.name}
          meta={<KeyText>{offer.key}</KeyText>}
        />
      ),
    },
    columnOf(undefined),
    ...(markets.data ?? []).map((market) => columnOf(market)),
  ];

  const failed = offers.error ?? markets.error;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-foreground-secondary">{t('coverage.lead')}</p>
      {failed ? (
        <ErrorAlert
          error={failed}
          onRetry={() => void Promise.all([offers.refetch(), markets.refetch()])}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={offers.data && markets.data ? shown : undefined}
            rowKey={(offer) => offer.key}
            loading={offers.isPending || markets.isPending}
            empty={{ title: t('coverage.noOffer') }}
          />
          {shown.length > 0 && (
            <p className="text-[13px] text-foreground-secondary">{t('coverage.foot')}</p>
          )}
        </>
      )}
    </div>
  );
}

// One cell: the prices an offer sells at there, « Uses the default price » when all fall back to
// it, or « Not available ». It links to the offer's prices.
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
