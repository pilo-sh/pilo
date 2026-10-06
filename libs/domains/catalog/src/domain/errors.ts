export class CatalogInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CatalogInvalidError';
  }
}

export class OfferNotFoundError extends Error {
  constructor() {
    super('Offer not found');
    this.name = 'OfferNotFoundError';
  }
}

export class OfferKeyTakenError extends Error {
  constructor() {
    super('An offer with this key already exists');
    this.name = 'OfferKeyTakenError';
  }
}

export class OfferInUseError extends Error {
  constructor() {
    super('This offer was sold: deactivate it instead');
    this.name = 'OfferInUseError';
  }
}

export class RevisionNotFoundError extends Error {
  constructor() {
    super('Offer revision not found');
    this.name = 'RevisionNotFoundError';
  }
}

export class PriceNotFoundError extends Error {
  constructor() {
    super('Price not found');
    this.name = 'PriceNotFoundError';
  }
}

export class SubscriptionNotFoundError extends Error {
  constructor() {
    super('Subscription not found');
    this.name = 'SubscriptionNotFoundError';
  }
}

export class PurchaseNotFoundError extends Error {
  constructor() {
    super('Purchase not found');
    this.name = 'PurchaseNotFoundError';
  }
}

export class GroupAlreadyActiveError extends Error {
  constructor(readonly groupKey: string) {
    super(
      `This organization already has an active offer of the group "${groupKey}": change it instead`,
    );
    this.name = 'GroupAlreadyActiveError';
  }
}

export class OfferGroupNotFoundError extends Error {
  constructor() {
    super('Offer group not found');
    this.name = 'OfferGroupNotFoundError';
  }
}

export class OfferGroupKeyTakenError extends Error {
  constructor() {
    super('An offer group with this key already exists');
    this.name = 'OfferGroupKeyTakenError';
  }
}

export class OfferGroupInUseError extends Error {
  constructor() {
    super('This group still has offers');
    this.name = 'OfferGroupInUseError';
  }
}

export class MarketNotFoundError extends Error {
  constructor() {
    super('Market not found');
    this.name = 'MarketNotFoundError';
  }
}

export class MarketKeyTakenError extends Error {
  constructor() {
    super('A market with this key already exists');
    this.name = 'MarketKeyTakenError';
  }
}

export class PriceCadenceTakenError extends Error {
  constructor() {
    super('An active price already exists for this offer, market and cadence: deactivate it first');
    this.name = 'PriceCadenceTakenError';
  }
}

export class TranslationNotFoundError extends Error {
  constructor() {
    super('Translation not found');
    this.name = 'TranslationNotFoundError';
  }
}

export class SubscriptionEndedError extends Error {
  constructor() {
    super('This subscription has ended');
    this.name = 'SubscriptionEndedError';
  }
}

// A paid subscription follows billing (ADR-009 § 5): it changes or ends through billing only.
export class SubscriptionBillingManagedError extends Error {
  constructor() {
    super('This subscription is managed by billing');
    this.name = 'SubscriptionBillingManagedError';
  }
}

export class OrganizationNotFoundError extends Error {
  constructor() {
    super('Organization not found');
    this.name = 'OrganizationNotFoundError';
  }
}

export class PersonNotAuthenticatedError extends Error {
  constructor() {
    super('The session is invalid or has expired');
    this.name = 'PersonNotAuthenticatedError';
  }
}

export class AccessPendingError extends Error {
  constructor() {
    super('This account is on the waitlist: access is not granted yet');
    this.name = 'AccessPendingError';
  }
}

export class PermissionDeniedError extends Error {
  constructor(readonly permission: string) {
    super(`Permission "${permission}" is required`);
    this.name = 'PermissionDeniedError';
  }
}
