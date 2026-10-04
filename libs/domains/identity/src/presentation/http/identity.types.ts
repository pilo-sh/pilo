import type { z } from 'zod';
import type {
  accountListResponseSchema,
  accountResponseSchema,
  accountSearchSchema,
  changeAccessSchema,
  codeSentResponseSchema,
  currentSessionResponseSchema,
  emailCheckResponseSchema,
  emailCheckSchema,
  identitySettingsResponseSchema,
  identitySettingsSchema,
  resendCodeSchema,
  signedInResponseSchema,
  signInSchema,
  signUpSchema,
  updateProfileSchema,
  verifyCodeSchema,
} from './identity.schemas.js';

export type EmailCheckBody = z.output<typeof emailCheckSchema>;
export type SignUpBody = z.output<typeof signUpSchema>;
export type ResendCodeBody = z.output<typeof resendCodeSchema>;
export type VerifyCodeBody = z.output<typeof verifyCodeSchema>;
export type SignInBody = z.output<typeof signInSchema>;
export type UpdateProfileBody = z.output<typeof updateProfileSchema>;
export type AccountResponse = z.infer<typeof accountResponseSchema>;
export type SignedInResponse = z.infer<typeof signedInResponseSchema>;
export type CurrentSessionResponse = z.infer<typeof currentSessionResponseSchema>;
export type EmailCheckResponse = z.infer<typeof emailCheckResponseSchema>;
export type CodeSentResponse = z.infer<typeof codeSentResponseSchema>;
export type IdentitySettingsBody = z.output<typeof identitySettingsSchema>;
export type IdentitySettingsResponse = z.infer<typeof identitySettingsResponseSchema>;
export type AccountSearchQuery = z.output<typeof accountSearchSchema>;
export type AccountListResponse = z.infer<typeof accountListResponseSchema>;
export type ChangeAccessBody = z.output<typeof changeAccessSchema>;
