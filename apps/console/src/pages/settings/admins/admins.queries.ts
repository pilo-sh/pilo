import { useMutation, useQuery } from '@tanstack/react-query';
import { del, get, patch, post } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import type { AdminRole } from '@/session/session.types';
import { ADMINS_API, ADMINS_QUERY_KEY } from './admins.constants';
import type { AdminInput, ApplicationAdmin } from './admins.types';

// The open application's admins (libs/domains/admins): listed for every role, and managed by
// owners where the console manages them at all (self-hosted mode, `manageAdmins`).

function adminPath(id: string) {
  return `${ADMINS_API}/${encodeURIComponent(id)}`;
}
function refresh() {
  return queryClient.invalidateQueries({ queryKey: ADMINS_QUERY_KEY });
}

export function useAdmins() {
  return useQuery({
    queryKey: ADMINS_QUERY_KEY,
    queryFn: () => get<{ items: ApplicationAdmin[] }>(ADMINS_API).then((answer) => answer.items),
  });
}

export function useCreateAdmin() {
  return useMutation({
    mutationFn: (input: AdminInput) => post<ApplicationAdmin>(ADMINS_API, input),
    onSuccess: refresh,
  });
}

export function useChangeAdminRole() {
  return useMutation({
    mutationFn: ({ id, role }: { id: string; role: AdminRole }) =>
      patch<ApplicationAdmin>(adminPath(id), { role }),
    onSuccess: refresh,
  });
}

export function useRemoveAdmin() {
  return useMutation({
    mutationFn: (id: string) => del<void>(adminPath(id)),
    onSuccess: refresh,
  });
}
