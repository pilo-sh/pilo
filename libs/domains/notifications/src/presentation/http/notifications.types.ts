import type { z } from 'zod';
import type {
  emailSettingsResponseSchema,
  emailTemplateBodySchema,
  emailTemplateListResponseSchema,
  emailTemplateResponseSchema,
  operatorNotificationsResponseSchema,
  sendEmailSchema,
  sendTestEmailSchema,
  updateOperatorNotificationsSchema,
  updateEmailSettingsSchema,
} from './notifications.schemas.js';

export type UpdateEmailSettingsBody = z.output<typeof updateEmailSettingsSchema>;
export type EmailSettingsResponse = z.infer<typeof emailSettingsResponseSchema>;
export type SendTestEmailBody = z.output<typeof sendTestEmailSchema>;
export type SendEmailBody = z.output<typeof sendEmailSchema>;
export type EmailTemplateBody = z.output<typeof emailTemplateBodySchema>;
export type EmailTemplateResponse = z.infer<typeof emailTemplateResponseSchema>;
export type EmailTemplateListResponse = z.infer<typeof emailTemplateListResponseSchema>;
export type OperatorNotificationsResponse = z.infer<typeof operatorNotificationsResponseSchema>;
export type UpdateOperatorNotificationsBody = z.output<typeof updateOperatorNotificationsSchema>;
// The Express response, as far as the instance guard leaves the signed-in admin in it.
export interface AdminResponse {
  locals: Record<string, unknown>;
}
