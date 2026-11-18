import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, InstanceAdmin } from '~/console.types';

// The instance's admins (libs/domains/admins, admins-admin.controller.ts), listed for every role.
// Undefined until listed.
export function useAdmins() {
  const admins = useState<InstanceAdmin[] | undefined>('admins', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<ApiOutcome<{ items: InstanceAdmin[] }>> {
    const answer = await call<{ items: InstanceAdmin[] }>('GET', ADMIN_API.admins);
    if (answer.ok) {
      admins.value = answer.data.items;
    }
    return answer;
  }

  return { admins, refresh };
}
