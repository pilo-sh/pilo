import { z } from 'zod';
import {
  dateQueryParam,
  isOrderedRange,
  pageInfoSchema,
  pageQueryShape,
  toOpenApiSchema,
} from '@pilo/http';
import {
  AUDIT_LOG_ACTION_PATTERN,
  AUDIT_LOG_ACTOR_PATTERN,
  AUDIT_LOG_EVENT_PATTERN,
  AUDIT_LOG_EXAMPLE_ACTOR,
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

// The application's security audit log (ADR-024 § 8): its events, newest first, page by page.
export const auditLogQuerySchema = z
  .strictObject({
    ...pageQueryShape,
    actor: z.string().regex(AUDIT_LOG_ACTOR_PATTERN).optional().meta({
      description:
        "An admin's id (what they did, and what the admin keys they created did) or an admin key's id (what that key did).",
      example: AUDIT_LOG_EXAMPLE_ACTOR,
    }),
    event: z
      .string()
      .regex(AUDIT_LOG_EVENT_PATTERN)
      .optional()
      .meta({ description: 'One event, exactly.', example: 'admin_key.created' }),
    action: z.string().regex(AUDIT_LOG_ACTION_PATTERN).optional().meta({
      description: 'One route, exactly: its method and its path as declared.',
      example: 'POST /v1/admin/catalog/products',
    }),
    from: dateQueryParam('Recorded at or after this date or instant.').optional(),
    to: dateQueryParam('Recorded before this date or instant.').optional(),
  })
  .refine(isOrderedRange, { message: 'from must be before to', path: ['to'] });

const auditActorSchema = z
  .object({
    credential: z.string().meta({
      description:
        '`admin_session` (an admin in the console), `admin_key` (an admin API key), `admin_token`, `admin_secret`, `api_key`, `operator`.',
      example: 'admin_key',
    }),
    subject: z.string().optional().meta({
      description: 'The admin: who signed in, or who created the admin key.',
      example: 'adm_01jabcdefghjkmnpqrstvwxyz0',
    }),
    actor: z.string().optional().meta({
      description: 'For an admin key, its visible prefix; for an admin token, the acting service.',
      example: 'pak_k3m9x2pq',
    }),
    tokenId: z.string().optional().meta({
      description: "The console session's id, the admin key's id or the admin token's `jti`.",
      example: 'adk_01jbz3k6w0q8m2v4t6y8a0c2e4',
    }),
    issuer: z.string().optional(),
    clientId: z.string().optional(),
    audience: z.string().optional(),
  })
  .meta({ description: 'Who acted, as their credential says. Never a secret.' });

export const auditEventResponseSchema = z.object({
  id: z.string().meta({ example: 'aud_01jbz3k6w0q8m2v4t6y8a0c2e4' }),
  occurredAt: z.iso.datetime(),
  event: z.string().meta({ example: 'admin.operation' }),
  action: z.string().meta({ example: 'POST /v1/admin/catalog/products' }),
  resource: z.string().nullable().meta({ example: '/v1/admin/catalog/products' }),
  result: z.enum(['success', 'failure']),
  status: z.number().int().meta({ example: 201 }),
  requestId: z.string().nullable(),
  actor: auditActorSchema.nullable(),
  requiredScope: z
    .string()
    .nullable()
    .meta({ description: 'The scope that authorized it, or the one that lacked when refused.' }),
  details: z.record(z.string(), z.unknown()).meta({
    description:
      'What the event records beside, chosen by the route: ids, scopes, counts. Never a secret.',
  }),
});

export const auditLogResponseSchema = z.object({
  items: z.array(auditEventResponseSchema),
  pageInfo: pageInfoSchema,
});

export const AUDIT_LOG_RESPONSE_OPENAPI = toOpenApiSchema(auditLogResponseSchema);
