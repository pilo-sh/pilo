import { GROUP_KEY_PATTERN, OFFER_NAME_MAX_LENGTH } from './catalog.constants.js';
import type { GroupSelection, OfferGroupState } from './catalog.types.js';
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

// How offers combine: SINGLE allows one effectively active offer of the group per
// organization (subscription or purchase), MULTIPLE allows any number. Offers without a
// group combine freely.
export class OfferGroup {
  private constructor(private state: OfferGroupState) {}

  static create(input: {
    id: string;
    key: string;
    name: string;
    selection: GroupSelection;
    now: Date;
  }): OfferGroup {
    if (!GROUP_KEY_PATTERN.test(input.key)) {
      throw new CatalogInvalidError(
        'key must contain lowercase letters, digits, `_`, `.` or `-` (50 at most)',
      );
    }
    return new OfferGroup({
      id: input.id,
      key: input.key,
      name: normalizeName(input.name),
      selection: input.selection,
      defaultOfferId: null,
      defaultPriceId: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: OfferGroupState): OfferGroup {
    return new OfferGroup({ ...state });
  }

  rename(name: string, now: Date): void {
    this.state = { ...this.state, name: normalizeName(name), updatedAt: now };
  }

  // The offer (at a recurring price) given to organizations with nothing active in the group.
  setDefault(value: { offerId: string; priceId: string } | null, now: Date): void {
    if (value !== null && this.state.selection !== 'SINGLE') {
      throw new CatalogInvalidError('Only a SINGLE group has a default offer');
    }
    this.state = {
      ...this.state,
      defaultOfferId: value?.offerId ?? null,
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

  get defaultOffer(): { offerId: string; priceId: string } | null {
    return this.state.defaultOfferId && this.state.defaultPriceId
      ? { offerId: this.state.defaultOfferId, priceId: this.state.defaultPriceId }
      : null;
  }

  toState(): OfferGroupState {
    return { ...this.state };
  }
}
