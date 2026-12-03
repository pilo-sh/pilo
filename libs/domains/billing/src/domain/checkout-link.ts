import { randomBytes } from 'node:crypto';
import {
  CHECKOUT_LINK_NAME_MAX_LENGTH,
  CHECKOUT_LINK_TOKEN_BYTES,
  MAX_CHECKOUT_QUANTITY,
} from './billing.constants.js';
import type {
  CheckoutLinkChanges,
  CheckoutLinkRefusal,
  CheckoutLinkState,
} from './billing.types.js';
import { assertExpiry } from './discount.js';
import { BillingInvalidError, CheckoutLinkArchivedError } from './errors.js';
import { assertUrlTemplate } from './url-template.js';

// A record an admin shares to buy one catalog price (ADR-017 § 4): the SaaS's app reads it with
// its API key, shows its own page and creates the checkout. Platform hosts no page.
export class CheckoutLink {
  private constructor(private state: CheckoutLinkState) {}

  static create(input: {
    id: string;
    name: string;
    catalogPriceId: string;
    quantity: number;
    promotionCodeId: string | null;
    successUrlTemplate: string | null;
    cancelUrlTemplate: string | null;
    expiresAt: Date | null;
    now: Date;
  }): CheckoutLink {
    return new CheckoutLink({
      id: input.id,
      token: randomBytes(CHECKOUT_LINK_TOKEN_BYTES).toString('base64url'),
      name: assertName(input.name),
      catalogPriceId: input.catalogPriceId,
      quantity: assertQuantity(input.quantity),
      promotionCodeId: input.promotionCodeId,
      successUrlTemplate: assertTemplate('successUrlTemplate', input.successUrlTemplate),
      cancelUrlTemplate: assertTemplate('cancelUrlTemplate', input.cancelUrlTemplate),
      expiresAt: assertExpiry(input.expiresAt, input.now),
      archivedAt: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: CheckoutLinkState): CheckoutLink {
    return new CheckoutLink({ ...state });
  }

  get id(): string {
    return this.state.id;
  }

  get isArchived(): boolean {
    return this.state.archivedAt !== null;
  }

  // Why the link may not start a checkout now, on its own rules; the price and the code are
  // checked by the caller.
  refusal(now: Date): CheckoutLinkRefusal | null {
    if (this.isArchived) {
      return 'ARCHIVED';
    }
    if (this.state.expiresAt !== null && this.state.expiresAt <= now) {
      return 'EXPIRED';
    }
    return null;
  }

  update(changes: CheckoutLinkChanges, now: Date): void {
    if (this.isArchived) {
      throw new CheckoutLinkArchivedError();
    }
    this.state = {
      ...this.state,
      ...(changes.name === undefined ? {} : { name: assertName(changes.name) }),
      ...(changes.quantity === undefined ? {} : { quantity: assertQuantity(changes.quantity) }),
      ...(changes.promotionCodeId === undefined
        ? {}
        : { promotionCodeId: changes.promotionCodeId }),
      ...(changes.successUrlTemplate === undefined
        ? {}
        : {
            successUrlTemplate: assertTemplate('successUrlTemplate', changes.successUrlTemplate),
          }),
      ...(changes.cancelUrlTemplate === undefined
        ? {}
        : { cancelUrlTemplate: assertTemplate('cancelUrlTemplate', changes.cancelUrlTemplate) }),
      ...(changes.expiresAt === undefined
        ? {}
        : { expiresAt: assertExpiry(changes.expiresAt, now) }),
      updatedAt: now,
    };
  }

  archive(now: Date): void {
    if (this.state.archivedAt === null) {
      this.state = { ...this.state, archivedAt: now, updatedAt: now };
    }
  }

  toState(): CheckoutLinkState {
    return { ...this.state };
  }
}

function assertName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > CHECKOUT_LINK_NAME_MAX_LENGTH) {
    throw new BillingInvalidError(`name must be 1 to ${CHECKOUT_LINK_NAME_MAX_LENGTH} characters`);
  }
  return trimmed;
}

function assertQuantity(quantity: number): number {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_CHECKOUT_QUANTITY) {
    throw new BillingInvalidError(`quantity must be between 1 and ${MAX_CHECKOUT_QUANTITY}`);
  }
  return quantity;
}

function assertTemplate(field: string, value: string | null): string | null {
  assertUrlTemplate(field, value);
  return value;
}
