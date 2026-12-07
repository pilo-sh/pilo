import type { z } from 'zod';
import type {
  adminListResponseSchema,
  adminResponseSchema,
  adminMeResponseSchema,
  adminSessionResponseSchema,
  changeAdminRoleSchema,
  changeOwnPasswordSchema,
  createAdminSchema,
  completeSetupSchema,
  setupStatusResponseSchema,
  exchangeSignInTokenSchema,
  signInSchema,
} from './admins.schemas.js';

export type SignInBody = z.output<typeof signInSchema>;
export type ExchangeSignInTokenBody = z.output<typeof exchangeSignInTokenSchema>;
export type CompleteSetupBody = z.output<typeof completeSetupSchema>;
export type SetupStatusResponse = z.infer<typeof setupStatusResponseSchema>;
export type AdminSessionResponse = z.infer<typeof adminSessionResponseSchema>;
export type AdminMeResponse = z.infer<typeof adminMeResponseSchema>;
export type CreateAdminBody = z.output<typeof createAdminSchema>;
export type ChangeAdminRoleBody = z.output<typeof changeAdminRoleSchema>;
export type ChangeOwnPasswordBody = z.output<typeof changeOwnPasswordSchema>;
export type AdminResponse = z.infer<typeof adminResponseSchema>;
export type AdminListResponse = z.infer<typeof adminListResponseSchema>;
