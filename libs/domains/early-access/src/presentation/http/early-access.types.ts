import type { z } from 'zod';
import type {
  createEarlyAccessProfileSchema,
  createEarlyAccessRequestSchema,
  describeEarlyAccessProjectSchema,
  earlyAccessProfileListResponseSchema,
  earlyAccessProfileResponseSchema,
  earlyAccessRequestResponseSchema,
  earlyAccessSettingsResponseSchema,
  updateEarlyAccessSettingsSchema,
} from './early-access.schemas.js';

export type CreateEarlyAccessRequestBody = z.output<typeof createEarlyAccessRequestSchema>;
export type DescribeEarlyAccessProjectBody = z.output<typeof describeEarlyAccessProjectSchema>;
export type EarlyAccessRequestResponse = z.infer<typeof earlyAccessRequestResponseSchema>;
export type CreateEarlyAccessProfileBody = z.output<typeof createEarlyAccessProfileSchema>;
export type EarlyAccessProfileResponse = z.infer<typeof earlyAccessProfileResponseSchema>;
export type EarlyAccessProfileListResponse = z.infer<typeof earlyAccessProfileListResponseSchema>;
export type UpdateEarlyAccessSettingsBody = z.output<typeof updateEarlyAccessSettingsSchema>;
export type EarlyAccessSettingsResponse = z.infer<typeof earlyAccessSettingsResponseSchema>;
