import { ADMIN_API } from '~/console.constants';
import type {
  ApiOutcome,
  CatalogLocales,
  CatalogMarketSummary,
  CatalogOffer,
  CatalogPrice,
  PriceInput,
} from '~/console.types';

const offerPath = (key: string) => `${ADMIN_API.catalogOffers}/${encodeURIComponent(key)}`;
const pricePath = (id: string) => `${ADMIN_API.catalogPrices}/${encodeURIComponent(id)}`;

// One offer of the catalog (libs/domains/catalog, catalog-admin.controller.ts), with the markets
// its prices are in and the languages it is translated into: read by every role; owners and
// admins stop or resume offering it, add prices, and withdraw or offer them again. The offer lives in
// the list's state, so both stay in step. Undefined until read; null when it does not exist.
export function useCatalogOffer(key: MaybeRefOrGetter<string>) {
  const { offers } = useCatalogOffers();
  const markets = useState<CatalogMarketSummary[] | undefined>('catalog-markets', () => undefined);
  const locales = useState<CatalogLocales | undefined>('catalog-locales', () => undefined);
  const missing = ref(false);
  const { call } = useAdminSession();

  const offer = computed<CatalogOffer | null | undefined>(() => {
    const found = offers.value?.find((one) => one.key === toValue(key));
    return found ?? (missing.value ? null : undefined);
  });

  function keep(read: CatalogOffer) {
    offers.value = [...(offers.value ?? []).filter((one) => one.key !== read.key), read];
  }

  async function refresh(): Promise<void> {
    const [read, listedMarkets, settings] = await Promise.all([
      call<CatalogOffer>('GET', offerPath(toValue(key))),
      call<{ items: CatalogMarketSummary[] }>('GET', ADMIN_API.catalogMarkets),
      call<CatalogLocales>('GET', ADMIN_API.catalogSettings),
    ]);
    if (read.ok) {
      keep(read.data);
    } else if (read.code === 'OFFER_NOT_FOUND') {
      missing.value = true;
    }
    if (listedMarkets.ok) {
      markets.value = listedMarkets.data.items;
    }
    if (settings.ok) {
      locales.value = settings.data;
    }
  }

  // Inactive: no longer offered to new customers; existing ones keep it.
  async function setActive(active: boolean): Promise<ApiOutcome<CatalogOffer>> {
    const answer = await call<CatalogOffer>('PATCH', offerPath(toValue(key)), { active });
    if (answer.ok) {
      keep(answer.data);
    }
    return answer;
  }

  // A withdrawn price stays with its subscriptions; it may be offered again while no active
  // price has its market and cadence.
  async function setPriceActive(id: string, active: boolean): Promise<ApiOutcome<CatalogPrice>> {
    const answer = await call<CatalogPrice>('PATCH', pricePath(id), { active });
    const current = offer.value;
    if (answer.ok && current) {
      keep({
        ...current,
        prices: current.prices.map((price) => (price.id === id ? answer.data : price)),
      });
    }
    return answer;
  }

  // A new price, live at once; a price never changes afterwards.
  async function addPrice(input: PriceInput): Promise<ApiOutcome<CatalogPrice>> {
    const answer = await call<CatalogPrice>('POST', `${offerPath(toValue(key))}/prices`, input);
    const current = offer.value;
    if (answer.ok && current) {
      keep({ ...current, prices: [...current.prices, answer.data] });
    }
    return answer;
  }

  return { offer, markets, locales, refresh, setActive, setPriceActive, addPrice };
}
