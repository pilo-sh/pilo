import { ADMIN_API } from '~/console.constants';
import type { AccountAccess, ApiOutcome, CustomerAccount } from '~/console.types';

// The application's users (libs/domains/identity, identity-admin.controller.ts): found by their
// exact email; owners and admins change their access.
export function useCustomerAccounts() {
  const { call } = useAdminSession();

  async function find(email: string): Promise<ApiOutcome<CustomerAccount | null>> {
    const answer = await call<{ items: CustomerAccount[] }>(
      'GET',
      `${ADMIN_API.accounts}?${new URLSearchParams({ email })}`,
    );
    return answer.ok ? { ok: true, data: answer.data.items[0] ?? null } : answer;
  }

  function changeAccess(id: string, access: AccountAccess): Promise<ApiOutcome<CustomerAccount>> {
    return call<CustomerAccount>('PATCH', `${ADMIN_API.accounts}/${encodeURIComponent(id)}`, {
      access,
    });
  }

  return { find, changeAccess };
}
