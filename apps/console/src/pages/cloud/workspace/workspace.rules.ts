import type { PlatformMember, PlatformWorkspaceRole } from '@/platform/platform.types';
import { ASSIGNABLE_ROLES } from './workspace.constants';

// Whether `actor` may change or remove a member: an owner anyone, an admin anyone but an owner.
// Oneself is left by leaving, not managed.
export function canManage(actor: PlatformWorkspaceRole, member: PlatformMember): boolean {
  if (member.self) return false;
  return actor === 'owner' || (actor === 'admin' && member.role !== 'owner');
}

// Deleting an application is its workspace's owners' and admins' (the decision of 2026-12-10:
// an admin manages applications and members, a developer works in them).
export function canDeleteApplication(role: PlatformWorkspaceRole | undefined): boolean {
  return role === 'owner' || role === 'admin';
}

export function canInvite(actor: PlatformWorkspaceRole): boolean {
  return ASSIGNABLE_ROLES[actor].length > 0;
}

// The name a member is shown by: their name, otherwise their address.
export function memberLabel(member: { name: string | null; email: string }): string {
  return member.name ?? member.email;
}
