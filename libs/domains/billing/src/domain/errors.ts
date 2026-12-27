import type {
  AnalyticsRangeRefusal,
  CatalogEntryRefusal,
  CheckoutLinkRefusal,
  PriceDifference,
  PriceNotPublishableReason,
  ProviderPriceTaxBehavior,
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

// The provider accepts the key, but it lacks permissions Pilo uses (a restricted key):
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

// The admin analytics cannot read this range (#543).
export class AnalyticsRangeError extends Error {
  constructor(
    readonly reason: AnalyticsRangeRefusal,
    message: string,
  ) {
    super(message);
    this.name = 'AnalyticsRangeError';
  }
}

// The catalog price cannot be published to the provider as it stands (#437).
export class PriceNotPublishableError extends Error {
  constructor(readonly reason: PriceNotPublishableReason) {
    super(`This price cannot be published to the payment provider: ${reason}`);
    this.name = 'PriceNotPublishableError';
  }
}

// The provider has no price that says what the catalog price says (a billing interval or an
// amount beyond its limits, a currency it does not take); `field` names what it refuses.
export class PriceNotRepresentableError extends Error {
  constructor(readonly field: string) {
    super(`The payment provider cannot represent this price: ${field}`);
    this.name = 'PriceNotRepresentableError';
  }
}

// The provider already holds an object under the id Pilo derives for this one, and it is not
// Pilo's: it is never used nor changed.
export class ProviderObjectConflictError extends Error {
  constructor(readonly object: 'product' | 'price') {
    super(`The payment provider holds another ${object} under the id Pilo would use`);
    this.name = 'ProviderObjectConflictError';
  }
}

// The provider's price says something else about tax than the configuration's tax handling
// requires: the buyer would be charged another amount than the setting says.
export class PriceTaxBehaviorMismatchError extends Error {
  constructor(
    readonly expected: ProviderPriceTaxBehavior,
    readonly actual: ProviderPriceTaxBehavior | null,
  ) {
    super(`The provider's price tax behaviour is ${actual ?? 'unknown'}, not ${expected}`);
    this.name = 'PriceTaxBehaviorMismatchError';
  }
}

// The provider says tax is not set up on the account: accepting the setting would only fail
// later, at the buyer's checkout. `missing` names what the account lacks, in its terms.
export class TaxNotConfiguredAtProviderError extends Error {
  constructor(readonly missing: string[]) {
    super('Tax is not set up on the payment provider account');
    this.name = 'TaxNotConfiguredAtProviderError';
  }
}

// Prices mapped in the configuration say something else about tax than the new setting: the
// change is refused until the admin asks for them to be published again (`republish`).
export class TaxBehaviorConflictError extends Error {
  constructor(readonly catalogPriceIds: string[]) {
    super(
      `${catalogPriceIds.length} mapped price(s) carry another tax behaviour: publish them again with the new setting (republish)`,
    );
    this.name = 'TaxBehaviorConflictError';
  }
}

// The provider does not know this product tax code.
export class ProductTaxCodeInvalidError extends Error {
  constructor(readonly taxCode: string) {
    super(`The payment provider does not know the product tax code "${taxCode}"`);
    this.name = 'ProductTaxCodeInvalidError';
  }
}

// With the provider as merchant of record, a product is published only with a tax code the
// provider accepts for it; `taxCode` is null when the product has none at all.
export class ProductTaxCodeRequiredError extends Error {
  constructor(
    readonly catalogProductId: string,
    readonly taxCode: string | null,
  ) {
    super(
      taxCode === null
        ? 'A product tax code is required to sell with the provider as merchant of record'
        : `The product tax code "${taxCode}" is not eligible with the provider as merchant of record`,
    );
    this.name = 'ProductTaxCodeRequiredError';
  }
}

export class CatalogProductNotFoundError extends Error {
  constructor() {
    super('Catalog product not found');
    this.name = 'CatalogProductNotFoundError';
  }
}

// The catalog refused the product or the price an import proposed; `reason` says what.
export class CatalogEntryRefusedError extends Error {
  constructor(readonly reason: CatalogEntryRefusal) {
    super(`The catalog refused this entry: ${reason}`);
    this.name = 'CatalogEntryRefusedError';
  }
}

export class WebhookEventNotFoundError extends Error {
  constructor() {
    super('Webhook event not found');
  }
}

// Only a failed event is processed again: a processed or ignored one has nothing left to do,
// and a received one is already queued.
export class WebhookEventNotFailedError extends Error {
  constructor() {
    super('Only a failed webhook event can be retried');
  }
}
