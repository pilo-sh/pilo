import { RUNTIME_AREAS, type RuntimeScopeName } from '@pilo-platform/http';
export const API_KEY_ERROR_CODES = {
  notFound: 'API_KEY_NOT_FOUND',
  invalidRequest: 'INVALID_REQUEST',
} as const;

export const API_KEY_ID_EXAMPLE = 'key_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const API_KEY_PREFIX_EXAMPLE = 'sk_k3m9x2pq';

// Every runtime scope a key may hold (ADR-013 § 8).
export const RUNTIME_SCOPES = [
  ...new Set(Object.values(RUNTIME_AREAS).flatMap((area) => [area.read, area.write])),
] as [RuntimeScopeName, ...RuntimeScopeName[]];
