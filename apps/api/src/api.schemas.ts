import { z } from 'zod';
import { toOpenApiSchema } from '@pilo/http';
import {
  ADMIN_PRINCIPAL_SHAPES,
  ADMIN_TOKEN_ALGORITHMS,
  ADMIN_TOKEN_MAX_CLAIM_LENGTH,
  ADMIN_TOKEN_MAX_SCOPE_LENGTH,
} from './api.constants.js';

// What the console needs to know before anyone signs in (#379): its mode. The platform's address
// is set on an operated instance and only there (ADR-022 § 8).
export const consoleSettingsResponseSchema = z.strictObject({
  platformUrl: z.url().nullable().meta({
    description:
      'The platform API the console calls in cloud mode for sign-up, sign-in and the applications of a developer (docs/CONSOLE_PLATFORM.md): set on an instance run by an operator, where the console shows nothing instance-level. Null on a self-hosted instance: the console signs its admins in itself.',
    example: null,
  }),
});

export const CONSOLE_SETTINGS_RESPONSE_OPENAPI = toOpenApiSchema(consoleSettingsResponseSchema);

// The release's admin trust policy (ADR-013 § 3, apps/api/admin-trust-policy.json).
export const adminTrustPolicySchema = z.strictObject({
  issuer: z.url({ protocol: /^https$/ }),
  jwksUri: z.url({ protocol: /^https$/ }),
  algorithms: z.array(z.enum(ADMIN_TOKEN_ALGORITHMS)).min(1),
  // The instance's audience is this prefix followed by its INSTANCE_ID.
  audiencePrefix: z.string().min(1),
  principalShapes: z.array(z.enum(ADMIN_PRINCIPAL_SHAPES)).min(1),
});

const claim = z.string().min(1).max(ADMIN_TOKEN_MAX_CLAIM_LENGTH);

// Claims Pilo reads once the token's signature, issuer, audience, type and dates are
// verified (RFC 9068, RFC 8693 `act`).
export const adminTokenClaimsSchema = z.object({
  iss: z.string(),
  // One token, one instance: a single audience, never a list (ADR-013 § 5).
  aud: z.string(),
  sub: claim,
  client_id: claim,
  jti: claim,
  iat: z.number().int(),
  exp: z.number().int(),
  scope: z.string().min(1).max(ADMIN_TOKEN_MAX_SCOPE_LENGTH),
  // Version 1 profile: one acting service, no nested actor chain.
  act: z.strictObject({ sub: claim }).optional(),
});

// A JSON Web Key Set as published by the issuer; jose validates each key when it is used.
export const jwksSchema = z.object({
  keys: z.array(z.looseObject({ kty: z.string() })),
});
