// A failed call to the admin API, as the console reads it: the HTTP status, the API's error code
// and what its details name.
export interface ApiFailure {
  status: number;
  code: string | undefined;
  // The fields a validation error refused (`{ path }`) or PRICE_MISMATCH named.
  fields: string[];
  // The SMTP error code of a failed email (EMAIL_DELIVERY_FAILED).
  reason?: string;
  // What a restricted provider key lacks (PROVIDER_CREDENTIALS_INSUFFICIENT).
  permissions?: string[];
  // Seconds to wait before trying again (RATE_LIMITED).
  retryAfter?: number;
  // What differs between the catalog and the provider, in the catalog's form (PRICE_MISMATCH).
  differences?: ValueDifference[];
  // What the provider account lacks to compute tax (TAX_NOT_CONFIGURED_AT_PROVIDER).
  missing?: string[];
  // The catalog prices whose provider price says something else about tax (TAX_BEHAVIOR_CONFLICT).
  catalogPriceIds?: string[];
  // The organizations that block deleting an account (ACCOUNT_OWNS_ORGANIZATIONS, …).
  organizations?: BlockingOrganization[];
  // The catalog product without an eligible tax code (PRODUCT_TAX_CODE_REQUIRED).
  productId?: string;
}
export interface ValueDifference {
  field: string;
  catalog: string | number | boolean | null;
  provider: string | number | boolean | null;
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

// A query string's values: absent ones are left out.
export type QueryParams = Readonly<Record<string, string | number | boolean | undefined | null>>;

// An organization a refusal names: a PERSONAL one has no name.
export interface BlockingOrganization {
  id: string;
  kind: 'PERSONAL' | 'TEAM';
  name: string | null;
}
