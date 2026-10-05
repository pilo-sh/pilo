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
  constructor(readonly fields: string[]) {
    super(`The provider's price differs from the catalog price on: ${fields.join(', ')}`);
  }
}

export class PriceMappingNotFoundError extends Error {
  constructor() {
    super('Price mapping not found');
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
