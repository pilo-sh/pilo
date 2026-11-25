import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, CatalogGroupSummary, GroupEditInput, GroupInput } from '~/console.types';

const groupPath = (key: string) => `${ADMIN_API.catalogGroups}/${encodeURIComponent(key)}`;

// The catalog's offer groups (libs/domains/catalog, catalog-structure-admin.controller.ts), kept
// with the offers they hold: read by every role; owners and admins create, rename, set the
// default offer of, and delete an empty group.
export function useCatalogGroups() {
  const { offers, groups, refresh } = useCatalogOffers();
  const { call } = useAdminSession();

  function keep(group: CatalogGroupSummary) {
    const list = groups.value ?? [];
    groups.value = list.some((one) => one.key === group.key)
      ? list.map((one) => (one.key === group.key ? group : one))
      : [...list, group];
  }

  async function create(input: GroupInput): Promise<ApiOutcome<CatalogGroupSummary>> {
    const answer = await call<CatalogGroupSummary>('POST', ADMIN_API.catalogGroups, input);
    if (answer.ok) {
      keep(answer.data);
    }
    return answer;
  }

  async function update(
    key: string,
    input: GroupEditInput,
  ): Promise<ApiOutcome<CatalogGroupSummary>> {
    const answer = await call<CatalogGroupSummary>('PATCH', groupPath(key), input);
    if (answer.ok) {
      keep(answer.data);
    }
    return answer;
  }

  // Only an empty group is deleted (OFFER_GROUP_IN_USE otherwise).
  async function remove(key: string): Promise<ApiOutcome<unknown>> {
    const answer = await call('DELETE', groupPath(key));
    if (answer.ok) {
      groups.value = (groups.value ?? []).filter((one) => one.key !== key);
    }
    return answer;
  }

  return { offers, groups, refresh, create, update, remove };
}
