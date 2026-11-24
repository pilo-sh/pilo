import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, CatalogGroupSummary, CatalogOffer, OfferInput } from '~/console.types';

// The catalog's offers and groups (libs/domains/catalog, catalog-admin.controller.ts and
// catalog-structure-admin.controller.ts): read by every role, offers created by owners and admins. Undefined until read.
export function useCatalogOffers() {
  const offers = useState<CatalogOffer[] | undefined>('catalog-offers', () => undefined);
  const groups = useState<CatalogGroupSummary[] | undefined>('catalog-groups', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const [listedOffers, listedGroups] = await Promise.all([
      call<{ items: CatalogOffer[] }>('GET', ADMIN_API.catalogOffers),
      call<{ items: CatalogGroupSummary[] }>('GET', ADMIN_API.catalogGroups),
    ]);
    if (listedOffers.ok) {
      offers.value = listedOffers.data.items;
    }
    if (listedGroups.ok) {
      groups.value = listedGroups.data.items;
    }
  }

  // The offer is live once created, with revision 1; its prices come afterwards.
  async function create(input: OfferInput): Promise<ApiOutcome<CatalogOffer>> {
    const answer = await call<CatalogOffer>('POST', ADMIN_API.catalogOffers, input);
    if (answer.ok) {
      offers.value = [...(offers.value ?? []), answer.data];
    }
    return answer;
  }

  return { offers, groups, refresh, create };
}
