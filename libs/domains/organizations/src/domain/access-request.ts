import { ACCESS_REQUEST_MESSAGE_MAX_LENGTH } from './organizations.constants.js';
import type { AccessRequestState } from './organizations.types.js';
import { AccessRequestNotPendingError, OrganizationsInvalidError } from './errors.js';

// A person asking to join an organization; members who can invite accept (with a role) or
// refuse it.
export class AccessRequest {
  private constructor(private state: AccessRequestState) {}

  static create(input: {
    id: string;
    organizationId: string;
    accountId: string;
    message?: string | null;
    now: Date;
  }): AccessRequest {
    const message = input.message?.trim() || null;
    if (message !== null && message.length > ACCESS_REQUEST_MESSAGE_MAX_LENGTH) {
      throw new OrganizationsInvalidError(
        `message must contain at most ${ACCESS_REQUEST_MESSAGE_MAX_LENGTH} characters`,
      );
    }
    return new AccessRequest({
      id: input.id,
      organizationId: input.organizationId,
      accountId: input.accountId,
      message,
      status: 'pending',
      roleId: null,
      decidedBy: null,
      decidedAt: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: AccessRequestState): AccessRequest {
    return new AccessRequest({ ...state });
  }

  accept(roleId: string, by: string, now: Date): void {
    this.assertPending();
    this.state = {
      ...this.state,
      status: 'accepted',
      roleId,
      decidedBy: by,
      decidedAt: now,
      updatedAt: now,
    };
  }

  refuse(by: string, now: Date): void {
    this.assertPending();
    this.state = {
      ...this.state,
      status: 'refused',
      decidedBy: by,
      decidedAt: now,
      updatedAt: now,
    };
  }

  cancel(now: Date): void {
    this.assertPending();
    this.state = { ...this.state, status: 'cancelled', updatedAt: now };
  }

  private assertPending(): void {
    if (this.state.status !== 'pending') {
      throw new AccessRequestNotPendingError(this.state.status);
    }
  }

  get id(): string {
    return this.state.id;
  }

  get organizationId(): string {
    return this.state.organizationId;
  }

  get accountId(): string {
    return this.state.accountId;
  }

  toState(): AccessRequestState {
    return { ...this.state };
  }
}
