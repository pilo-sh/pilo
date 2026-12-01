import { ADMIN_API } from '~/console.constants';
import type {
  SalesSubscription,
  SalesSubscriptionCounts,
  SalesSubscriptionStatus,
} from '~/console.types';

// Every subscription of the instance (libs/domains/catalog, sales-admin.controller.ts), newest
// first, a page at a time, with counts per status for the same offer and search. The filters stay
// in the page, never in the URL.
export function useSalesSubscriptions() {
  const subscriptions = ref<SalesSubscription[]>();
  const counts = ref<SalesSubscriptionCounts>();
  const cursor = ref<string | null>(null);
  const pending = ref(false);
  const failure = ref<{ status: number; code: string | undefined }>();
  const { call } = useAdminSession();
  let filters: { status?: SalesSubscriptionStatus; offer?: string; q?: string } = {};

  async function page(next?: string): Promise<void> {
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries({ ...filters, cursor: next })) {
      if (value) {
        params.set(name, value);
      }
    }
    pending.value = true;
    const answer = await call<{
      items: SalesSubscription[];
      pageInfo: { nextCursor: string | null };
      counts: SalesSubscriptionCounts;
    }>('GET', `${ADMIN_API.salesSubscriptions}${params.size ? `?${params}` : ''}`);
    pending.value = false;
    if (!answer.ok) {
      failure.value = { status: answer.status, code: answer.code };
      return;
    }
    failure.value = undefined;
    subscriptions.value = next
      ? [...(subscriptions.value ?? []), ...answer.data.items]
      : answer.data.items;
    counts.value = answer.data.counts;
    cursor.value = answer.data.pageInfo.nextCursor;
  }

  function filter(next: { status?: SalesSubscriptionStatus; offer?: string; q?: string }) {
    filters = { ...next, q: next.q?.trim() || undefined };
    return page();
  }

  const loadMore = () => (cursor.value ? page(cursor.value) : Promise.resolve());

  return {
    subscriptions,
    counts,
    more: computed(() => cursor.value !== null),
    pending,
    failure,
    filter,
    loadMore,
  };
}
