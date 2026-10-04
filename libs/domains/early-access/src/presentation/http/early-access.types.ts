import type { z } from 'zod';
import type {
  createEarlyAccessRequestSchema,
  describeEarlyAccessProjectSchema,
  earlyAccessRequestResponseSchema,
} from './early-access.schemas.js';

export type CreateEarlyAccessRequestBody = z.output<typeof createEarlyAccessRequestSchema>;
export type DescribeEarlyAccessProjectBody = z.output<typeof describeEarlyAccessProjectSchema>;
export type EarlyAccessRequestResponse = z.infer<typeof earlyAccessRequestResponseSchema>;
