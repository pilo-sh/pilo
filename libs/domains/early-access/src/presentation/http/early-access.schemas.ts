import { toOpenApiSchema } from '@pilo/http';
import { z } from 'zod';
import {
  EARLY_ACCESS_REQUEST_STATUSES,
  EMAIL_MAX_LENGTH,
  LOCALE_PATTERN,
  PROFILE_CODE_PATTERN,
  PROJECT_DESCRIPTION_MAX_LENGTH,
  REFERRAL_CODE_PATTERN,
  REFERRAL_URL_TEMPLATE_MAX_LENGTH,
  SIGN_UP_URL_MAX_LENGTH,
} from '../../domain/early-access.constants.js';
import {
  EARLY_ACCESS_REQUEST_ID_EXAMPLE,
  PROFILE_EXAMPLE,
  REFERRAL_CODE_EXAMPLE,
  REFERRAL_URL_EXAMPLE,
  REFERRAL_URL_TEMPLATE_EXAMPLE,
  SIGN_UP_URL_EXAMPLE,
} from './early-access.constants.js';
import { EARLY_ACCESS_REQUEST_LIST_LIMITS } from '../../application/early-access.constants.js';
import { isEarlyAccessRequestId } from './early-access.mapper.js';

// HTTP boundary schemas: they validate inputs and document the contract in OpenAPI.

const profileCodeSchema = z
  .string()
  .regex(PROFILE_CODE_PATTERN)
  .meta({ description: "Code of the instance's profile whitelist.", example: PROFILE_EXAMPLE });

export const createEarlyAccessRequestSchema = z.strictObject({
  email: z.email().max(EMAIL_MAX_LENGTH).meta({ example: 'ada@example.com' }),
  profile: profileCodeSchema.optional(),
  locale: z
    .string()
    .regex(LOCALE_PATTERN)
    .meta({ description: 'Language of the landing page.', example: 'fr' }),
  referredByCode: z.string().toLowerCase().regex(REFERRAL_CODE_PATTERN).optional().meta({
    description: 'Referral code of the link the visitor came from.',
    example: REFERRAL_CODE_EXAMPLE,
  }),
});

const projectDescriptionSchema = z.string().trim().min(1).max(PROJECT_DESCRIPTION_MAX_LENGTH);

export const describeEarlyAccessProjectSchema = z
  .strictObject({
    idea: projectDescriptionSchema
      .optional()
      .meta({ description: 'The idea told in the landing chat.' }),
    blocker: projectDescriptionSchema.optional().meta({ description: 'What blocks the person.' }),
  })
  .refine((body) => body.idea !== undefined || body.blocker !== undefined, {
    message: 'idea or blocker is required',
  });

export const earlyAccessRequestResponseSchema = z
  .object({
    id: z.string().meta({ example: EARLY_ACCESS_REQUEST_ID_EXAMPLE }),
    email: z.string(),
    profile: z.string().nullable(),
    locale: z.string(),
    referralCode: z
      .string()
      .meta({ description: 'Personal referral code.', example: REFERRAL_CODE_EXAMPLE }),
    referralUrl: z.string().nullable().meta({
      description:
        "Personal referral link built from the instance's template; null until configured.",
      example: REFERRAL_URL_EXAMPLE,
    }),
    referredByCode: z.string().nullable(),
    idea: z.string().nullable(),
    blocker: z.string().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'EarlyAccessRequest' });

// Admin API.

export const createEarlyAccessProfileSchema = z.strictObject({ code: profileCodeSchema });

export const earlyAccessProfileResponseSchema = z.object({
  code: z.string().meta({ example: PROFILE_EXAMPLE }),
  createdAt: z.iso.datetime(),
});

export const earlyAccessProfileListResponseSchema = z.object({
  items: z.array(earlyAccessProfileResponseSchema),
});

