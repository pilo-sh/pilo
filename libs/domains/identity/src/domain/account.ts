import {
  ACCOUNT_AVATAR_PATH,
  AVATAR_URL_MAX_LENGTH,
  EMAIL_MAX_LENGTH,
  EMAIL_PATTERN,
  FIRST_NAME_MAX_LENGTH,
  LOCALE_PATTERN,
} from './identity.constants.js';
import type { AccessLevel, AccountState, ProfileChanges } from './identity.types.js';
import { IdentityInvalidError } from './errors.js';

export function normalizeEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalized) || normalized.length > EMAIL_MAX_LENGTH) {
    throw new IdentityInvalidError('Invalid email address');
  }
  return normalized;
}

export function normalizeFirstName(firstName: string): string {
  const trimmed = firstName.trim();
  if (trimmed.length === 0 || trimmed.length > FIRST_NAME_MAX_LENGTH) {
    throw new IdentityInvalidError(
      `firstName must contain between 1 and ${FIRST_NAME_MAX_LENGTH} characters`,
    );
  }
  return trimmed;
}

export function assertLocale(locale: string): string {
  if (!LOCALE_PATTERN.test(locale)) {
    throw new IdentityInvalidError(`Invalid locale "${locale}"`);
  }
  return locale;
}

function assertAvatarUrl(url: string | null): string | null {
  if (url === null) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new IdentityInvalidError('avatarUrl must be an absolute URL');
  }
  if (parsed.protocol !== 'https:' || url.length > AVATAR_URL_MAX_LENGTH) {
    throw new IdentityInvalidError('avatarUrl must be an https URL');
  }
  return url;
}

// A person's business identity on the instance. Credentials and sessions are handled by the
// authentication provider (Better Auth, ADR-003) and never appear here.
export class Account {
  private constructor(private state: AccountState) {}

  static restore(state: AccountState): Account {
    return new Account({ ...state });
  }

  changeProfile(changes: ProfileChanges, now: Date): void {
    this.state = {
      ...this.state,
      firstName:
        changes.firstName === undefined
          ? this.state.firstName
          : normalizeFirstName(changes.firstName),
      avatarUrl:
        changes.avatarUrl === undefined ? this.state.avatarUrl : assertAvatarUrl(changes.avatarUrl),
      locale: changes.locale === undefined ? this.state.locale : assertLocale(changes.locale),
      updatedAt: now,
    };
  }

  // A photo the person uploaded (ADR-027): Pilo serves it at a path of the API.
  useUploadedAvatar(avatarId: string, now: Date): void {
    this.state = { ...this.state, avatarUrl: `${ACCOUNT_AVATAR_PATH}${avatarId}`, updatedAt: now };
  }

  // No photo at all, whatever its source (the person, or an admin moderating).
  removeAvatar(now: Date): void {
    this.state = { ...this.state, avatarUrl: null, updatedAt: now };
  }

  // The account asks for another address (#404): it keeps signing in with the current one until
  // the new one is verified. A new request replaces the pending one.
  startEmailChange(newEmail: string, now: Date): void {
    const pendingEmail = normalizeEmail(newEmail);
    if (pendingEmail === this.state.email) {
      throw new IdentityInvalidError('The new address is the one the account already has');
    }
    this.state = { ...this.state, pendingEmail, updatedAt: now };
  }

  // Idempotent.
  cancelEmailChange(now: Date): void {
    if (this.state.pendingEmail !== null) {
      this.state = { ...this.state, pendingEmail: null, updatedAt: now };
    }
  }

  changeAccess(access: AccessLevel, now: Date): void {
    this.state = { ...this.state, access, updatedAt: now };
  }

  // Idempotent: a suspended account keeps the date it was first suspended.
  suspend(now: Date): void {
    if (this.state.suspendedAt === null) {
      this.state = { ...this.state, suspendedAt: now, updatedAt: now };
    }
  }

  reinstate(now: Date): void {
    if (this.state.suspendedAt !== null) {
      this.state = { ...this.state, suspendedAt: null, updatedAt: now };
    }
  }

  get twoFactor(): boolean {
    return this.state.twoFactor;
  }

  get isSuspended(): boolean {
    return this.state.suspendedAt !== null;
  }

  get id(): string {
    return this.state.id;
  }

  get email(): string {
    return this.state.email;
  }

  get pendingEmail(): string | null {
    return this.state.pendingEmail;
  }

  get emailVerified(): boolean {
    return this.state.emailVerified;
  }

  get firstName(): string {
    return this.state.firstName;
  }

  get locale(): string {
    return this.state.locale;
  }

  toState(): AccountState {
    return { ...this.state };
  }
}
