import type { ProtocolErrorCode } from '@pilo-platform/billing-provider-protocol';

export const DEFAULT_PORT = 8080;
// Webhook bodies and operation requests stay small; anything larger is refused.
export const MAX_REQUEST_BYTES = 1024 * 1024;
export const ADAPTER_SECRET_MIN_LENGTH = 32;
export const SHUTDOWN_TIMEOUT_MS = 10_000;

export const ERROR_STATUSES: Record<ProtocolErrorCode, number> = {
  UNAUTHORIZED: 401,
  UNSUPPORTED_PROTOCOL: 400,
  UNKNOWN_OPERATION: 404,
  INVALID_REQUEST: 400,
  CREDENTIALS_REJECTED: 422,
  WEBHOOK_SIGNATURE_INVALID: 422,
  PROVIDER_UNAVAILABLE: 502,
};

export const ADAPTER_SERVICE_NAME = 'billing-stripe';