export const updateEarlyAccessSettingsSchema = z.strictObject({
  referralUrlTemplate: z.string().max(REFERRAL_URL_TEMPLATE_MAX_LENGTH).nullable().meta({
    description: 'Absolute http(s) URL containing `{code}` once; null removes the referral link.',
    example: REFERRAL_URL_TEMPLATE_EXAMPLE,
  }),
  signUpUrl: z.string().max(SIGN_UP_URL_MAX_LENGTH).nullable().optional().meta({
    description:
      'Absolute http(s) URL where an invited address creates its account, linked from the invitation email. Inviting needs it. Left out, the current one is kept.',
    example: SIGN_UP_URL_EXAMPLE,
  }),
});

export const earlyAccessSettingsResponseSchema = z.object({
  referralUrlTemplate: z.string().nullable().meta({ example: REFERRAL_URL_TEMPLATE_EXAMPLE }),
  signUpUrl: z.string().nullable().meta({ example: SIGN_UP_URL_EXAMPLE }),
  updatedAt: z.iso.datetime().nullable(),
});

export const CREATE_EARLY_ACCESS_REQUEST_OPENAPI = toOpenApiSchema(
  createEarlyAccessRequestSchema,
  'input',
);
export const DESCRIBE_EARLY_ACCESS_PROJECT_OPENAPI = toOpenApiSchema(
  describeEarlyAccessProjectSchema,
  'input',
);
export const EARLY_ACCESS_REQUEST_RESPONSE_OPENAPI = toOpenApiSchema(
  earlyAccessRequestResponseSchema,
);
export const CREATE_EARLY_ACCESS_PROFILE_OPENAPI = toOpenApiSchema(
  createEarlyAccessProfileSchema,
  'input',
);
export const EARLY_ACCESS_PROFILE_RESPONSE_OPENAPI = toOpenApiSchema(
  earlyAccessProfileResponseSchema,
);
export const EARLY_ACCESS_PROFILE_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  earlyAccessProfileListResponseSchema,
);
export const UPDATE_EARLY_ACCESS_SETTINGS_OPENAPI = toOpenApiSchema(
  updateEarlyAccessSettingsSchema,
  'input',
);
export const EARLY_ACCESS_SETTINGS_RESPONSE_OPENAPI = toOpenApiSchema(
  earlyAccessSettingsResponseSchema,
);

export const adminEarlyAccessRequestQuerySchema = z.strictObject({
  status: z.enum(EARLY_ACCESS_REQUEST_STATUSES).optional(),
  profile: profileCodeSchema.optional(),
  cursor: z
    .string()
    .refine(isEarlyAccessRequestId, 'Expected an early access request id.')
    .optional()
    .meta({ description: '`pageInfo.nextCursor` of the previous page.' }),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(EARLY_ACCESS_REQUEST_LIST_LIMITS.max)
    .optional()
    .meta({ description: `Default ${EARLY_ACCESS_REQUEST_LIST_LIMITS.default}.` }),
});

export const adminEarlyAccessRequestSchema = z.object({
  id: z.string().meta({ example: EARLY_ACCESS_REQUEST_ID_EXAMPLE }),
  email: z.string().meta({ example: 'ada@example.com' }),
  status: z.enum(EARLY_ACCESS_REQUEST_STATUSES).meta({
    description:
      '`pending` until an admin invites the address (`invited`) or turns it down (`declined`, which may still be invited later).',
  }),
  profile: z.string().nullable().meta({ example: PROFILE_EXAMPLE }),
  locale: z.string().meta({ example: 'fr' }),
  referralCode: z.string().meta({ example: REFERRAL_CODE_EXAMPLE }),
  referredByCode: z.string().nullable(),
  referrals: z.number().int().meta({ description: 'Requests made with this referral code.' }),
  idea: z.string().nullable(),
  blocker: z.string().nullable(),
  invitedAt: z.iso.datetime().nullable(),
  declinedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const adminEarlyAccessRequestListResponseSchema = z.object({
  items: z.array(adminEarlyAccessRequestSchema),
  pageInfo: z.object({
    nextCursor: z
      .string()
      .nullable()
      .meta({ description: 'Pass as `cursor` for the next page; null on the last page.' }),
  }),
});

export const ADMIN_EARLY_ACCESS_REQUEST_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  adminEarlyAccessRequestListResponseSchema,
);
