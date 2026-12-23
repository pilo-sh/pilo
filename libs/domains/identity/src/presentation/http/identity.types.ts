import type { z } from 'zod';
import type {
  accountListResponseSchema,
  accountResponseSchema,
  accountListQuerySchema,
  adminAccountResponseSchema,
  changeAccessSchema,
  changePasswordSchema,
  codeSentResponseSchema,
  completeOAuthSchema,
  configureOAuthProviderSchema,
  completePasswordResetSchema,
  completeTwoFactorSchema,
  currentSessionResponseSchema,
  deleteMyAccountSchema,
  disableTwoFactorSchema,
  emailCheckResponseSchema,
  emailCheckSchema,
  enableTwoFactorSchema,
  identitySettingsResponseSchema,
  identitySettingsSchema,
  inspectPasswordResetSchema,
  oauthProviderListResponseSchema,
  oauthProviderParamSchema,
  oauthProviderResponseSchema,
  oauthStartResponseSchema,
  passwordResetInspectionResponseSchema,
  recoveryCodesResponseSchema,
  regenerateRecoveryCodesSchema,
  requestPasswordResetSchema,
  resendCodeSchema,
  secondStepSignedInResponseSchema,
  signedInResponseSchema,
  signInMethodsResponseSchema,
  mySessionsResponseSchema,
  signInSchema,
  signInProviderListResponseSchema,
  signUpSchema,
  startEmailChangeSchema,
  startOAuthSchema,
  startProviderLinkSchema,
  startTwoFactorSetupSchema,
  twoFactorSetupResponseSchema,
  unlinkProviderSchema,
  updateProfileSchema,
  verifyCodeSchema,
  verifyEmailChangeSchema,
} from './identity.schemas.js';

export type EmailCheckBody = z.output<typeof emailCheckSchema>;
export type SignUpBody = z.output<typeof signUpSchema>;
export type ResendCodeBody = z.output<typeof resendCodeSchema>;
export type VerifyCodeBody = z.output<typeof verifyCodeSchema>;
export type SignInBody = z.output<typeof signInSchema>;
export type UpdateProfileBody = z.output<typeof updateProfileSchema>;
export type ChangePasswordBody = z.output<typeof changePasswordSchema>;
export type DeleteMyAccountBody = z.output<typeof deleteMyAccountSchema>;
export type StartEmailChangeBody = z.output<typeof startEmailChangeSchema>;
export type VerifyEmailChangeBody = z.output<typeof verifyEmailChangeSchema>;
export type StartProviderLinkBody = z.output<typeof startProviderLinkSchema>;
export type UnlinkProviderBody = z.output<typeof unlinkProviderSchema>;
export type StartTwoFactorSetupBody = z.output<typeof startTwoFactorSetupSchema>;
export type EnableTwoFactorBody = z.output<typeof enableTwoFactorSchema>;
export type RegenerateRecoveryCodesBody = z.output<typeof regenerateRecoveryCodesSchema>;
export type DisableTwoFactorBody = z.output<typeof disableTwoFactorSchema>;
export type CompleteTwoFactorBody = z.output<typeof completeTwoFactorSchema>;
export type TwoFactorSetupResponse = z.infer<typeof twoFactorSetupResponseSchema>;
export type RecoveryCodesResponse = z.infer<typeof recoveryCodesResponseSchema>;
export type SecondStepSignedInResponse = z.infer<typeof secondStepSignedInResponseSchema>;
export type SignInMethodsResponse = z.infer<typeof signInMethodsResponseSchema>;
export type MySessionsResponse = z.infer<typeof mySessionsResponseSchema>;
export type AccountResponse = z.infer<typeof accountResponseSchema>;
export type SignedInResponse = z.infer<typeof signedInResponseSchema>;
export type CurrentSessionResponse = z.infer<typeof currentSessionResponseSchema>;
export type EmailCheckResponse = z.infer<typeof emailCheckResponseSchema>;
export type CodeSentResponse = z.infer<typeof codeSentResponseSchema>;
export type IdentitySettingsBody = z.output<typeof identitySettingsSchema>;
export type IdentitySettingsResponse = z.infer<typeof identitySettingsResponseSchema>;
export type AccountListQuery = z.output<typeof accountListQuerySchema>;
export type AdminAccountListResponse = z.infer<typeof accountListResponseSchema>;
export type AdminAccountResponse = z.infer<typeof adminAccountResponseSchema>;
export type ChangeAccessBody = z.output<typeof changeAccessSchema>;
export type RequestPasswordResetBody = z.output<typeof requestPasswordResetSchema>;
export type InspectPasswordResetBody = z.output<typeof inspectPasswordResetSchema>;
export type CompletePasswordResetBody = z.output<typeof completePasswordResetSchema>;
export type PasswordResetInspectionResponse = z.infer<typeof passwordResetInspectionResponseSchema>;
export type OAuthProviderParam = z.output<typeof oauthProviderParamSchema>;
export type StartOAuthBody = z.output<typeof startOAuthSchema>;
export type OAuthStartResponse = z.infer<typeof oauthStartResponseSchema>;
export type CompleteOAuthBody = z.output<typeof completeOAuthSchema>;
export type ConfigureOAuthProviderBody = z.output<typeof configureOAuthProviderSchema>;
export type OAuthProviderResponse = z.infer<typeof oauthProviderResponseSchema>;
export type OAuthProviderListResponse = z.infer<typeof oauthProviderListResponseSchema>;
export type SignInProviderListResponse = z.infer<typeof signInProviderListResponseSchema>;
