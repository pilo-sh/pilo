import type { z } from 'zod';
import type {
  adminSessionResponseSchema,
  completeSetupSchema,
  setupStatusResponseSchema,
  signInSchema,
} from './admins.schemas.js';

export type SignInBody = z.output<typeof signInSchema>;
export type CompleteSetupBody = z.output<typeof completeSetupSchema>;
export type SetupStatusResponse = z.infer<typeof setupStatusResponseSchema>;
export type AdminSessionResponse = z.infer<typeof adminSessionResponseSchema>;
