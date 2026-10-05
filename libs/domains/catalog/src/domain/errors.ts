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

export class PlanAlreadyActiveError extends Error {
  constructor() {
    super('This organization already has a plan: change it instead');
    this.name = 'PlanAlreadyActiveError';
  }
}

export class SubscriptionEndedError extends Error {
  constructor() {
    super('This subscription has ended');
    this.name = 'SubscriptionEndedError';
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
