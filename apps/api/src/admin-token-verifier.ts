import { decodeProtectedHeader, jwtVerify } from 'jose';
import {
  ADMIN_TOKEN_CLOCK_SKEW_SECONDS,
  ADMIN_TOKEN_MAX_LIFETIME_SECONDS,
  ADMIN_TOKEN_REQUIRED_CLAIMS,
  ADMIN_TOKEN_TYPE,
} from './api.constants.js';
import { adminTokenClaimsSchema } from './api.schemas.js';
import type {
  AdminPrincipal,
  AdminTokenClaims,
  AdminPrincipalShape,
  AdminTrustPolicy,
  Fetch,
} from './api.types.js';
import { RemoteJwks } from './remote-jwks.js';

// delegated: a person (sub) for whom the service that obtained the token acts (act.sub =
// client_id) · machine: a service acting for no one (sub = client_id). Anything else is no
// accepted principal: attribution stays unambiguous and no actor is ever made up.
function principalShape(claims: AdminTokenClaims): AdminPrincipalShape | undefined {
  if (claims.act !== undefined) {
    return claims.act.sub === claims.client_id && claims.sub !== claims.client_id
      ? 'delegated'
      : undefined;
  }
  return claims.sub === claims.client_id ? 'machine' : undefined;
}

// Verifies admin access tokens locally against the release's trust policy (ADR-013 § 5):
// RFC 9068 JWT, closed asymmetric algorithm list, exact issuer, this instance as the single audience, bounded
// lifetime, accepted principal shape. Returns undefined for any token it does not accept, without
// saying which check failed.
export class AdminTokenVerifier {
  private readonly jwks: RemoteJwks;
  private readonly audience: string | undefined;

  constructor(
    private readonly policy: AdminTrustPolicy,
    instanceId: string | undefined,
    fetchImpl?: Fetch,
    now?: () => number,
  ) {
    this.jwks = new RemoteJwks(policy.jwksUri, fetchImpl, now);
    // Without an identity, the instance has no audience and accepts no admin token.
    this.audience = instanceId === undefined ? undefined : `${policy.audiencePrefix}${instanceId}`;
  }

  async verify(token: string): Promise<AdminPrincipal | undefined> {
    if (this.audience === undefined) {
      return undefined;
    }
    try {
      // Only the kid is read before verification: it selects a key of the policy's issuer.
      const { kid } = decodeProtectedHeader(token);
      const keySet = typeof kid === 'string' ? await this.jwks.keySet(kid) : undefined;
      if (keySet === undefined) {
        return undefined;
      }
      const { payload } = await jwtVerify(token, keySet, {
        algorithms: this.policy.algorithms,
        issuer: this.policy.issuer,
        audience: this.audience,
        typ: ADMIN_TOKEN_TYPE,
        requiredClaims: ADMIN_TOKEN_REQUIRED_CLAIMS,
        maxTokenAge: ADMIN_TOKEN_MAX_LIFETIME_SECONDS,
        clockTolerance: ADMIN_TOKEN_CLOCK_SKEW_SECONDS,
      });
      const claims = adminTokenClaimsSchema.parse(payload);
      const shape = principalShape(claims);
      if (
        claims.aud !== this.audience ||
        claims.exp - claims.iat > ADMIN_TOKEN_MAX_LIFETIME_SECONDS ||
        shape === undefined ||
        !this.policy.principalShapes.includes(shape)
      ) {
        return undefined;
      }
      return {
        shape,
        issuer: claims.iss,
        subject: claims.sub,
        clientId: claims.client_id,
        ...(claims.act ? { actor: claims.act.sub } : {}),
        audience: claims.aud,
        tokenId: claims.jti,
        scopes: claims.scope.split(' ').filter((scope) => scope !== ''),
      };
    } catch {
      return undefined;
    }
  }
}
