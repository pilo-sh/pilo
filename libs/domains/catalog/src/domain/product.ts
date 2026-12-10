import { PRODUCT_KEY_PATTERN, PRODUCT_NAME_MAX_LENGTH } from './catalog.constants.js';
import type { Metadata, ProductKind, ProductState, ProductVisibility } from './catalog.types.js';
import { CatalogInvalidError } from './errors.js';
import { assertMetadata } from './metadata.js';

function normalizeName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > PRODUCT_NAME_MAX_LENGTH) {
    throw new CatalogInvalidError(
      `name must contain between 1 and ${PRODUCT_NAME_MAX_LENGTH} characters`,
    );
  }
  return trimmed;
}

// Something the instance sells: a plan, a module, a bundle, an add-on or a service. What it
// grants lives in its revisions; how it combines with others, in its group.
export class Product {
  private constructor(private state: ProductState) {}

  static create(input: {
    id: string;
    key: string;
    name: string;
    kind: ProductKind;
    groupId: string | null;
    metadata?: Metadata;
    visibility?: ProductVisibility;
    // false: created without being offered yet (a product drafted from elsewhere).
    active?: boolean;
    now: Date;
  }): Product {
    if (!PRODUCT_KEY_PATTERN.test(input.key)) {
      throw new CatalogInvalidError(
        'key must contain letters, digits, `_`, `.` or `-` (50 at most)',
      );
    }
    return new Product({
      id: input.id,
      key: input.key,
      name: normalizeName(input.name),
      kind: input.kind,
      groupId: input.groupId,
      currentRevision: 1,
      active: input.active ?? true,
      metadata: assertMetadata(input.metadata ?? {}),
      visibility: input.visibility ?? 'PUBLIC',
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: ProductState): Product {
    return new Product({ ...state });
  }

  // Metadata given replaces the whole map.
  change(
    input: {
      name?: string;
      active?: boolean;
      metadata?: Metadata;
      visibility?: ProductVisibility;
    },
    now: Date,
  ): void {
    this.state = {
      ...this.state,
      name: input.name === undefined ? this.state.name : normalizeName(input.name),
      active: input.active ?? this.state.active,
      metadata: input.metadata === undefined ? this.state.metadata : assertMetadata(input.metadata),
      visibility: input.visibility ?? this.state.visibility,
      updatedAt: now,
    };
  }

  // Only for a product never sold: the group decides how its subscriptions combine.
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

  get kind(): ProductKind {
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

  // Unlisted: sold through a checkout link or by the admin only (#239).
  get isPrivate(): boolean {
    return this.state.visibility === 'PRIVATE';
  }

  toState(): ProductState {
    return { ...this.state };
  }
}
