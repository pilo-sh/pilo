import { useMutation, useQuery } from '@tanstack/react-query';
import { get, put } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import { NOTIFICATIONS_KEY, NOTIFICATIONS_PATH } from './account.constants';
import type { OperatorNotifications } from './account.types';

// The sales emails the signed-in admin gets.
export function useNotifications() {
  return useQuery({
    queryKey: NOTIFICATIONS_KEY,
    queryFn: () => get<OperatorNotifications>(NOTIFICATIONS_PATH),
  });
}

// Keeps the choices; the API answers the stored state.
export function useSaveNotifications() {
  return useMutation({
    mutationFn: (input: OperatorNotifications) =>
      put<OperatorNotifications>(NOTIFICATIONS_PATH, input),
    onSuccess: (stored) => queryClient.setQueryData(NOTIFICATIONS_KEY, stored),
  });
}
