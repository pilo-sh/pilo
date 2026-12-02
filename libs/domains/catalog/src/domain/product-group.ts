import { GROUP_KEY_PATTERN, PRODUCT_NAME_MAX_LENGTH } from './catalog.constants.js';
import type { GroupSelection, ProductGroupState } from './catalog.types.js';
import { CatalogInvalidError } from './errors.js';

function normalizeName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > PRODUCT_NAME_MAX_LENGTH) {
    throw new CatalogInvalidError(
      `name must contain between 1 and ${PRODUCT_NAME_MAX_LENGTH} characters`,
    );
  }
  return trimmed;
}

// How products combine: SINGLE allows one effectively active product of the group per
// organization (subscription or purchase), MULTIPLE allows any number. Products without a
// group combine freely.
export class ProductGroup {
  private constructor(private state: ProductGroupState) {}

  static create(input: {
    id: string;
    key: string;
    name: string;
    selection: GroupSelection;
    now: Date;
  }): ProductGroup {
    if (!GROUP_KEY_PATTERN.test(input.key)) {
      throw new CatalogInvalidError(
        'key must contain lowercase letters, digits, `_`, `.` or `-` (50 at most)',
      );
    }
    return new ProductGroup({
      id: input.id,
      key: input.key,
      name: normalizeName(input.name),
      selection: input.selection,
      defaultProductId: null,
      defaultPriceId: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: ProductGroupState): ProductGroup {
    return new ProductGroup({ ...state });
  }

  rename(name: string, now: Date): void {
    this.state = { ...this.state, name: normalizeName(name), updatedAt: now };
  }

  // The product (at a recurring price) given to organizations with nothing active in the group.
  setDefault(value: { productId: string; priceId: string } | null, now: Date): void {
    if (value !== null && this.state.selection !== 'SINGLE') {
      throw new CatalogInvalidError('Only a SINGLE group has a default product');
    }
    this.state = {
      ...this.state,
      defaultProductId: value?.productId ?? null,
      defaultPriceId: value?.priceId ?? null,
      updatedAt: now,
    };
  }

  get id(): string {
    return this.state.id;
  }

  get key(): string {
    return this.state.key;
  }

  get selection(): GroupSelection {
    return this.state.selection;
  }

  get isExclusive(): boolean {
    return this.state.selection === 'SINGLE';
  }

  get defaultProduct(): { productId: string; priceId: string } | null {
    return this.state.defaultProductId && this.state.defaultPriceId
      ? { productId: this.state.defaultProductId, priceId: this.state.defaultPriceId }
      : null;
  }

  toState(): ProductGroupState {
    return { ...this.state };
  }
}
