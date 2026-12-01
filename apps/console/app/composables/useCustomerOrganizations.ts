import { ADMIN_API } from '~/console.constants';
import type { CustomerOrganization } from '~/console.types';

// Every organization of the instance (libs/domains/organizations, organizations-admin.controller.ts),
// newest first, a page at a time. The query is an organization id, an owner's email address or
// part of a name; it stays in the page, never in the URL.
export function useCustomerOrganizations() {
  const organizations = ref<CustomerOrganization[]>();
  const cursor = ref<string | null>(null);
  const pending = ref(false);
  const failure = ref<{ status: number; code: string | undefined }>();
  const { call } = useAdminSession();
  let query = '';

  async function page(next?: string): Promise<void> {
    const params = new URLSearchParams();
    if (query) {
      params.set('q', query);
    }
    if (next) {
      params.set('cursor', next);
    }
    const suffix = params.size ? `?${params}` : '';
    pending.value = true;
    const answer = await call<{
      items: CustomerOrganization[];
      pageInfo: { nextCursor: string | null };
    }>('GET', `${ADMIN_API.organizations}${suffix}`);
    pending.value = false;
    if (!answer.ok) {
      failure.value = { status: answer.status, code: answer.code };
      return;
    }
    failure.value = undefined;
    organizations.value = next
      ? [...(organizations.value ?? []), ...answer.data.items]
      : answer.data.items;
    cursor.value = answer.data.pageInfo.nextCursor;
  }

  function search(text: string): Promise<void> {
    query = text.trim();
    return page();
  }

  const loadMore = () => (cursor.value ? page(cursor.value) : Promise.resolve());

  return {
    organizations,
    more: computed(() => cursor.value !== null),
    pending,
    failure,
    search,
    loadMore,
  };
}
