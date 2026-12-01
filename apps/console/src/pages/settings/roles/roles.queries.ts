import { useMutation, useQuery } from '@tanstack/react-query';
import { del, get, patch, post } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import { ROLES_API, ROLES_QUERY_KEYS } from './roles.constants';
import type { PermissionCatalog, PlatformRole, RoleInput } from './roles.types';

function rolePath(id: string) {
  return `${ROLES_API.roles}/${encodeURIComponent(id)}`;
}
function refresh() {
  return queryClient.invalidateQueries({ queryKey: ROLES_QUERY_KEYS.roles });
}

// The roles of the customer's organizations and projects: read by every role, changed by owners
// and admins.
export function useRoles() {
  return useQuery({
    queryKey: ROLES_QUERY_KEYS.roles,
    queryFn: () => get<{ items: PlatformRole[] }>(ROLES_API.roles).then((r) => r.items),
  });
}

// The permissions Platform enforces, by scope.
export function usePermissionCatalog() {
  return useQuery({
    queryKey: ROLES_QUERY_KEYS.permissions,
    queryFn: () => get<PermissionCatalog>(ROLES_API.permissions),
  });
}

export function useCreateRole() {
  return useMutation({
    mutationFn: (input: RoleInput) => post<PlatformRole>(ROLES_API.roles, input),
    onSuccess: refresh,
  });
}

// Applies at once to every member holding the role.
export function useUpdateRole() {
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Omit<RoleInput, 'scope'> }) =>
      patch<PlatformRole>(rolePath(id), input),
    onSuccess: refresh,
  });
}

// Custom roles nobody holds only; a role already gone leaves the list too.
export function useDeleteRole() {
  return useMutation({
    mutationFn: (id: string) => del<void>(rolePath(id)),
    onSettled: refresh,
  });
}
