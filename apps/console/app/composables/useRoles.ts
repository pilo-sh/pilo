import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, PermissionCatalog, PlatformRole, RoleInput } from '~/console.types';

const rolePath = (id: string) => `${ADMIN_API.roles}/${encodeURIComponent(id)}`;

// The roles of the customer's organizations and projects (libs/domains/organizations,
// organizations-admin.controller.ts) and the permissions Platform enforces: read by every role,
// changed by owners and admins. Undefined until read.
export function useRoles() {
  const roles = useState<PlatformRole[] | undefined>('roles', () => undefined);
  const catalog = useState<PermissionCatalog | undefined>('permission-catalog', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const [listed, read] = await Promise.all([
      call<{ items: PlatformRole[] }>('GET', ADMIN_API.roles),
      call<PermissionCatalog>('GET', ADMIN_API.permissions),
    ]);
    if (listed.ok) {
      roles.value = listed.data.items;
    }
    if (read.ok) {
      catalog.value = read.data;
    }
  }

  function keep(role: PlatformRole) {
    roles.value = [...(roles.value ?? []).filter((one) => one.id !== role.id), role];
  }

  async function create(input: RoleInput): Promise<ApiOutcome<PlatformRole>> {
    const answer = await call<PlatformRole>('POST', ADMIN_API.roles, input);
    if (answer.ok) {
      keep(answer.data);
    }
    return answer;
  }

  // Applies at once to every member holding the role.
  async function update(
    id: string,
    input: Omit<RoleInput, 'scope'>,
  ): Promise<ApiOutcome<PlatformRole>> {
    const answer = await call<PlatformRole>('PATCH', rolePath(id), input);
    if (answer.ok) {
      keep(answer.data);
    }
    return answer;
  }

  // Custom roles nobody holds only; a role already gone leaves the list too.
  async function remove(id: string): Promise<ApiOutcome<undefined>> {
    const answer = await call<undefined>('DELETE', rolePath(id));
    if (answer.ok || answer.code === 'ROLE_NOT_FOUND') {
      roles.value = (roles.value ?? []).filter((one) => one.id !== id);
    }
    return answer;
  }

  return { roles, catalog, refresh, create, update, remove };
}
