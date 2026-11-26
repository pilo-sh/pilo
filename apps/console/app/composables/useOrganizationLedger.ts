import { ADMIN_API, LEDGER_PAGE_SIZE } from '~/console.constants';
import type { LedgerEntry } from '~/console.types';

// An organization's credit movements (libs/domains/usage, credits-admin.controller.ts), most
// recent first, a page at a time: a full page may have older entries, read before its last one.
export function useOrganizationLedger(organizationId: MaybeRefOrGetter<string>) {
  const entries = ref<LedgerEntry[]>();
  const more = ref(false);
  const failure = ref<{ status: number; code: string | undefined }>();
  const { call } = useAdminSession();

  async function page(before?: string): Promise<void> {
    const query = before ? `?${new URLSearchParams({ before })}` : '';
    const answer = await call<{ items: LedgerEntry[] }>(
      'GET',
      `${ADMIN_API.organizations}/${encodeURIComponent(toValue(organizationId))}/ledger${query}`,
    );
    if (!answer.ok) {
      failure.value = { status: answer.status, code: answer.code };
      return;
    }
    failure.value = undefined;
    entries.value = before ? [...(entries.value ?? []), ...answer.data.items] : answer.data.items;
    more.value = answer.data.items.length === LEDGER_PAGE_SIZE;
  }

  const refresh = () => page();
  const loadOlder = () => page(entries.value?.at(-1)?.createdAt);

  return { entries, more, failure, refresh, loadOlder };
}
