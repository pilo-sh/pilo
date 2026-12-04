export class CatalogInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CatalogInvalidError';
  }
}

export class ProductNotFoundError extends Error {
  constructor() {
    super('Product not found');
    this.name = 'ProductNotFoundError';
  }
}

export class ProductKeyTakenError extends Error {
  constructor() {
    super('A product with this key already exists');
    this.name = 'ProductKeyTakenError';
  }
}

export class ProductInUseError extends Error {
  constructor() {
    super('This product was sold: deactivate it instead');
    this.name = 'ProductInUseError';
  }
}

export class RevisionNotFoundError extends Error {
  constructor() {
    super('Product revision not found');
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
      `This organization already has an active product of the group "${groupKey}": change it instead`,
    );
    this.name = 'GroupAlreadyActiveError';
  }
}

export class ProductGroupNotFoundError extends Error {
  constructor() {
    super('Product group not found');
    this.name = 'ProductGroupNotFoundError';
  }
}

export class ProductGroupKeyTakenError extends Error {
  constructor() {
    super('A product group with this key already exists');
    this.name = 'ProductGroupKeyTakenError';
  }
}

export class ProductGroupInUseError extends Error {
  constructor() {
    super('This group still has products');
    this.name = 'ProductGroupInUseError';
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
    super(
      'An active price already exists for this product, market and cadence: deactivate it first',
    );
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

// A Sales export would hold more rows than it may (#217): narrow the filters.
export class SalesExportTooLargeError extends Error {
  constructor(readonly max: number) {
    super(`The export holds more than ${max} rows: narrow the dates or the filters`);
    this.name = 'SalesExportTooLargeError';
  }
}
