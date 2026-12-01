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
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

// A query string's values: absent ones are left out.
export type QueryParams = Readonly<Record<string, string | number | boolean | undefined | null>>;
