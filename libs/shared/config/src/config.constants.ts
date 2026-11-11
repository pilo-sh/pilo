export const NODE_ENVS = ['development', 'test', 'production'] as const;
export const LOG_LEVELS = ['fatal', 'error', 'warn', 'log', 'debug', 'verbose'] as const;

export const DEFAULT_PORT = 3000;
export const DEFAULT_DATABASE_POOL_MAX = 10;
export const MAX_DATABASE_POOL_SIZE = 100;
export const ADMIN_SECRET_MIN_LENGTH = 32;
export const AUTH_SECRET_MIN_LENGTH = 32;
export const ENCRYPTION_KEY_LENGTH = 32;
export const DEFAULT_JOBS_POOL_MAX = 2;

// The instance's identifier, chosen by Control: the audience of its admin tokens
// (`urn:pilo:platform:instance:<id>`, ADR-013), so restricted to URN-safe characters.
export const INSTANCE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

// A host name alone (RFC 1123 labels): no scheme, port, path or trailing dot.
export const HOST_NAME_PATTERN =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

// Billing provider adapters (ADR-010): one endpoint and its own secret per provider, injected by
// Pilo. A provider without an endpoint simply has no adapter on this instance.
export const BILLING_ADAPTER_PROVIDERS = ['stripe'] as const;
export const BILLING_ADAPTER_SECRET_MIN_LENGTH = 32;

// How Platform authenticates to an adapter, always chosen explicitly and never inferred (#99):
// `shared-secret` is level 1, for tests and sandboxes only (ADR-011 § 3); `mtls` uses the
// workload's certificate and verifies the adapter's exact identity, with no fallback.
export const ADAPTER_SECURITY_MODES = ['shared-secret', 'mtls'] as const;
export const WORKLOAD_TLS_VARIABLES = [
  'WORKLOAD_TLS_CERT_FILE',
  'WORKLOAD_TLS_KEY_FILE',
  'WORKLOAD_TLS_TRUST_FILE',
] as const;
// Meaningless without BILLING_ADAPTER_STRIPE_URL.
export const STRIPE_ADAPTER_VARIABLES = [
  'BILLING_ADAPTER_STRIPE_SECURITY_MODE',
  'BILLING_ADAPTER_STRIPE_SECRET',
  'BILLING_ADAPTER_STRIPE_PEER_IDENTITY',
] as const;
