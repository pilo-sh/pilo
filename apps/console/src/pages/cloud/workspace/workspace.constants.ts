import type { PlatformWorkspaceRole } from '@/platform/platform.types';

export const WORKSPACES_QUERY_KEY = ['platform-workspaces'] as const;
export const PLATFORM_APPLICATIONS_QUERY_KEY = ['platform-applications'] as const;
export const MEMBERS_QUERY_KEY = ['platform-members'] as const;
export const INVITATIONS_QUERY_KEY = ['platform-invitations'] as const;
export const RECEIVED_INVITATIONS_QUERY_KEY = ['platform-received-invitations'] as const;

// The roles a member can give, by their own role: an admin never gives owner.
export const ASSIGNABLE_ROLES: Readonly<
  Record<PlatformWorkspaceRole, readonly PlatformWorkspaceRole[]>
> = {
  owner: ['owner', 'admin', 'developer'],
  admin: ['admin', 'developer'],
  developer: [],
};

// The role an invitation offers unless the inviter picks another.
export const DEFAULT_INVITED_ROLE: PlatformWorkspaceRole = 'developer';

// Where an emailed invitation link's token waits while its reader signs in or signs up: this tab
// only, gone once the invitation is answered.
export const INVITATION_TOKEN_STORAGE_KEY = 'console_invitation';
