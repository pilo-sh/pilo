import {
  LOGO_URL_MAX_LENGTH,
  ORGANIZATION_LOGO_PATH,
  ORGANIZATION_NAME_MAX_LENGTH,
} from './organizations.constants.js';
import type { OrganizationKind, OrganizationState } from './organizations.types.js';
import {
  OrganizationAlreadyTeamError,
  OrganizationConversionRequiredError,
  OrganizationsInvalidError,
} from './errors.js';

// The application's own address for a logo (ADR-026 § 1): absolute https, never fetched.
export function normalizeLogoUrl(url: string): string {
  const trimmed = url.trim();
  if (!URL.canParse(trimmed) || trimmed.length > LOGO_URL_MAX_LENGTH) {
    throw new OrganizationsInvalidError(
      `logoUrl must be an https URL of ${LOGO_URL_MAX_LENGTH} characters at most`,
    );
  }
  if (new URL(trimmed).protocol !== 'https:') {
    throw new OrganizationsInvalidError('logoUrl must be an https URL');
  }
  return trimmed;
}

export function normalizeOrganizationName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > ORGANIZATION_NAME_MAX_LENGTH) {
    throw new OrganizationsInvalidError(
      `name must contain between 1 and ${ORGANIZATION_NAME_MAX_LENGTH} characters`,
    );
  }
  return trimmed;
}

// The tenant, and the only one: a team using the customer's product (its « workspace », say),
// or one person's PERSONAL space. Every resource hangs on its id, whatever its kind:
// converting a PERSONAL organization to a TEAM moves nothing. Deletion is logical: the
// organization disappears, its history stays.
export class Organization {
  private constructor(private state: OrganizationState) {}

  static create(input: { id: string; name: string; createdBy: string; now: Date }): Organization {
    return new Organization({
      id: input.id,
      kind: 'TEAM',
      name: normalizeOrganizationName(input.name),
      logoUrl: null,
      createdBy: input.createdBy,
      createdAt: input.now,
      updatedAt: input.now,
      deletedAt: null,
      deletedBy: null,
    });
  }

  // One person's own space: no name, they stay its only member until they convert it.
  static createPersonal(input: { id: string; accountId: string; now: Date }): Organization {
    return new Organization({
      id: input.id,
      kind: 'PERSONAL',
      name: null,
      logoUrl: null,
      createdBy: input.accountId,
      createdAt: input.now,
      updatedAt: input.now,
      deletedAt: null,
      deletedBy: null,
    });
  }

  static restore(state: OrganizationState): Organization {
    return new Organization({ ...state });
  }

  rename(name: string, now: Date): void {
    this.assertTeam();
    this.state = { ...this.state, name: normalizeOrganizationName(name), updatedAt: now };
  }

  // The application's own address for its logo, or none (ADR-026 § 1).
  useLogoAddress(url: string | null, now: Date): void {
    this.state = {
      ...this.state,
      logoUrl: url === null ? null : normalizeLogoUrl(url),
      updatedAt: now,
    };
  }

  // An image Pilo stores and serves under its public id.
  useUploadedLogo(logoId: string, now: Date): void {
    this.state = { ...this.state, logoUrl: `${ORGANIZATION_LOGO_PATH}${logoId}`, updatedAt: now };
  }

  // Explicit and one-way: the same organization, now named and open to members.
  convertToTeam(name: string, now: Date): void {
    if (this.state.kind === 'TEAM') {
      throw new OrganizationAlreadyTeamError();
    }
    this.state = {
      ...this.state,
      kind: 'TEAM',
      name: normalizeOrganizationName(name),
      updatedAt: now,
    };
  }

  // `by` is null when no member acted: the admin deleted it (#512).
  delete(by: string | null, now: Date): void {
    this.state = { ...this.state, deletedAt: now, deletedBy: by, updatedAt: now };
  }

  // Members join a TEAM only: never a silent conversion.
  assertTeam(): void {
    if (this.state.kind === 'PERSONAL') {
      throw new OrganizationConversionRequiredError();
    }
  }

  get id(): string {
    return this.state.id;
  }

  get kind(): OrganizationKind {
    return this.state.kind;
  }

  get isPersonal(): boolean {
    return this.state.kind === 'PERSONAL';
  }

  get isDeleted(): boolean {
    return this.state.deletedAt !== null;
  }

  toState(): OrganizationState {
    return { ...this.state };
  }
}
