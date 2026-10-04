import { z } from 'zod';
import {
  type EarlyAccessRequest,
  LOCALE_PATTERN,
  PROFILES,
  PROJECT_DESCRIPTION_MAX_LENGTH,
  REFERRAL_CODE_PATTERN,
} from '../../domain/early-access-request.js';

export const createEarlyAccessRequestSchema = z.strictObject({
  email: z.email().max(254).meta({ example: 'ada@example.com' }),
  profile: z.enum(PROFILES).optional(),
  locale: z
    .string()
    .regex(LOCALE_PATTERN)
    .meta({ description: 'Language of the landing page.', example: 'fr' }),
  referredByCode: z
    .string()
    .toLowerCase()
    .regex(REFERRAL_CODE_PATTERN)
    .optional()
    .meta({ description: 'Referral code of the link the visitor came from.', example: 'k3m9x2pq' }),
});

const description = z.string().trim().min(1).max(PROJECT_DESCRIPTION_MAX_LENGTH);

export const describeEarlyAccessProjectSchema = z
  .strictObject({
    idea: description.optional().meta({ description: 'The idea told in the landing chat.' }),
    blocker: description.optional().meta({ description: 'What blocks the person.' }),
  })
  .refine((body) => body.idea !== undefined || body.blocker !== undefined, {
    message: 'idea or blocker is required',
  });

export const earlyAccessRequestResponseSchema = z.object({
  id: z.string().meta({ example: 'ear_01jbz3k6w0q8m2v4t6y8a0c2e4' }),
  email: z.string(),
  profile: z.enum(PROFILES).nullable(),
  locale: z.string(),
  referralCode: z.string().meta({
    description: 'Personal referral code (link `acme.example/r/{code}`).',
    example: 'k3m9x2pq',
  }),
  referredByCode: z.string().nullable(),
  idea: z.string().nullable(),
  blocker: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type EarlyAccessRequestResponse = z.infer<typeof earlyAccessRequestResponseSchema>;

export function toResponse(request: EarlyAccessRequest): EarlyAccessRequestResponse {
  const state = request.toState();
  return {
    ...state,
    createdAt: state.createdAt.toISOString(),
    updatedAt: state.updatedAt.toISOString(),
  };
}
