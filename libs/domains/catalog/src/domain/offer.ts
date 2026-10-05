import { OFFER_KEY_PATTERN, OFFER_NAME_MAX_LENGTH } from './catalog.constants.js';
import type { OfferKind, OfferState } from './catalog.types.js';
import { CatalogInvalidError } from './errors.js';

function normalizeName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > OFFER_NAME_MAX_LENGTH) {
    throw new CatalogInvalidError(
      `name must contain between 1 and ${OFFER_NAME_MAX_LENGTH} characters`,
    );
  }
  return trimmed;
}

// Something the instance sells: a plan, a module, a bundle, an add-on or a service. What it
// grants lives in its revisions; how it combines with others, in its group.
export class Offer {
  private constructor(private state: OfferState) {}

  static create(input: {
    id: string;
    key: string;
    name: string;
    kind: OfferKind;
    groupId: string | null;
    now: Date;
  }): Offer {
    if (!OFFER_KEY_PATTERN.test(input.key)) {
      throw new CatalogInvalidError(
        'key must contain letters, digits, `_`, `.` or `-` (50 at most)',
      );
    }
    return new Offer({
      id: input.id,
      key: input.key,
      name: normalizeName(input.name),
      kind: input.kind,
      groupId: input.groupId,
      currentRevision: 1,
      active: true,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: OfferState): Offer {
    return new Offer({ ...state });
  }

  change(input: { name?: string; active?: boolean }, now: Date): void {
    this.state = {
      ...this.state,
      name: input.name === undefined ? this.state.name : normalizeName(input.name),
      active: input.active ?? this.state.active,
      updatedAt: now,
    };
  }

  // Only for an offer never sold: the group decides how its subscriptions combine.
  moveToGroup(groupId: string | null, now: Date): void {
    this.state = { ...this.state, groupId, updatedAt: now };
  }

  // A new revision becomes the one offered to new customers.
  publishRevision(number: number, now: Date): void {
    this.state = { ...this.state, currentRevision: number, updatedAt: now };
  }

  get id(): string {
    return this.state.id;
  }

  get name(): string {
    return this.state.name;
  }

  get key(): string {
    return this.state.key;
  }

  get kind(): OfferKind {
    return this.state.kind;
  }

  get groupId(): string | null {
    return this.state.groupId;
  }

  get currentRevision(): number {
    return this.state.currentRevision;
  }

  get active(): boolean {
    return this.state.active;
  }

  toState(): OfferState {
    return { ...this.state };
  }
}
