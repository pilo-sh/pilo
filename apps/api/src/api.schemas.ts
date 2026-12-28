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
      description: 'For an admin key, its visible prefix.',
      example: 'pak_k3m9x2pq',
    }),
    tokenId: z.string().optional().meta({
      description: "The console session's id or the admin key's id.",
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
