import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { loadConsole } from '@/app/routes';
import { ROUTES } from '@/app/routes.constants';
import { queryClient } from '@/lib/query-client.constants';
import { usePlatformUrl } from '@/mode/mode';
import {
  PlatformError,
  acceptInvitation,
  acceptReceivedInvitation,
  changeMemberRole,
  declineInvitation,
  declineReceivedInvitation,
  failureReason,
  inspectInvitation,
  invite,
  listApplications,
  listInvitations,
  listMembers,
  listReceivedInvitations,
  listWorkspaces,
  removeMember,
  renameWorkspace,
  resendInvitation,
  revokeInvitation,
} from '@/platform/platform';
import type {
  PlatformInvitationInput,
  PlatformWorkspace,
  PlatformWorkspaceRole,
} from '@/platform/platform.types';
import { openInstanceSession } from '@/session/session';
import { ME_QUERY_KEY } from '@/session/session.constants';
import {
  INVITATIONS_QUERY_KEY,
  MEMBERS_QUERY_KEY,
  PLATFORM_APPLICATIONS_QUERY_KEY,
  RECEIVED_INVITATIONS_QUERY_KEY,
  WORKSPACES_QUERY_KEY,
} from './workspace.constants';
import { forgetInvitation } from './pendingInvitation';

// Workspaces and their members, on the platform (docs/CONSOLE_PLATFORM.md → Workspaces).

function platformOf(base: string | null): string {
  if (!base) throw new PlatformError({ reason: 'unavailable' });
  return base;
}

export function useWorkspaces(enabled = true) {
  const base = usePlatformUrl();
  return useQuery({
    queryKey: WORKSPACES_QUERY_KEY,
    queryFn: () => listWorkspaces(platformOf(base)),
    enabled,
  });
}

// The workspace an application belongs to, read from the platform's list of applications.
export function useWorkspaceOf(applicationId: string, enabled = true) {
  const base = usePlatformUrl();
  const workspaces = useWorkspaces(enabled);
  const applications = useQuery({
    queryKey: PLATFORM_APPLICATIONS_QUERY_KEY,
    queryFn: () => listApplications(platformOf(base)),
    enabled,
  });
  const workspaceId = applications.data?.find((one) => one.id === applicationId)?.workspaceId;
  return {
    isPending: workspaces.isPending || applications.isPending,
    error: workspaces.error ?? applications.error,
    workspace: workspaces.data?.find((one) => one.id === workspaceId),
    refetch: () => {
      void workspaces.refetch();
      void applications.refetch();
    },
  };
}

export function useMembers(workspace: string) {
  const base = usePlatformUrl();
  return useInfiniteQuery({
    queryKey: [...MEMBERS_QUERY_KEY, workspace],
    queryFn: ({ pageParam }) => listMembers(platformOf(base), workspace, pageParam || undefined),
    initialPageParam: '',
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

export function useInvitations(workspace: string, enabled: boolean) {
  const base = usePlatformUrl();
  return useQuery({
    queryKey: [...INVITATIONS_QUERY_KEY, workspace],
    queryFn: () => listInvitations(platformOf(base), workspace),
    enabled,
  });
}

function refreshTeam(workspace: string): void {
  void queryClient.invalidateQueries({ queryKey: [...MEMBERS_QUERY_KEY, workspace] });
  void queryClient.invalidateQueries({ queryKey: [...INVITATIONS_QUERY_KEY, workspace] });
}

export function useRenameWorkspace(workspace: string) {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (name: string) => renameWorkspace(platformOf(base), workspace, name),
    onSuccess: (renamed) =>
      queryClient.setQueryData<PlatformWorkspace[]>(WORKSPACES_QUERY_KEY, (list) =>
        list?.map((one) => (one.id === renamed.id ? renamed : one)),
      ),
  });
}

export function useChangeMemberRole(workspace: string) {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (input: { member: string; role: PlatformWorkspaceRole }) =>
      changeMemberRole(platformOf(base), workspace, input.member, input.role),
    onSettled: () => refreshTeam(workspace),
  });
}

// Removes a member. The developer leaving themselves loses the workspace's applications: the
// console opens another one they still have.
export function useRemoveMember(workspace: string) {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: async (input: { member: string; self: boolean }) => {
      await removeMember(platformOf(base), workspace, input.member);
      return input.self;
    },
    onSuccess: (self) => {
      if (self) loadConsole(ROUTES.overview);
      else refreshTeam(workspace);
    },
  });
}

export function useInvite(workspace: string) {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (input: PlatformInvitationInput) => invite(platformOf(base), workspace, input),
    onSuccess: () => refreshTeam(workspace),
  });
}

export function useResendInvitation(workspace: string) {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (invitation: string) => resendInvitation(platformOf(base), workspace, invitation),
    onSettled: () => refreshTeam(workspace),
  });
}

export function useRevokeInvitation(workspace: string) {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (invitation: string) => revokeInvitation(platformOf(base), workspace, invitation),
    onSettled: () => refreshTeam(workspace),
  });
}

// What an emailed link opens: read once per token.
export function useInspectInvitation(token: string) {
  const base = usePlatformUrl();
  return useQuery({
    queryKey: ['invitation', token],
    queryFn: () => inspectInvitation(platformOf(base), token),
    enabled: token !== '',
    retry: false,
    staleTime: Infinity,
  });
}

export function useReceivedInvitations() {
  const base = usePlatformUrl();
  return useQuery({
    queryKey: RECEIVED_INVITATIONS_QUERY_KEY,
    queryFn: () => listReceivedInvitations(platformOf(base)),
  });
}

// Opens the console on the joined workspace: the instance's session is opened again, so that it
// carries the workspace's applications, then the first of them is loaded, or creating one.
async function enterWorkspace(base: string, workspace: PlatformWorkspace): Promise<void> {
  forgetInvitation();
  const first = (await listApplications(base)).find((one) => one.workspaceId === workspace.id);
  try {
    await openInstanceSession(base);
  } catch (error) {
    if (failureReason(error) !== 'no_application') throw error;
  }
  loadConsole(first ? `/${first.slug}/` : ROUTES.newApplication);
}

// Answers an emailed link for the developer signed in to the platform.
export function useAnswerInvitation() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: async (input: { token: string; accept: boolean }) => {
      const platform = platformOf(base);
      if (!input.accept) {
        await declineInvitation(platform, input.token);
        forgetInvitation();
        return;
      }
      await enterWorkspace(platform, await acceptInvitation(platform, input.token));
    },
  });
}

// Answers an invitation for the developer's own address, from the console.
export function useAnswerReceivedInvitation() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: async (input: { invitation: string; accept: boolean }) => {
      const platform = platformOf(base);
      if (!input.accept) {
        await declineReceivedInvitation(platform, input.invitation);
        return;
      }
      await enterWorkspace(platform, await acceptReceivedInvitation(platform, input.invitation));
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: RECEIVED_INVITATIONS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
}
