import {
  DAY_IN_MS,
  EMAIL_MAX_LENGTH,
  EMAIL_PATTERN,
  INVITATION_TTL_DAYS,
} from './projects.constants.js';
import type { InvitationStatus, ProjectInvitationState } from './projects.types.js';
import { InvitationNotPendingError, ProjectsInvalidError } from './errors.js';

export function normalizeInvitationEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalized) || normalized.length > EMAIL_MAX_LENGTH) {
    throw new ProjectsInvalidError('Invalid email address');
  }
  return normalized;
}

// An invitation to a project with a project role, sent by email as a link: the way to share a
// project with someone outside the organization. Used, revoked or expired invitations stay
// described.
export class ProjectInvitation {
  private constructor(private state: ProjectInvitationState) {}

  static issue(input: {
    id: string;
    projectId: string;
    organizationId: string;
    email: string;
    roleId: string;
    tokenHash: string;
    invitedBy: string;
    now: Date;
  }): ProjectInvitation {
    const { now, ...invitation } = input;
    return new ProjectInvitation({
      ...invitation,
      email: normalizeInvitationEmail(input.email),
      status: 'pending',
      expiresAt: new Date(now.getTime() + INVITATION_TTL_DAYS * DAY_IN_MS),
      respondedBy: null,
      respondedAt: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  static restore(state: ProjectInvitationState): ProjectInvitation {
    return new ProjectInvitation({ ...state });
  }

  // Inviting the same email again sends a new link, valid from now, with the new role.
  reissue(input: { roleId: string; tokenHash: string; invitedBy: string; now: Date }): void {
    const status = this.statusAt(input.now);
    if (status !== 'pending' && status !== 'expired') {
      throw new InvitationNotPendingError(status);
    }
    this.state = {
      ...this.state,
      roleId: input.roleId,
      tokenHash: input.tokenHash,
      invitedBy: input.invitedBy,
      expiresAt: new Date(input.now.getTime() + INVITATION_TTL_DAYS * DAY_IN_MS),
      updatedAt: input.now,
    };
  }

  statusAt(now: Date): InvitationStatus {
    return this.state.status === 'pending' && this.state.expiresAt <= now
      ? 'expired'
      : this.state.status;
  }

  accept(accountId: string, now: Date): void {
    this.respond('accepted', accountId, now);
  }

  decline(accountId: string, now: Date): void {
    this.respond('declined', accountId, now);
  }

  revoke(accountId: string, now: Date): void {
    this.respond('revoked', accountId, now);
  }

  private respond(status: 'accepted' | 'declined' | 'revoked', accountId: string, now: Date): void {
    const current = this.statusAt(now);
    if (current !== 'pending') {
      throw new InvitationNotPendingError(current);
    }
    this.state = {
      ...this.state,
      status,
      respondedBy: accountId,
      respondedAt: now,
      updatedAt: now,
    };
  }

  get id(): string {
    return this.state.id;
  }

  get projectId(): string {
    return this.state.projectId;
  }

  get organizationId(): string {
    return this.state.organizationId;
  }

  get email(): string {
    return this.state.email;
  }

  get roleId(): string {
    return this.state.roleId;
  }

  get invitedBy(): string {
    return this.state.invitedBy;
  }

  toState(): ProjectInvitationState {
    return { ...this.state };
  }
}
