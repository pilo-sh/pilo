import { ORGANIZATION_NAME_MAX_LENGTH } from './organizations.constants.js';
import type { OrganizationState } from './organizations.types.js';
import { OrganizationsInvalidError } from './errors.js';

export function normalizeOrganizationName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > ORGANIZATION_NAME_MAX_LENGTH) {
    throw new OrganizationsInvalidError(
      `name must contain between 1 and ${ORGANIZATION_NAME_MAX_LENGTH} characters`,
    );
  }
  return trimmed;
}

// The tenant: a team using the customer's product (a « workspace » for Pilo). Deletion is
// logical: the organization disappears, its history stays.
export class Organization {
  private constructor(private state: OrganizationState) {}

  static create(input: { id: string; name: string; createdBy: string; now: Date }): Organization {
    return new Organization({
      id: input.id,
      name: normalizeOrganizationName(input.name),
      createdBy: input.createdBy,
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
    this.state = { ...this.state, name: normalizeOrganizationName(name), updatedAt: now };
  }

  delete(by: string, now: Date): void {
    this.state = { ...this.state, deletedAt: now, deletedBy: by, updatedAt: now };
  }

  get id(): string {
    return this.state.id;
  }

  get isDeleted(): boolean {
    return this.state.deletedAt !== null;
  }

  toState(): OrganizationState {
    return { ...this.state };
  }
}
