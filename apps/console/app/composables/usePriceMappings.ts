import { ADMIN_API } from '~/console.constants';
import type {
  ApiOutcome,
  CatalogMarketSummary,
  CatalogOfferSummary,
  PriceMapping,
} from '~/console.types';

// A price's link, by its catalog price id.
const path = (priceId: string) => `${ADMIN_API.billingPrices}/${encodeURIComponent(priceId)}`;

// The catalog's prices and their links to the provider's prices (libs/domains/billing,
// billing-admin.controller.ts): read by every role, linked by owners and admins. Undefined until
// read.
export function usePriceMappings() {
  const offers = useState<CatalogOfferSummary[] | undefined>('catalog-offers', () => undefined);
  const markets = useState<CatalogMarketSummary[] | undefined>('catalog-markets', () => undefined);
  const mappings = useState<PriceMapping[] | undefined>('price-mappings', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const [readOffers, readMarkets, readMappings] = await Promise.all([
      call<{ items: CatalogOfferSummary[] }>('GET', ADMIN_API.catalogOffers),
      call<{ items: CatalogMarketSummary[] }>('GET', ADMIN_API.catalogMarkets),
      call<{ items: PriceMapping[] }>('GET', ADMIN_API.billingPrices),
    ]);
    if (readOffers.ok) {
      offers.value = readOffers.data.items;
    }
    if (readMarkets.ok) {
      markets.value = readMarkets.data.items;
    }
    if (readMappings.ok) {
      mappings.value = readMappings.data.items;
    }
  }

  // Links a catalog price to the provider's price: the API checks they say the same.
  async function link(priceId: string, externalPriceId: string): Promise<ApiOutcome<PriceMapping>> {
    const answer = await call<PriceMapping>('PUT', path(priceId), { externalPriceId });
    if (answer.ok) {
      const others = (mappings.value ?? []).filter((one) => one.catalogPriceId !== priceId);
      mappings.value = [...others, answer.data];
    }
    return answer;
  }

  // Unlinks it: the price can no longer be paid; admins can still assign it.
  async function unlink(priceId: string): Promise<ApiOutcome<undefined>> {
    const answer = await call<undefined>('DELETE', path(priceId));
    if (answer.ok || answer.code === 'PRICE_MAPPING_NOT_FOUND') {
      mappings.value = (mappings.value ?? []).filter((one) => one.catalogPriceId !== priceId);
    }
    return answer;
  }

  return { offers, markets, mappings, refresh, link, unlink };
}
