import type { MembershipState } from './organizations.types.js';

// Links an account to an organization with an organization role.
export class Membership {
  private constructor(private state: MembershipState) {}

  static create(input: {
    id: string;
    organizationId: string;
    accountId: string;
    roleId: string;
    now: Date;
  }): Membership {
    const { now, ...membership } = input;
    return new Membership({ ...membership, createdAt: now, updatedAt: now });
  }

  static restore(state: MembershipState): Membership {
    return new Membership({ ...state });
  }

  changeRole(roleId: string, now: Date): void {
    this.state = { ...this.state, roleId, updatedAt: now };
  }

  get id(): string {
    return this.state.id;
  }

  get accountId(): string {
    return this.state.accountId;
  }

  get organizationId(): string {
    return this.state.organizationId;
  }

  get roleId(): string {
    return this.state.roleId;
  }

  toState(): MembershipState {
    return { ...this.state };
  }
}
