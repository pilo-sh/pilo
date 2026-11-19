import { ADMIN_API } from '~/console.constants';
import type { AdminRole, ApiOutcome, InstanceAdmin } from '~/console.types';

// One admin's API route.
const path = (id: string) => `${ADMIN_API.admins}/${encodeURIComponent(id)}`;

// The instance's admins (libs/domains/admins, admins-admin.controller.ts): listed for every role,
// added, changed and removed by owners. Undefined until listed.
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

  async function changeRole(id: string, role: AdminRole): Promise<ApiOutcome<InstanceAdmin>> {
    const answer = await call<InstanceAdmin>('PATCH', path(id), { role });
    if (answer.ok) {
      await refresh();
    }
    return answer;
  }

  async function remove(id: string): Promise<ApiOutcome<void>> {
    const answer = await call<void>('DELETE', path(id));
    if (answer.ok) {
      admins.value = admins.value?.filter((admin) => admin.id !== id);
    }
    return answer;
  }

  return { admins, refresh, create, changeRole, remove };
}
