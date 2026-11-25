import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, CatalogMarket, MarketEditInput, MarketInput } from '~/console.types';

const marketPath = (key: string) => `${ADMIN_API.catalogMarkets}/${encodeURIComponent(key)}`;

// The catalog's markets (libs/domains/catalog, catalog-structure-admin.controller.ts): read by
// every role; owners and admins create one, rename it, change its countries, deactivate it or
// offer it again. A market is never deleted and its currency never changes. Shared with the offer
// page's prices.
export function useCatalogMarkets() {
  const markets = useState<CatalogMarket[] | undefined>('catalog-markets', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const answer = await call<{ items: CatalogMarket[] }>('GET', ADMIN_API.catalogMarkets);
    if (answer.ok) {
      markets.value = answer.data.items;
    }
  }

  function keep(market: CatalogMarket) {
    const list = markets.value ?? [];
    markets.value = list.some((one) => one.key === market.key)
      ? list.map((one) => (one.key === market.key ? market : one))
      : [...list, market];
  }

  async function create(input: MarketInput): Promise<ApiOutcome<CatalogMarket>> {
    const answer = await call<CatalogMarket>('POST', ADMIN_API.catalogMarkets, input);
    if (answer.ok) {
      keep(answer.data);
    }
    return answer;
  }

  async function update(key: string, input: MarketEditInput): Promise<ApiOutcome<CatalogMarket>> {
    const answer = await call<CatalogMarket>('PATCH', marketPath(key), input);
    if (answer.ok) {
      keep(answer.data);
    }
    return answer;
  }

  return { markets, refresh, create, update };
}
