import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, CreatedApiKey, InstanceApiKey } from '~/console.types';

// The instance's API keys (libs/domains/api-keys, api-keys-admin.controller.ts): listed for every
// role, created and revoked by owners and admins. Undefined until listed. A created key's secret is
// only in the answer to its creation: it is never kept here.
export function useApiKeys() {
  const apiKeys = useState<InstanceApiKey[] | undefined>('api-keys', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<ApiOutcome<{ items: InstanceApiKey[] }>> {
    const answer = await call<{ items: InstanceApiKey[] }>('GET', ADMIN_API.apiKeys);
    if (answer.ok) {
      apiKeys.value = answer.data.items;
    }
    return answer;
  }

  async function create(input: {
    name: string;
    scopes: string[];
    expiresAt?: string;
  }): Promise<ApiOutcome<CreatedApiKey>> {
    const answer = await call<CreatedApiKey>('POST', ADMIN_API.apiKeys, input);
    if (answer.ok) {
      await refresh();
    }
    return answer;
  }

  async function revoke(id: string): Promise<ApiOutcome<void>> {
    const answer = await call<void>('DELETE', `${ADMIN_API.apiKeys}/${encodeURIComponent(id)}`);
    if (answer.ok) {
      await refresh();
    }
    return answer;
  }

  return { apiKeys, refresh, create, revoke };
}
