import { ADMIN_API } from '~/console.constants';
import type {
  ApiOutcome,
  CustomerPurchase,
  PurchaseStatus,
  SalesPurchase,
  SalesPurchaseCounts,
} from '~/console.types';

// Every purchase of the instance (libs/domains/catalog, sales-admin.controller.ts), newest first,
// a page at a time, with counts per status for the same offer and search. A refund reads the
// list again from its first page. The filters stay in the page, never in the URL.
export function useSalesPurchases() {
  const purchases = ref<SalesPurchase[]>();
  const counts = ref<SalesPurchaseCounts>();
  const cursor = ref<string | null>(null);
  const pending = ref(false);
  const failure = ref<{ status: number; code: string | undefined }>();
  const { call } = useAdminSession();
  let filters: { status?: PurchaseStatus; offer?: string; q?: string } = {};

  async function page(next?: string): Promise<void> {
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries({ ...filters, cursor: next })) {
      if (value) {
        params.set(name, value);
      }
    }
    pending.value = true;
    const answer = await call<{
      items: SalesPurchase[];
      pageInfo: { nextCursor: string | null };
      counts: SalesPurchaseCounts;
    }>('GET', `${ADMIN_API.salesPurchases}${params.size ? `?${params}` : ''}`);
    pending.value = false;
    if (!answer.ok) {
      failure.value = { status: answer.status, code: answer.code };
      return;
    }
    failure.value = undefined;
    purchases.value = next ? [...(purchases.value ?? []), ...answer.data.items] : answer.data.items;
    counts.value = answer.data.counts;
    cursor.value = answer.data.pageInfo.nextCursor;
  }

  function filter(next: { status?: PurchaseStatus; offer?: string; q?: string }) {
    filters = { ...next, q: next.q?.trim() || undefined };
    return page();
  }

  const loadMore = () => (cursor.value ? page(cursor.value) : Promise.resolve());

  async function refund(purchaseId: string): Promise<ApiOutcome<CustomerPurchase>> {
    const answer = await call<CustomerPurchase>(
      'POST',
      `${ADMIN_API.purchases}/${encodeURIComponent(purchaseId)}/refund`,
    );
    if (answer.ok) {
      await page();
    }
    return answer;
  }

  return {
    purchases,
    counts,
    more: computed(() => cursor.value !== null),
    pending,
    failure,
    filter,
    loadMore,
    refund,
  };
}
