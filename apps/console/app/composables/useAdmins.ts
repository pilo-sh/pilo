import { ADMIN_API } from '~/console.constants';
import type { AdminRole, ApiOutcome, InstanceAdmin } from '~/console.types';

// The instance's admins (libs/domains/admins, admins-admin.controller.ts): listed for every role,
// added by owners. Undefined until listed.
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

  // A new admin joins the list at once.
  async function create(input: {
    name: string;
    email: string;
    role: AdminRole;
    password: string;
  }): Promise<ApiOutcome<InstanceAdmin>> {
    const answer = await call<InstanceAdmin>('POST', ADMIN_API.admins, input);
    if (answer.ok) {
      await refresh();
    }
    return answer;
  }

  return { admins, refresh, create };
}
