import {
  DAY_IN_MS,
  EMAIL_MAX_LENGTH,
  EMAIL_PATTERN,
  INVITATION_TTL_DAYS,
} from './organizations.constants.js';
import type { InvitationState, InvitationStatus } from './organizations.types.js';
import { InvitationNotPendingError, OrganizationsInvalidError } from './errors.js';

export function normalizeInvitationEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalized) || normalized.length > EMAIL_MAX_LENGTH) {
    throw new OrganizationsInvalidError('Invalid email address');
  }
  return normalized;
}

// An invitation to join an organization with a role, sent by email as a link. Used, revoked or
// expired invitations stay described.
export class Invitation {
  private constructor(private state: InvitationState) {}

  static issue(input: {
    id: string;
    organizationId: string;
    email: string;
    roleId: string;
    tokenHash: string;
    invitedBy: string;
    now: Date;
  }): Invitation {
    const { now, ...invitation } = input;
    return new Invitation({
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

  static restore(state: InvitationState): Invitation {
    return new Invitation({ ...state });
  }

  // Inviting the same email again sends a new link, valid from now, with the new role.
  reissue(input: { roleId: string; tokenHash: string; invitedBy: string; now: Date }): void {
    this.assertPending(input.now, { allowExpired: true });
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
    this.assertPending(now);
    this.state = {
      ...this.state,
      status,
      respondedBy: accountId,
      respondedAt: now,
      updatedAt: now,
    };
  }

  private assertPending(now: Date, options: { allowExpired?: boolean } = {}): void {
    const status = this.statusAt(now);
    if (status !== 'pending' && !(options.allowExpired && status === 'expired')) {
      throw new InvitationNotPendingError(status);
    }
  }

  get id(): string {
    return this.state.id;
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

  toState(): InvitationState {
    return { ...this.state };
  }
}
