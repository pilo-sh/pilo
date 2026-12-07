import {
  ADMIN_EMAIL_MAX_LENGTH,
  ADMIN_NAME_MAX_LENGTH,
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
  ADMIN_ROLES,
} from './admins.constants.js';
import type { AdminRole, AdminState } from './admins.types.js';
import { AdminInvalidError } from './errors.js';

export function normalizeAdminEmail(email: string): string {
  return email.trim().toLowerCase();
}

// Checked on the password itself, before it is hashed.
export function assertAdminPassword(password: string): void {
  if (password.length < ADMIN_PASSWORD_MIN_LENGTH || password.length > ADMIN_PASSWORD_MAX_LENGTH) {
    throw new AdminInvalidError(
      `A password has ${ADMIN_PASSWORD_MIN_LENGTH} to ${ADMIN_PASSWORD_MAX_LENGTH} characters`,
    );
  }
}

// An admin of the instance (ADR-015 § 4), distinct from the application's users.
export class Admin {
  private constructor(private state: AdminState) {}

  static create(input: {
    id: string;
    email: string;
    name: string;
    role: AdminRole;
    passwordHash: string;
    now: Date;
  }): Admin {
    const email = normalizeAdminEmail(input.email);
    const name = input.name.trim();
    if (!email.includes('@') || email.length > ADMIN_EMAIL_MAX_LENGTH) {
      throw new AdminInvalidError('Invalid email address');
    }
    if (name.length === 0 || name.length > ADMIN_NAME_MAX_LENGTH) {
      throw new AdminInvalidError(`A name has 1 to ${ADMIN_NAME_MAX_LENGTH} characters`);
    }
    if (!ADMIN_ROLES.includes(input.role)) {
      throw new AdminInvalidError('Unknown admin role');
    }
    return new Admin({
      id: input.id,
      email,
      name,
      role: input.role,
      passwordHash: input.passwordHash,
      externalId: null,
      createdAt: input.now,
      updatedAt: input.now,
      lastSignedInAt: null,
    });
  }

  static restore(state: AdminState): Admin {
    return new Admin({ ...state });
  }

  get id(): string {
    return this.state.id;
  }

  get email(): string {
    return this.state.email;
  }

  get role(): AdminRole {
    return this.state.role;
  }

  get passwordHash(): string | null {
    return this.state.passwordHash;
  }

  get name(): string {
    return this.state.name;
  }

  get isOwner(): boolean {
    return this.state.role === 'owner';
  }

  changeRole(role: AdminRole, now: Date): void {
    if (!ADMIN_ROLES.includes(role)) {
      throw new AdminInvalidError('Unknown admin role');
    }
    this.state = { ...this.state, role, updatedAt: now };
  }

  changePassword(passwordHash: string, now: Date): void {
    this.state = { ...this.state, passwordHash, updatedAt: now };
  }

  recordSignIn(now: Date): void {
    this.state = { ...this.state, lastSignedInAt: now, updatedAt: now };
  }

  toState(): AdminState {
    return { ...this.state };
  }
}
