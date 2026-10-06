import { ORGANIZATION_NAME_MAX_LENGTH } from './organizations.constants.js';
import type { OrganizationKind, OrganizationState } from './organizations.types.js';
import {
  OrganizationAlreadyTeamError,
  OrganizationConversionRequiredError,
  OrganizationsInvalidError,
} from './errors.js';

export function normalizeOrganizationName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > ORGANIZATION_NAME_MAX_LENGTH) {
    throw new OrganizationsInvalidError(
      `name must contain between 1 and ${ORGANIZATION_NAME_MAX_LENGTH} characters`,
    );
  }
  return trimmed;
}

// The tenant, and the only one: a team using the customer's product (a « workspace » for
// Pilo), or one person's PERSONAL space. Every resource hangs on its id, whatever its kind:
// converting a PERSONAL organization to a TEAM moves nothing. Deletion is logical: the
// organization disappears, its history stays.
export class Organization {
  private constructor(private state: OrganizationState) {}

  static create(input: { id: string; name: string; createdBy: string; now: Date }): Organization {
    return new Organization({
      id: input.id,
      kind: 'TEAM',
      name: normalizeOrganizationName(input.name),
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

  delete(by: string, now: Date): void {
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
