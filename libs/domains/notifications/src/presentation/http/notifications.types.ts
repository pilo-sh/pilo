import type { z } from 'zod';
import type {
  emailSettingsResponseSchema,
  emailTemplateBodySchema,
  emailTemplateListResponseSchema,
  emailTemplateResponseSchema,
  sendTestEmailSchema,
  updateEmailSettingsSchema,
} from './notifications.schemas.js';

export type UpdateEmailSettingsBody = z.output<typeof updateEmailSettingsSchema>;
export type EmailSettingsResponse = z.infer<typeof emailSettingsResponseSchema>;
export type SendTestEmailBody = z.output<typeof sendTestEmailSchema>;
export type EmailTemplateBody = z.output<typeof emailTemplateBodySchema>;
export type EmailTemplateResponse = z.infer<typeof emailTemplateResponseSchema>;
export type EmailTemplateListResponse = z.infer<typeof emailTemplateListResponseSchema>;
