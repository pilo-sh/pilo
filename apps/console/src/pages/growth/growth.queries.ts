import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { del, get, post, put } from '@/lib/api';
import {
  CONTACT_MESSAGES_PAGE_SIZE,
  EARLY_ACCESS_PAGE_SIZE,
  GROWTH_API,
  GROWTH_QUERY_KEYS,
} from './growth.constants';
import type {
  ContactMessagePage,
  ContactSettings,
  EarlyAccessFilter,
  EarlyAccessRequestPage,
  EarlyAccessSettings,
  EarlyAccessSettingsInput,
  GrowthCode,
  ItemList,
} from './growth.types';

// The public forms' settings (early-access-admin.controller.ts, contact-admin.controller.ts):
// read by every role; owners and admins change them. A code is added or removed at once.

// A whitelist of codes: its read, its addition and its removal, kept in the API's order (by code).
function useCodeList(path: string, queryKey: readonly string[]) {
  const client = useQueryClient();
  const list = useQuery({
    queryKey,
    queryFn: async () => (await get<ItemList<GrowthCode>>(path)).items,
  });
  const add = useMutation({
    mutationFn: (code: string) => post<GrowthCode>(path, { code }),
    onSuccess: (created) => {
      client.setQueryData<GrowthCode[]>(queryKey, (codes) =>
        [...(codes ?? []).filter((one) => one.code !== created.code), created].toSorted((a, b) =>
          a.code < b.code ? -1 : 1,
        ),
      );
      void client.invalidateQueries({ queryKey });
    },
  });
  const remove = useMutation({
    mutationFn: (code: string) => del<undefined>(`${path}/${encodeURIComponent(code)}`),
    onSuccess: (_answer, code) => {
      client.setQueryData<GrowthCode[]>(queryKey, (codes) =>
        codes?.filter((one) => one.code !== code),
      );
      void client.invalidateQueries({ queryKey });
    },
  });
  return { list, add, remove };
}

export function useEarlyAccessProfiles() {
  return useCodeList(GROWTH_API.earlyAccessProfiles, GROWTH_QUERY_KEYS.earlyAccessProfiles);
}

export function useContactTopics() {
  return useCodeList(GROWTH_API.contactTopics, GROWTH_QUERY_KEYS.contactTopics);
}

export function useEarlyAccessSettings() {
  return useQuery({
    queryKey: GROWTH_QUERY_KEYS.earlyAccessSettings,
    queryFn: () => get<EarlyAccessSettings>(GROWTH_API.earlyAccessSettings),
  });
}

export function useSaveEarlyAccessSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: EarlyAccessSettingsInput) =>
      put<EarlyAccessSettings>(GROWTH_API.earlyAccessSettings, input),
    onSuccess: (settings) => client.setQueryData(GROWTH_QUERY_KEYS.earlyAccessSettings, settings),
  });
}

export function useContactSettings() {
  return useQuery({
    queryKey: GROWTH_QUERY_KEYS.contactSettings,
    queryFn: () => get<ContactSettings>(GROWTH_API.contactSettings),
  });
}

export function useSaveContactSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (notificationRecipients: string[]) =>
      put<ContactSettings>(GROWTH_API.contactSettings, { notificationRecipients }),
    onSuccess: (settings) => client.setQueryData(GROWTH_QUERY_KEYS.contactSettings, settings),
  });
}

// The contact messages, newest first, a page at a time; a topic filter keeps one topic.
export function useContactMessages(topic: string) {
  return useInfiniteQuery({
    queryKey: [...GROWTH_QUERY_KEYS.contactMessages, topic],
    queryFn: ({ pageParam }) =>
      get<ContactMessagePage>(GROWTH_API.contactMessages, {
        topic: topic || undefined,
        cursor: pageParam,
        limit: CONTACT_MESSAGES_PAGE_SIZE,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.pageInfo.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

// The early-access requests, newest first, a page at a time, filtered by status and profile.
export function useEarlyAccessRequests(filter: EarlyAccessFilter) {
  return useInfiniteQuery({
    queryKey: [...GROWTH_QUERY_KEYS.earlyAccessRequests, filter.status, filter.profile],
    queryFn: ({ pageParam }) =>
      get<EarlyAccessRequestPage>(GROWTH_API.earlyAccessRequests, {
        status: filter.status || undefined,
        profile: filter.profile || undefined,
        cursor: pageParam,
        limit: EARLY_ACCESS_PAGE_SIZE,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.pageInfo.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

// Invites a request's address (#310): it becomes invited, its account is granted, and the
// invitation email is queued; again, the email is sent again. The list is read again after.
export function useInviteEarlyAccessRequest() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      post<void>(`${GROWTH_API.earlyAccessRequests}/${encodeURIComponent(id)}/invite`),
    onSuccess: () => client.invalidateQueries({ queryKey: GROWTH_QUERY_KEYS.earlyAccessRequests }),
  });
}

// Declines a pending request (#522): nothing is sent, and it may still be invited later.
export function useDeclineEarlyAccessRequest() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      post<void>(`${GROWTH_API.earlyAccessRequests}/${encodeURIComponent(id)}/decline`),
    onSuccess: () => client.invalidateQueries({ queryKey: GROWTH_QUERY_KEYS.earlyAccessRequests }),
  });
}

// Erases a request and the personal data it holds (#522); an access already given stays on the
// account.
export function useDeleteEarlyAccessRequest() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      del<void>(`${GROWTH_API.earlyAccessRequests}/${encodeURIComponent(id)}`),
    onSuccess: () => client.invalidateQueries({ queryKey: GROWTH_QUERY_KEYS.earlyAccessRequests }),
  });
}
