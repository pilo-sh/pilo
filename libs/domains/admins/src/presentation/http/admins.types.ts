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
  createApplicationSchema,
  createdApplicationResponseSchema,
  openedPrincipalSessionResponseSchema,
  principalApplicationsResponseSchema,
  principalMembershipResponseSchema,
  principalResponseSchema,
  setPrincipalRoleSchema,
  updatePrincipalSchema,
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
export type CreateApplicationBody = z.output<typeof createApplicationSchema>;
export type SetPrincipalRoleBody = z.output<typeof setPrincipalRoleSchema>;
export type CreatedApplicationResponse = z.infer<typeof createdApplicationResponseSchema>;
export type PrincipalApplicationsResponse = z.infer<typeof principalApplicationsResponseSchema>;
export type PrincipalMembershipResponse = z.infer<typeof principalMembershipResponseSchema>;
export type OpenedPrincipalSessionResponse = z.infer<typeof openedPrincipalSessionResponseSchema>;
export type UpdatePrincipalBody = z.output<typeof updatePrincipalSchema>;
export type PrincipalResponse = z.infer<typeof principalResponseSchema>;
