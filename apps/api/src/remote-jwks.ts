import { createLocalJWKSet, type JWTVerifyGetKey } from 'jose';
import {
  JWKS_FETCH_TIMEOUT_MS,
  JWKS_MAX_AGE_MS,
  JWKS_MAX_BYTES,
  JWKS_MAX_STALE_MS,
  JWKS_REFETCH_COOLDOWN_MS,
} from './api.constants.js';
import { jwksSchema } from './api.schemas.js';
import type { Fetch, IssuerKeys } from './api.types.js';

// The trust policy issuer's public keys (ADR-013 § 3). The URL is the policy's only: a token's
// jku, x5u or x5c is never followed. Keys are refreshed when stale or on an unknown kid, at most
// once per cooldown; when the issuer is unreachable, the last keys obtained stay in use up to a
// maximum stale age, after which, as without any key, every admin token is refused (fail closed).
export class RemoteJwks {
  private current: (IssuerKeys & { keySet: JWTVerifyGetKey }) | undefined;
  private lastAttemptAt = Number.NEGATIVE_INFINITY;
  private pending: Promise<void> | undefined;

  constructor(
    private readonly uri: string,
    private readonly fetchImpl: Fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  // The key set to verify a token signed with `kid`, or undefined when no key is known.
  async keySet(kid: string): Promise<JWTVerifyGetKey | undefined> {
    const stale = !this.current || this.now() - this.current.fetchedAt >= JWKS_MAX_AGE_MS;
    const unknownKid = !this.current?.keys.keys.some((key) => key.kid === kid);
    if ((stale || unknownKid) && this.now() - this.lastAttemptAt >= JWKS_REFETCH_COOLDOWN_MS) {
      this.pending ??= this.refresh().finally(() => {
        this.pending = undefined;
      });
      await this.pending;
    }
    const current = this.current;
    return current && this.now() - current.fetchedAt < JWKS_MAX_STALE_MS
      ? current.keySet
      : undefined;
  }

  private async refresh(): Promise<void> {
    this.lastAttemptAt = this.now();
    try {
      const response = await this.fetchImpl(this.uri, {
        redirect: 'error',
        signal: AbortSignal.timeout(JWKS_FETCH_TIMEOUT_MS),
        headers: { accept: 'application/json' },
      });
      const body = response.ok ? await response.text() : '';
      if (!response.ok || body.length > JWKS_MAX_BYTES) {
        return;
      }
      const keys = jwksSchema.parse(JSON.parse(body));
      this.current = { keys, fetchedAt: this.now(), keySet: createLocalJWKSet(keys) };
    } catch {
      // Unreachable or malformed: keep the last keys obtained.
    }
  }
}
