export const NODE_ENVS = ['development', 'test', 'production'] as const;
export const INSTANCE_MODES = ['self-hosted', 'operated'] as const;
export const LOG_LEVELS = ['fatal', 'error', 'warn', 'log', 'debug', 'verbose'] as const;

export const DEFAULT_PORT = 3000;
export const DEFAULT_DATABASE_POOL_MAX = 10;
export const MAX_DATABASE_POOL_SIZE = 100;
export const ADMIN_SECRET_MIN_LENGTH = 32;
// The operator API's key is a secret of its own (ADR-022 § 5).
export const OPERATOR_API_KEY_MIN_LENGTH = 32;
export const AUTH_SECRET_MIN_LENGTH = 32;
// A configured setup token is a secret: long enough not to be guessed (#318).
export const SETUP_TOKEN_MIN_LENGTH = 32;
export const SETUP_TOKEN_MAX_LENGTH = 256;
export const ENCRYPTION_KEY_LENGTH = 32;
export const DEFAULT_JOBS_POOL_MAX = 2;

// The instance's identifier, chosen by the operator: the audience of its admin tokens
// (`urn:pilo:platform:instance:<id>`, ADR-013), so restricted to URN-safe characters.
export const INSTANCE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

// A host name alone (RFC 1123 labels): no scheme, port, path or trailing dot.
export const HOST_NAME_PATTERN =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;
