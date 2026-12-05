import type {
  CheckoutLinkRefusal,
  PriceDifference,
  PromotionCodeRefusal,
} from './billing.types.js';

export class BillingInvalidError extends Error {}

export class BillingNotConfiguredError extends Error {
  constructor() {
    super('Billing is not configured on this instance');
  }
}

// The provider refused the credentials. Messages never carry provider text (it may echo part of
// a secret).
export class ProviderCredentialsRejectedError extends Error {
  constructor() {
    super('The payment provider refused the API secret');
  }
}

// The provider accepts the key, but it lacks permissions Platform uses (a restricted key):
// `permissions` names them in the provider's terms, never with the provider's text.
export class ProviderCredentialsInsufficientError extends Error {
  constructor(readonly permissions: string[]) {
    super(`The API key lacks permissions: ${permissions.join(', ')}`);
    this.name = 'ProviderCredentialsInsufficientError';
  }
}

// The provider refuses to send webhooks to this address (not public, not https in live mode…):
// the admin gives another base URL, or the signing secret of an endpoint registered by hand.
export class WebhookUrlRejectedError extends Error {
  constructor() {
    super('The payment provider refused this webhook address');
    this.name = 'WebhookUrlRejectedError';
  }
}

// The provider failed or could not be reached; `code` is the provider's error kind only.
export class ProviderUnavailableError extends Error {
  constructor(readonly code: string) {
    super(`The payment provider failed (${code})`);
  }
}

export class ConfigurationKeyTakenError extends Error {
  constructor() {
    super('A provider configuration with this key already exists');
  }
}

export class ConfigurationNotFoundError extends Error {
  constructor() {
    super('Provider configuration not found');
  }
}

export class CatalogPriceNotFoundError extends Error {
  constructor() {
    super('Catalog price not found');
  }
}

export class ProviderPriceNotFoundError extends Error {
  constructor() {
    super('Price not found at the payment provider');
  }
}

// The provider's price differs from the catalog's: a mapping never creates a second commercial
// reality.
export class PriceMismatchError extends Error {
  readonly fields: string[];

  // Each differing field with the catalog's value and the provider's (#219).
  constructor(readonly differences: PriceDifference[]) {
    const fields = differences.map((difference) => difference.field);
    super(`The provider's price differs from the catalog price on: ${fields.join(', ')}`);
    this.fields = fields;
  }
}

export class PriceMappingNotFoundError extends Error {
  constructor() {
    super('Price mapping not found');
  }
}

export class SubscriptionNotFoundError extends Error {
  constructor() {
    super('Subscription not found');
  }
}

export class CheckoutNotFoundError extends Error {
  constructor() {
    super('Checkout not found');
  }
}

// The catalog refuses the sale, or the price cannot be paid (no mapping, not one-time yet).
export class NotPayableError extends Error {
  constructor(readonly reason: string) {
    super(`This price cannot be paid: ${reason}`);
  }
}

// The provider's checkout says something else than what was sold: nothing is granted.
export class CheckoutMismatchError extends Error {
  constructor(field: string) {
    super(`The provider's checkout differs from the sale on ${field}`);
  }
}

export class OrganizationNotFoundError extends Error {
  constructor() {
    super('Organization not found');
  }
}

export class PersonNotAuthenticatedError extends Error {
  constructor() {
    super('The session is invalid or has expired');
  }
}

export class AccessPendingError extends Error {
  constructor() {
    super('This account is on the waitlist: access is not granted yet');
  }
}

export class PermissionDeniedError extends Error {
  constructor(readonly permission: string) {
    super(`Permission "${permission}" is required`);
  }
}

export class WebhookSignatureError extends Error {
  constructor() {
    super('Invalid webhook signature');
  }
}

export class UnknownProviderError extends Error {
  constructor(provider: string) {
    super(`Unknown payment provider "${provider}"`);
  }
}

// The catalog or billing refuses a plan change before any provider call.
export class ChangeNotAllowedError extends Error {
  constructor(readonly reason: string) {
    super(`This change is not allowed: ${reason}`);
    this.name = 'ChangeNotAllowedError';
  }
}

// The provider bills a price no catalog price is mapped to (e.g. changed from its dashboard).
export class ProviderPriceNotMappedError extends Error {
  constructor(readonly externalPriceId: string) {
    super(`The provider price ${externalPriceId} is not mapped to a catalog price`);
    this.name = 'ProviderPriceNotMappedError';
  }
}

// The instance has not set where the provider's customer portal sends back.
export class BillingPortalNotConfiguredError extends Error {
  constructor() {
    super('The customer portal is not configured on this instance (portalReturnUrlTemplate)');
    this.name = 'BillingPortalNotConfiguredError';
  }
}

// The organization never started paying: the provider knows no customer for it.
export class NoBillingCustomerError extends Error {
  constructor() {
    super('This organization has no billing account yet');
    this.name = 'NoBillingCustomerError';
  }
}

// Retiring keeps every obligation: the active configuration is disconnected first.
export class ConfigurationActiveError extends Error {
  constructor() {
    super('The active provider configuration must be disconnected before it is retired');
  }
}

// ADR-009: a configuration stays operational until no financial relation uses it.
export class ConfigurationInUseError extends Error {
  constructor(
    readonly subscriptions: number,
    readonly checkouts: number,
  ) {
    super(
      `The provider configuration still has ${subscriptions} ongoing subscription(s) and ${checkouts} unfinished checkout(s)`,
    );
  }
}

// A retired configuration has no secret left: it can no longer reach the provider.
export class ConfigurationRetiredError extends Error {
  constructor() {
    super('This provider configuration is retired');
  }
}

export class DiscountNotFoundError extends Error {
  constructor() {
    super('Discount not found');
  }
}

export class PromotionCodeNotFoundError extends Error {
  constructor() {
    super('Promotion code not found');
  }
}

// Codes are compared without case: `SPRING` and `spring` are the same code.
export class PromotionCodeTakenError extends Error {
  constructor() {
    super('A promotion code with this text already exists');
  }
}

export class DiscountArchivedError extends Error {
  constructor() {
    super('The discount is archived');
  }
}

export class PromotionCodeArchivedError extends Error {
  constructor() {
    super('The promotion code is archived');
  }
}

// Catalog products a discount names that do not exist; `productIds` lists them.
export class DiscountProductNotFoundError extends Error {
  constructor(readonly productIds: string[]) {
    super(`Catalog products not found: ${productIds.join(', ')}`);
  }
}

// A promotion code the checkout refuses (ADR-017 § 1); no checkout is created.
export class PromotionCodeInvalidError extends Error {
  constructor(readonly reason: PromotionCodeRefusal) {
    super(`Promotion code refused: ${reason}`);
  }
}

export class CheckoutLinkNotFoundError extends Error {
  constructor() {
    super('Checkout link not found');
  }
}

export class CheckoutLinkArchivedError extends Error {
  constructor() {
    super('The checkout link is archived');
  }
}

// A link that may not start a checkout now (ADR-017 § 4).
export class CheckoutLinkUnusableError extends Error {
  constructor(readonly reason: CheckoutLinkRefusal) {
    super(`The checkout link may not be used: ${reason}`);
  }
}

// A Sales export would hold more rows than it may (#217): narrow the filters.
export class SalesExportTooLargeError extends Error {
  constructor(readonly max: number) {
    super(`The export holds more than ${max} rows: narrow the dates or the filters`);
    this.name = 'SalesExportTooLargeError';
  }
}
