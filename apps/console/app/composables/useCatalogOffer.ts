import { ADMIN_API } from '~/console.constants';
import type {
  ApiOutcome,
  CatalogLocales,
  CatalogMarketSummary,
  CatalogOffer,
  CatalogPrice,
  CatalogRevision,
  MigrationResult,
  MigrationTiming,
  OfferEditInput,
  PriceInput,
  RevisionInput,
  TranslationInput,
} from '~/console.types';

const offerPath = (key: string) => `${ADMIN_API.catalogOffers}/${encodeURIComponent(key)}`;
const pricePath = (id: string) => `${ADMIN_API.catalogPrices}/${encodeURIComponent(id)}`;

// One offer of the catalog (libs/domains/catalog, catalog-admin.controller.ts), with the markets
// its prices are in and the languages it is translated into: read by every role; owners and
// admins stop or resume offering it, add prices, withdraw or offer them again, publish revisions
// and move customers between them. The offer lives in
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

  // The next revision, offered to new customers at once; existing customers keep theirs until
  // moved. With `copyFrom`, that revision's translations are copied to the new one (each revision
  // has its own): the count of those not copied comes back.
  async function publishRevision(
    input: RevisionInput,
    copyFrom?: CatalogRevision,
  ): Promise<ApiOutcome<{ revision: CatalogRevision; notCopied: number }>> {
    const base = offerPath(toValue(key));
    const answer = await call<CatalogRevision>('POST', `${base}/revisions`, input);
    if (!answer.ok) {
      return answer;
    }
    const copies = await Promise.all(
      (copyFrom?.translations ?? []).map(
        ({ locale, name, shortDescription, description, highlights }) =>
          call(
            'PUT',
            `${base}/revisions/${answer.data.number}/translations/${encodeURIComponent(locale)}`,
            {
              name,
              shortDescription,
              description,
              highlights,
            },
          ),
      ),
    );
    await refresh();
    return {
      ok: true,
      data: { revision: answer.data, notCopied: copies.filter((copy) => !copy.ok).length },
    };
  }

  // Customers of some revisions move to another one, now or at the end of each period.
  function migrate(
    to: number,
    fromRevisions: number[],
    effective: MigrationTiming,
  ): Promise<ApiOutcome<MigrationResult>> {
    return call<MigrationResult>('POST', `${offerPath(toValue(key))}/revisions/${to}/migrate`, {
      fromRevisions,
      effective,
    });
  }

  // Renamed, or moved to another group (only while never sold: OFFER_IN_USE otherwise).
  async function update(input: OfferEditInput): Promise<ApiOutcome<CatalogOffer>> {
    const answer = await call<CatalogOffer>('PATCH', offerPath(toValue(key)), input);
    if (answer.ok) {
      keep(answer.data);
    }
    return answer;
  }

  // A revision's description in a language, written or corrected (no new revision needed), or
  // removed.
  const translationPath = (revision: number, locale: string) =>
    `${offerPath(toValue(key))}/revisions/${revision}/translations/${encodeURIComponent(locale)}`;
  async function translate(
    revision: number,
    locale: string,
    input: TranslationInput,
  ): Promise<ApiOutcome<unknown>> {
    const answer = await call('PUT', translationPath(revision, locale), input);
    if (answer.ok) {
      await refresh();
    }
    return answer;
  }
  async function untranslate(revision: number, locale: string): Promise<ApiOutcome<unknown>> {
    const answer = await call('DELETE', translationPath(revision, locale));
    if (answer.ok) {
      await refresh();
    }
    return answer;
  }

  return {
    offer,
    update,
    translate,
    untranslate,
    markets,
    locales,
    refresh,
    setActive,
    setPriceActive,
    addPrice,
    publishRevision,
    migrate,
  };
}
