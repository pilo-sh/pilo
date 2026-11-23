import { OVERVIEW_API } from '~/console.constants';
import type { OverviewSources } from '~/console.types';

type Page<T> = { items: T[] };

// The overview's sources, read in parallel from the admin API (no summary endpoint). A read the
// admin's role may not make, or that fails, leaves its source absent: its block is not shown.
// Undefined until the first reads answer.
export function useInstanceOverview() {
  const { call } = useAdminSession();
  const sources = ref<OverviewSources>();

  async function read<T>(path: string): Promise<T | undefined> {
    const answer = await call<T>('GET', path);
    return answer.ok ? answer.data : undefined;
  }
  const items = async <T>(path: string) => (await read<Page<T>>(path))?.items;

  async function refresh(): Promise<void> {
    const [
      email,
      identity,
      offers,
      groups,
      markets,
      meters,
      apiKeys,
      provider,
      adapters,
      billing,
      failedWebhooks,
      organizations,
      projects,
    ] = await Promise.all([
      read<OverviewSources['email']>(OVERVIEW_API.email),
      read<OverviewSources['identity']>(OVERVIEW_API.identity),
      items<NonNullable<OverviewSources['offers']>[number]>(OVERVIEW_API.offers),
      items<unknown>(OVERVIEW_API.groups),
      items<NonNullable<OverviewSources['markets']>[number]>(OVERVIEW_API.markets),
      items<NonNullable<OverviewSources['meters']>[number]>(OVERVIEW_API.meters),
      items<NonNullable<OverviewSources['apiKeys']>[number]>(OVERVIEW_API.apiKeys),
      read<OverviewSources['provider']>(OVERVIEW_API.provider),
      items<NonNullable<OverviewSources['adapters']>[number]>(OVERVIEW_API.adapters),
      read<OverviewSources['billing']>(OVERVIEW_API.billing),
      items<unknown>(OVERVIEW_API.failedWebhooks),
      read<OverviewSources['organizations']>(OVERVIEW_API.organizations),
      read<OverviewSources['projects']>(OVERVIEW_API.projects),
    ]);
    sources.value = {
      email,
      identity,
      offers,
      groups,
      markets,
      meters,
      apiKeys,
      provider,
      adapters,
      billing,
      failedWebhooks,
      organizations,
      projects,
    };
  }

  return { sources, refresh };
}
