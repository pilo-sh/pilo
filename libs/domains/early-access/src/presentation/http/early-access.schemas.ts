import { toOpenApiSchema } from '@pilo-platform/http';
import { z } from 'zod';
import {
  EMAIL_MAX_LENGTH,
  LOCALE_PATTERN,
  PROFILES,
  PROJECT_DESCRIPTION_MAX_LENGTH,
  REFERRAL_CODE_PATTERN,
} from '../../domain/early-access.constants.js';
import {
  EARLY_ACCESS_REQUEST_ID_EXAMPLE,
  REFERRAL_CODE_EXAMPLE,
} from './early-access.constants.js';

// HTTP boundary schemas: they validate inputs and document the contract in OpenAPI.

export const createEarlyAccessRequestSchema = z.strictObject({
  email: z.email().max(EMAIL_MAX_LENGTH).meta({ example: 'ada@example.com' }),
  profile: z.enum(PROFILES).optional(),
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

export const earlyAccessRequestResponseSchema = z.object({
  id: z.string().meta({ example: EARLY_ACCESS_REQUEST_ID_EXAMPLE }),
  email: z.string(),
  profile: z.enum(PROFILES).nullable(),
  locale: z.string(),
  referralCode: z.string().meta({
    description: 'Personal referral code (link `acme.example/r/{code}`).',
    example: REFERRAL_CODE_EXAMPLE,
  }),
  referredByCode: z.string().nullable(),
  idea: z.string().nullable(),
  blocker: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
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
